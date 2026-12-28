import { NextResponse } from 'next/server';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  biometricPunchLogs,
  hrAttendanceRecords,
  hrFaceTemplates,
  users,
} from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import {
  formatWorkDateLocal,
  recomputeAttendanceForEmployeeDate,
} from '@/lib/biometric';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const rawDate = (searchParams.get('date') || '').trim();
    const workDate = DATE_RE.test(rawDate) ? rawDate : formatWorkDateLocal(new Date());

    const [staffRows, dayRecords, recentPunches, unmatchedPunches, faceTemplates] =
      await Promise.all([
        db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            role: users.role,
            department: users.department,
            jobTitle: users.jobTitle,
            biometricId: users.biometricId,
            isActive: users.isActive,
          })
          .from(users)
          .orderBy(users.fullName),
        db
          .select()
          .from(hrAttendanceRecords)
          .where(eq(hrAttendanceRecords.workDate, workDate)),
        db
          .select()
          .from(biometricPunchLogs)
          .orderBy(desc(biometricPunchLogs.punchedAt))
          .limit(120),
        db
          .select({
            biometricUserId: biometricPunchLogs.biometricUserId,
            punchDate: biometricPunchLogs.punchDate,
            punchedAt: biometricPunchLogs.punchedAt,
            deviceName: biometricPunchLogs.deviceName,
          })
          .from(biometricPunchLogs)
          .where(isNull(biometricPunchLogs.employeeId))
          .orderBy(desc(biometricPunchLogs.punchedAt))
          .limit(100),
        db
          .select({
            employeeId: hrFaceTemplates.employeeId,
            sampleCount: hrFaceTemplates.sampleCount,
            enrolledAt: hrFaceTemplates.enrolledAt,
          })
          .from(hrFaceTemplates),
      ]);

    const recordMap = new Map(dayRecords.map((r) => [r.employeeId, r]));
    const userMap = new Map(staffRows.map((u) => [u.id, u]));
    const faceMap = new Map(faceTemplates.map((f) => [f.employeeId, f]));

    const dailyAttendance = staffRows
      .filter((u) => u.isActive !== false)
      .map((u) => {
        const rec = recordMap.get(u.id);
        const face = faceMap.get(u.id);
        return {
          employeeId: u.id,
          fullName: u.fullName,
          role: u.jobTitle || u.role || 'موظف',
          department: u.department || 'عام',
          biometricId: u.biometricId || '',
          hasFaceTemplate: Boolean(face),
          faceSampleCount: face?.sampleCount ?? 0,
          recordId: rec?.id || null,
          checkInAt: rec?.checkInAt ? rec.checkInAt.toISOString() : null,
          checkOutAt: rec?.checkOutAt ? rec.checkOutAt.toISOString() : null,
          workedMinutes: rec?.workedMinutes ?? 0,
          lateMinutes: rec?.lateMinutes ?? 0,
          overtimeMinutes: rec?.overtimeMinutes ?? 0,
          status: rec?.status || 'ABSENT',
          source: rec?.source || null,
          deviceName: rec?.deviceName || null,
          notes: rec?.notes || null,
        };
      });

    // Deduplicate unmatched PIN summary
    const unmatchedPinMap = new Map<
      string,
      { biometricUserId: string; count: number; lastSeenAt: string; deviceName: string }
    >();
    for (const p of unmatchedPunches) {
      const existing = unmatchedPinMap.get(p.biometricUserId);
      if (existing) {
        existing.count += 1;
      } else {
        unmatchedPinMap.set(p.biometricUserId, {
          biometricUserId: p.biometricUserId,
          count: 1,
          lastSeenAt: p.punchedAt.toISOString(),
          deviceName: p.deviceName || 'جهاز البصمة',
        });
      }
    }

    return NextResponse.json({
      workDate,
      dailyAttendance,
      recentPunches: recentPunches.map((p) => ({
        id: p.id,
        deviceName: p.deviceName || 'جهاز البصمة',
        employeeId: p.employeeId,
        employeeName: p.employeeId ? userMap.get(p.employeeId)?.fullName || null : null,
        biometricUserId: p.biometricUserId,
        punchedAt: p.punchedAt.toISOString(),
        punchDate: p.punchDate,
        punchType: p.punchType,
        verifyMode: p.verifyMode,
        source: p.source,
        snapshotDataUrl: p.snapshotDataUrl || null,
        confidenceScore: p.confidenceScore ?? null,
      })),
      unmatchedPins: Array.from(unmatchedPinMap.values()),
    });
  } catch (error) {
    console.error('GET /api/hr/attendance error:', error);
    return NextResponse.json({ error: 'تعذر تحميل سجل الحضور والانصراف' }, { status: 500 });
  }
}

/**
 * Manual Check-In / Check-Out (persisted to PostgreSQL hr_attendance_records)
 */
export async function POST(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const employeeId = typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';
    const action = body?.action === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';
    const rawDate = typeof body?.workDate === 'string' ? body.workDate.trim() : '';
    const workDate = DATE_RE.test(rawDate) ? rawDate : formatWorkDateLocal(new Date());
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 200) : null;

    if (!employeeId) {
      return NextResponse.json({ error: 'معرّف الموظف مطلوب' }, { status: 400 });
    }

    const [emp] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, employeeId))
      .limit(1);

    if (!emp) {
      return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 });
    }

    const now = new Date();
    const [existing] = await db
      .select()
      .from(hrAttendanceRecords)
      .where(
        and(
          eq(hrAttendanceRecords.employeeId, employeeId),
          eq(hrAttendanceRecords.workDate, workDate)
        )
      )
      .limit(1);

    if (action === 'CHECK_IN') {
      const checkInMin = now.getHours() * 60 + now.getMinutes();
      const lateMinutes = checkInMin > 9 * 60 + 10 ? checkInMin - 9 * 60 : 0;
      const status = lateMinutes > 0 ? 'LATE' : 'PRESENT';

      if (existing) {
        await db
          .update(hrAttendanceRecords)
          .set({
            checkInAt: existing.checkInAt || now,
            lateMinutes: existing.checkInAt ? existing.lateMinutes : lateMinutes,
            status,
            source: existing.source || 'MANUAL',
            notes: notes ?? existing.notes,
            updatedAt: now,
          })
          .where(eq(hrAttendanceRecords.id, existing.id));
      } else {
        await db.insert(hrAttendanceRecords).values({
          employeeId,
          workDate,
          checkInAt: now,
          lateMinutes,
          status,
          source: 'MANUAL',
          deviceName: 'تسجيل يدوي',
          notes,
        });
      }
    } else {
      if (!existing || !existing.checkInAt) {
        return NextResponse.json(
          { error: 'يجب تسجيل الحضور أولاً قبل تسجيل الانصراف' },
          { status: 400 }
        );
      }

      const workedMinutes = Math.max(
        0,
        Math.round((now.getTime() - existing.checkInAt.getTime()) / 60000)
      );
      const overtimeMinutes = workedMinutes > 495 ? workedMinutes - 480 : 0;

      await db
        .update(hrAttendanceRecords)
        .set({
          checkOutAt: now,
          workedMinutes,
          overtimeMinutes,
          notes: notes ?? existing.notes,
          updatedAt: now,
        })
        .where(eq(hrAttendanceRecords.id, existing.id));
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('POST /api/hr/attendance error:', error);
    return NextResponse.json({ error: 'تعذر تسجيل حركة الحضور' }, { status: 500 });
  }
}

/**
 * Assign or update an employee's biometric PIN (biometricId)
 * and retroactively link any previously unmatched biometric punches for that PIN!
 */
export async function PATCH(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const employeeId = typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';
    const biometricIdRaw =
      typeof body?.biometricId === 'string' ? body.biometricId.trim().slice(0, 40) : '';

    if (!employeeId) {
      return NextResponse.json({ error: 'معرّف الموظف مطلوب' }, { status: 400 });
    }
    if (biometricIdRaw && !/^[A-Za-z0-9_-]+$/.test(biometricIdRaw)) {
      return NextResponse.json(
        { error: 'رقم البصمة يجب أن يحتوي على أرقام أو حروف إنجليزية فقط' },
        { status: 400 }
      );
    }

    const cleanPin = biometricIdRaw ? biometricIdRaw.replace(/^0+(?=\d)/, '') : '';

    if (cleanPin) {
      const conflict = await db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.biometricId, cleanPin))
        .limit(1);

      if (conflict[0] && conflict[0].id !== employeeId) {
        return NextResponse.json(
          { error: `رقم البصمة (${cleanPin}) مرتبط بالفعل بالموظف: ${conflict[0].fullName}` },
          { status: 409 }
        );
      }
    }

    await db
      .update(users)
      .set({ biometricId: cleanPin || null, updatedAt: new Date() })
      .where(eq(users.id, employeeId));

    let linkedPunches = 0;

    if (cleanPin) {
      // Link any unmatched punches matching this biometric PIN
      const matchingLogs = await db
        .select({ id: biometricPunchLogs.id, punchDate: biometricPunchLogs.punchDate })
        .from(biometricPunchLogs)
        .where(
          and(
            eq(biometricPunchLogs.biometricUserId, cleanPin),
            isNull(biometricPunchLogs.employeeId)
          )
        );

      if (matchingLogs.length > 0) {
        await db
          .update(biometricPunchLogs)
          .set({ employeeId })
          .where(
            and(
              eq(biometricPunchLogs.biometricUserId, cleanPin),
              isNull(biometricPunchLogs.employeeId)
            )
          );
        linkedPunches = matchingLogs.length;

        const dates = Array.from(new Set(matchingLogs.map((l) => l.punchDate)));
        for (const dt of dates) {
          await recomputeAttendanceForEmployeeDate(employeeId, dt);
        }
      }
    }

    return NextResponse.json({ success: true, biometricId: cleanPin || null, linkedPunches });
  } catch (error) {
    console.error('PATCH /api/hr/attendance error:', error);
    return NextResponse.json({ error: 'تعذر تحديث رقم البصمة للموظف' }, { status: 500 });
  }
}
