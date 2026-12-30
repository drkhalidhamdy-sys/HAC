import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  biometricPunchLogs,
  hrAttendanceRecords,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { requireHrAuth } from '@/lib/hr-auth';
import { hasPermission } from '@/lib/permissions';
import { formatWorkDateLocal } from '@/lib/biometric';
import { logAudit } from '@/lib/security';
import {
  clampMaxAccuracyMeters,
  clampRadiusMeters,
  isValidLatitude,
  isValidLongitude,
  type GeoAttendanceConfig,
  type GeoAttendanceZone,
} from '@/lib/geofence-attendance';
import {
  getGeoAttendanceConfig,
  getGoogleMapsApiKey,
  saveGeoAttendanceConfig,
} from '@/lib/geofence-server';

export const dynamic = 'force-dynamic';

function parseGeoRawPayload(raw: string | null): {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  distanceMeters: number | null;
  zoneName: string | null;
  withinZone: boolean;
} {
  if (!raw) {
    return {
      lat: null,
      lng: null,
      accuracy: null,
      distanceMeters: null,
      zoneName: null,
      withinZone: true,
    };
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      lat: typeof parsed.lat === 'number' ? parsed.lat : null,
      lng: typeof parsed.lng === 'number' ? parsed.lng : null,
      accuracy: typeof parsed.accuracy === 'number' ? parsed.accuracy : null,
      distanceMeters:
        typeof parsed.distanceMeters === 'number' ? parsed.distanceMeters : null,
      zoneName: typeof parsed.zoneName === 'string' ? parsed.zoneName : null,
      withinZone: typeof parsed.withinZone === 'boolean' ? parsed.withinZone : true,
    };
  } catch {
    return {
      lat: null,
      lng: null,
      accuracy: null,
      distanceMeters: null,
      zoneName: null,
      withinZone: true,
    };
  }
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;
  const dbUser = auth.dbUser!;

  try {
    const today = formatWorkDateLocal(new Date());
    const canManage =
      dbUser.role === 'SUPER_ADMIN' ||
      hasPermission(dbUser.role, dbUser.permissions, 'hr', 'attendance', 'edit');
    const canViewAll =
      dbUser.role === 'SUPER_ADMIN' ||
      hasPermission(dbUser.role, dbUser.permissions, 'hr', 'attendance', 'view');

    const [config, todayRecordRows, myTodayPunches, recentGeoPunches] =
      await Promise.all([
        getGeoAttendanceConfig(),
        db
          .select()
          .from(hrAttendanceRecords)
          .where(
            and(
              eq(hrAttendanceRecords.employeeId, dbUser.id),
              eq(hrAttendanceRecords.workDate, today)
            )
          )
          .limit(1),
        db
          .select()
          .from(biometricPunchLogs)
          .where(
            and(
              eq(biometricPunchLogs.employeeId, dbUser.id),
              eq(biometricPunchLogs.punchDate, today)
            )
          )
          .orderBy(desc(biometricPunchLogs.punchedAt))
          .limit(10),
        canViewAll
          ? db
              .select({
                id: biometricPunchLogs.id,
                employeeId: biometricPunchLogs.employeeId,
                employeeName: users.fullName,
                department: users.department,
                deviceName: biometricPunchLogs.deviceName,
                punchedAt: biometricPunchLogs.punchedAt,
                punchDate: biometricPunchLogs.punchDate,
                punchType: biometricPunchLogs.punchType,
                rawPayload: biometricPunchLogs.rawPayload,
              })
              .from(biometricPunchLogs)
              .leftJoin(users, eq(biometricPunchLogs.employeeId, users.id))
              .where(eq(biometricPunchLogs.source, 'GEO_LOCATION'))
              .orderBy(desc(biometricPunchLogs.punchedAt))
              .limit(40)
          : Promise.resolve([]),
      ]);

    const todayRec = todayRecordRows[0] || null;

    return NextResponse.json({
      config,
      canManage,
      mapsApiKey: getGoogleMapsApiKey(),
      todayDate: today,
      employee: {
        id: dbUser.id,
        fullName: dbUser.fullName,
        department: dbUser.department || 'عام',
        jobTitle: dbUser.jobTitle || dbUser.role || 'موظف',
      },
      todayAttendance: todayRec
        ? {
            checkInAt: todayRec.checkInAt ? todayRec.checkInAt.toISOString() : null,
            checkOutAt: todayRec.checkOutAt ? todayRec.checkOutAt.toISOString() : null,
            workedMinutes: todayRec.workedMinutes ?? 0,
            lateMinutes: todayRec.lateMinutes ?? 0,
            overtimeMinutes: todayRec.overtimeMinutes ?? 0,
            status: todayRec.status,
            source: todayRec.source,
            deviceName: todayRec.deviceName,
          }
        : null,
      myTodayPunches: myTodayPunches.map((p) => {
        const meta = parseGeoRawPayload(p.rawPayload);
        return {
          id: p.id,
          punchedAt: p.punchedAt.toISOString(),
          punchType: p.punchType,
          verifyMode: p.verifyMode,
          source: p.source,
          deviceName: p.deviceName,
          ...meta,
        };
      }),
      recentGeoPunches: recentGeoPunches.map((p) => {
        const meta = parseGeoRawPayload(p.rawPayload);
        return {
          id: p.id,
          employeeId: p.employeeId,
          employeeName: p.employeeName || 'موظف',
          department: p.department || 'عام',
          deviceName: p.deviceName || 'الموقع الجغرافي',
          punchedAt: p.punchedAt.toISOString(),
          punchDate: p.punchDate,
          punchType: p.punchType,
          ...meta,
        };
      }),
    });
  } catch (error) {
    console.error('GET /api/hr/geofence error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات تسجيل الحضور بالموقع الجغرافي' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;
  const dbUser = auth.dbUser!;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    const rawZones = Array.isArray(body.zones) ? body.zones : [];
    const zones: GeoAttendanceZone[] = [];

    for (let i = 0; i < Math.min(rawZones.length, 10); i += 1) {
      const z = rawZones[i];
      if (!z || typeof z !== 'object') continue;
      const lat = Number(z.lat);
      const lng = Number(z.lng);
      if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
        return NextResponse.json(
          { error: `إحداثيات الموقع رقم ${i + 1} غير صالحة` },
          { status: 400 }
        );
      }
      const name =
        typeof z.name === 'string' && z.name.trim()
          ? z.name.trim().slice(0, 80)
          : `موقع العمل ${i + 1}`;
      const id =
        typeof z.id === 'string' && z.id.trim()
          ? z.id.trim().slice(0, 64)
          : `zone-${Date.now()}-${i + 1}`;
      zones.push({
        id,
        name,
        lat: Number(lat.toFixed(7)),
        lng: Number(lng.toFixed(7)),
        radiusMeters: clampRadiusMeters(z.radiusMeters, 150),
        isActive: typeof z.isActive === 'boolean' ? z.isActive : true,
      });
    }

    const nextConfig: GeoAttendanceConfig = {
      enabled: Boolean(body.enabled),
      requireHighAccuracy:
        typeof body.requireHighAccuracy === 'boolean'
          ? body.requireHighAccuracy
          : true,
      maxAccuracyMeters: clampMaxAccuracyMeters(body.maxAccuracyMeters, 250),
      allowOutsideWithWarning: Boolean(body.allowOutsideWithWarning),
      zones,
      updatedAt: new Date().toISOString(),
    };

    const saved = await saveGeoAttendanceConfig(nextConfig);

    await logAudit({
      userId: dbUser.id,
      action: 'UPDATE_GEO_ATTENDANCE_CONFIG',
      entity: 'center_settings',
      entityId: 'default',
      newData: {
        enabled: saved.enabled,
        zonesCount: saved.zones.length,
        requireHighAccuracy: saved.requireHighAccuracy,
        maxAccuracyMeters: saved.maxAccuracyMeters,
        allowOutsideWithWarning: saved.allowOutsideWithWarning,
      },
    });

    revalidatePath('/dashboard/hr/attendance');
    revalidatePath('/dashboard/workspace');

    return NextResponse.json({
      success: true,
      config: saved,
      message: 'تم حفظ إعدادات تسجيل الحضور بالموقع الجغرافي بنجاح',
    });
  } catch (error) {
    console.error('PUT /api/hr/geofence error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات الموقع الجغرافي' },
      { status: 500 }
    );
  }
}
