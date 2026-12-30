import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { biometricPunchLogs, hrAttendanceRecords } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  formatWorkDateLocal,
  recomputeAttendanceForEmployeeDate,
} from '@/lib/biometric';
import { logAudit } from '@/lib/security';
import {
  evaluateLocationAgainstZones,
  isValidLatitude,
  isValidLongitude,
} from '@/lib/geofence-attendance';
import { getGeoAttendanceConfig } from '@/lib/geofence-server';

export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 2 * 60 * 1000; // 2-minute anti-double-punch guard

function buildGeoDedupeKey(employeeId: string, punchedAt: Date): string {
  const y = punchedAt.getFullYear();
  const m = String(punchedAt.getMonth() + 1).padStart(2, '0');
  const d = String(punchedAt.getDate()).padStart(2, '0');
  const h = String(punchedAt.getHours()).padStart(2, '0');
  const mi = String(punchedAt.getMinutes()).padStart(2, '0');
  return `geo|${employeeId}|${y}-${m}-${d}T${h}:${mi}`;
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;
  const dbUser = auth.dbUser!;

  if (dbUser.isActive === false) {
    return NextResponse.json(
      { error: 'حسابك غير مفعّل حالياً لتسجيل الحضور' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الموقع غير صالحة' }, { status: 400 });
    }

    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const rawAcc = body.accuracy;
    const accuracy =
      typeof rawAcc === 'number' && Number.isFinite(rawAcc) && rawAcc >= 0
        ? Math.round(rawAcc)
        : null;
    const requestedPunchType =
      body.punchType === 'CHECK_IN' || body.punchType === 'CHECK_OUT'
        ? body.punchType
        : 'AUTO';

    if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
      return NextResponse.json(
        { error: 'تعذر قراءة إحداثيات موقعك الجغرافي — يرجى تفعيل GPS والمحاولة مجدداً' },
        { status: 400 }
      );
    }

    const config = await getGeoAttendanceConfig();
    const evaluation = evaluateLocationAgainstZones(lat, lng, accuracy, config);

    if (!evaluation.allowed) {
      return NextResponse.json(
        {
          error: evaluation.reason,
          evaluation,
        },
        { status: 403 }
      );
    }

    const now = new Date();
    const punchDate = formatWorkDateLocal(now);

    const [latestPunch] = await db
      .select({
        id: biometricPunchLogs.id,
        punchedAt: biometricPunchLogs.punchedAt,
        punchType: biometricPunchLogs.punchType,
      })
      .from(biometricPunchLogs)
      .where(
        and(
          eq(biometricPunchLogs.employeeId, dbUser.id),
          eq(biometricPunchLogs.punchDate, punchDate)
        )
      )
      .orderBy(desc(biometricPunchLogs.punchedAt))
      .limit(1);

    if (
      latestPunch &&
      now.getTime() - latestPunch.punchedAt.getTime() < COOLDOWN_MS
    ) {
      return NextResponse.json(
        {
          status: 'COOLDOWN',
          message: 'تم تسجيل حركتك بالفعل قبل قليل — يرجى الانتظار دقيقتين قبل تسجيل حركة جديدة',
          lastPunchedAt: latestPunch.punchedAt.toISOString(),
          evaluation,
        },
        { status: 200 }
      );
    }

    if (requestedPunchType === 'CHECK_OUT' && !latestPunch) {
      return NextResponse.json(
        { error: 'يجب تسجيل الحضور أولاً قبل تسجيل الانصراف' },
        { status: 400 }
      );
    }

    const effectivePunchType =
      requestedPunchType === 'AUTO'
        ? latestPunch
          ? 'CHECK_OUT'
          : 'CHECK_IN'
        : requestedPunchType;

    const zoneName = evaluation.nearestZone?.name || 'المركز الطبي';
    const deviceName = evaluation.withinZone
      ? `الموقع الجغرافي (${zoneName})`
      : `الموقع الجغرافي — خارج النطاق (${zoneName})`;

    const biometricUserId =
      dbUser.biometricId?.trim() ||
      `GPS-${dbUser.id.slice(0, 6).toUpperCase()}`;

    await db
      .insert(biometricPunchLogs)
      .values({
        deviceId: null,
        deviceName,
        employeeId: dbUser.id,
        biometricUserId,
        punchedAt: now,
        punchDate,
        punchType: effectivePunchType,
        verifyMode: 'GPS',
        source: 'GEO_LOCATION',
        dedupeKey: buildGeoDedupeKey(dbUser.id, now),
        rawPayload: JSON.stringify({
          lat: Number(lat.toFixed(7)),
          lng: Number(lng.toFixed(7)),
          accuracy,
          distanceMeters: evaluation.distanceMeters,
          zoneId: evaluation.nearestZone?.id || null,
          zoneName,
          withinZone: evaluation.withinZone,
        }),
      })
      .onConflictDoNothing();

    await recomputeAttendanceForEmployeeDate(dbUser.id, punchDate);

    const [attendanceRecord] = await db
      .select()
      .from(hrAttendanceRecords)
      .where(
        and(
          eq(hrAttendanceRecords.employeeId, dbUser.id),
          eq(hrAttendanceRecords.workDate, punchDate)
        )
      )
      .limit(1);

    await logAudit({
      userId: dbUser.id,
      action:
        effectivePunchType === 'CHECK_IN'
          ? 'GEO_ATTENDANCE_CHECK_IN'
          : 'GEO_ATTENDANCE_CHECK_OUT',
      entity: 'hr_attendance_records',
      entityId: attendanceRecord?.id || dbUser.id,
      newData: {
        punchType: effectivePunchType,
        zoneName,
        distanceMeters: evaluation.distanceMeters,
        withinZone: evaluation.withinZone,
        accuracy,
      },
    });

    revalidatePath('/dashboard/hr/attendance');
    revalidatePath('/dashboard/workspace');
    revalidatePath(`/dashboard/hr/employees/${dbUser.id}`);

    const actionLabel =
      effectivePunchType === 'CHECK_IN' ? 'الحضور' : 'الانصراف';

    return NextResponse.json({
      status: 'RECORDED',
      punchType: effectivePunchType,
      punchedAt: now.toISOString(),
      evaluation,
      message: evaluation.withinZone
        ? `تم تسجيل ${actionLabel} بنجاح من داخل نطاق "${zoneName}" (${evaluation.distanceMeters} متر)`
        : `تم تسجيل ${actionLabel} بنجاح مع ملاحظة خارج النطاق (${evaluation.distanceMeters} متر عن "${zoneName}")`,
      attendance: attendanceRecord
        ? {
            checkInAt: attendanceRecord.checkInAt?.toISOString() || null,
            checkOutAt: attendanceRecord.checkOutAt?.toISOString() || null,
            workedMinutes: attendanceRecord.workedMinutes,
            lateMinutes: attendanceRecord.lateMinutes,
            overtimeMinutes: attendanceRecord.overtimeMinutes,
            status: attendanceRecord.status,
            source: attendanceRecord.source,
            deviceName: attendanceRecord.deviceName,
          }
        : null,
    });
  } catch (error) {
    console.error('POST /api/hr/geofence/punch error:', error);
    return NextResponse.json(
      { error: 'تعذر تسجيل الحضور بالموقع الجغرافي على الخادم' },
      { status: 500 }
    );
  }
}
