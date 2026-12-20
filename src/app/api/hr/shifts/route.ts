import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  departments,
  hrDepartmentSchedules,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit, logDeletion } from '@/lib/security';
import {
  checkHrSchedulePermission,
  isReceptionDepartmentName,
  SHIFT_PRESETS,
  ShiftTypeKey,
  VALID_SHIFT_TYPES,
  VALID_WEEK_DAYS,
  WeekDayKey,
} from '@/lib/hr-schedules';
import { loadHrSchedulesPayload } from '@/lib/hr-schedules-server';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function revalidateAllSchedulePaths() {
  revalidatePath('/dashboard/hr/shifts');
  revalidatePath('/dashboard/appointments/schedule');
  revalidatePath('/dashboard/doctors/schedule');
  revalidatePath('/dashboard/doctors');
  revalidatePath('/dashboard/appointments');
}

async function syncReceptionScheduleMirror() {
  const [allRows, staffRows, settingsRows] = await Promise.all([
    db.select().from(hrDepartmentSchedules),
    db.select({ id: users.id, fullName: users.fullName }).from(users),
    db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1),
  ]);

  const userNameMap = new Map(staffRows.map((u) => [u.id, u.fullName]));
  const receptionEntries = allRows
    .filter((r) => isReceptionDepartmentName(r.departmentName))
    .map((r) => ({
      id: r.id,
      staffId: r.staffId,
      staffName: userNameMap.get(r.staffId) || 'موظف استقبال',
      day: r.day,
      shiftType: r.shiftType,
      startTime: r.startTime,
      endTime: r.endTime,
      desk: r.location || 'الاستقبال الرئيسي',
      notes: r.notes || undefined,
    }));

  const existing = settingsRows[0];
  const existingTemplates =
    existing?.printTemplates &&
    typeof existing.printTemplates === 'object' &&
    !Array.isArray(existing.printTemplates)
      ? (existing.printTemplates as Record<string, unknown>)
      : {};

  const nextTemplates = {
    ...existingTemplates,
    receptionSchedule: receptionEntries,
  };

  if (existing) {
    await db
      .update(centerSettings)
      .set({ printTemplates: nextTemplates, updatedAt: new Date() })
      .where(eq(centerSettings.id, 'default'));
  }
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const payload = await loadHrSchedulesPayload();
    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/hr/shifts error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل جداول العمل للأقسام' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !checkHrSchedulePermission(auth.dbUser, 'create') &&
    !checkHrSchedulePermission(auth.dbUser, 'edit')
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إدارة جداول العمل في قسم الموارد البشرية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const departmentIdRaw =
      typeof body?.departmentId === 'string' ? body.departmentId.trim() : '';
    const departmentNameRaw =
      typeof body?.departmentName === 'string' ? body.departmentName.trim() : '';
    const staffId = typeof body?.staffId === 'string' ? body.staffId.trim() : '';
    const shiftType: ShiftTypeKey =
      typeof body?.shiftType === 'string' &&
      VALID_SHIFT_TYPES.has(body.shiftType as ShiftTypeKey)
        ? (body.shiftType as ShiftTypeKey)
        : 'morning';

    const rawDays: WeekDayKey[] = Array.isArray(body?.days)
      ? body.days.filter(
          (d: unknown): d is WeekDayKey =>
            typeof d === 'string' && VALID_WEEK_DAYS.has(d as WeekDayKey)
        )
      : typeof body?.day === 'string' &&
          VALID_WEEK_DAYS.has(body.day as WeekDayKey)
        ? [body.day as WeekDayKey]
        : [];

    const uniqueDays = Array.from(new Set(rawDays));

    if (!staffId) {
      return NextResponse.json({ error: 'يرجى اختيار الموظف' }, { status: 400 });
    }
    if (uniqueDays.length === 0) {
      return NextResponse.json(
        { error: 'يرجى اختيار يوم واحد على الأقل' },
        { status: 400 }
      );
    }

    const [staffMember] = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.id, staffId))
      .limit(1);

    if (!staffMember) {
      return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
    }

    let resolvedDeptId: string | null = null;
    let resolvedDeptName = departmentNameRaw;

    if (departmentIdRaw) {
      const [deptRow] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, departmentIdRaw))
        .limit(1);
      if (!deptRow) {
        return NextResponse.json({ error: 'القسم المحدد غير موجود' }, { status: 404 });
      }
      resolvedDeptId = deptRow.id;
      resolvedDeptName = deptRow.name;
    }

    if (!resolvedDeptName) {
      return NextResponse.json({ error: 'يرجى تحديد القسم' }, { status: 400 });
    }

    const startTimeRaw =
      typeof body?.startTime === 'string' ? body.startTime.trim() : '';
    const endTimeRaw =
      typeof body?.endTime === 'string' ? body.endTime.trim() : '';

    const startTime =
      shiftType === 'off'
        ? ''
        : TIME_RE.test(startTimeRaw)
          ? startTimeRaw
          : SHIFT_PRESETS[shiftType].defaultStart;
    const endTime =
      shiftType === 'off'
        ? ''
        : TIME_RE.test(endTimeRaw)
          ? endTimeRaw
          : SHIFT_PRESETS[shiftType].defaultEnd;

    const location =
      typeof body?.location === 'string'
        ? body.location.trim().slice(0, 120)
        : '';
    const notes =
      typeof body?.notes === 'string' ? body.notes.trim().slice(0, 300) : '';

    await db.transaction(async (tx) => {
      for (const day of uniqueDays) {
        await tx
          .delete(hrDepartmentSchedules)
          .where(
            and(
              eq(hrDepartmentSchedules.departmentName, resolvedDeptName),
              eq(hrDepartmentSchedules.staffId, staffId),
              eq(hrDepartmentSchedules.day, day)
            )
          );

        await tx.insert(hrDepartmentSchedules).values({
          departmentId: resolvedDeptId,
          departmentName: resolvedDeptName,
          staffId,
          day,
          shiftType,
          startTime,
          endTime,
          location,
          notes: notes || null,
          updatedById: auth.dbUser.id,
          updatedAt: new Date(),
        });
      }
    });

    if (isReceptionDepartmentName(resolvedDeptName)) {
      await syncReceptionScheduleMirror();
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPSERT_HR_SCHEDULE',
      entity: 'hr_department_schedules',
      entityId: `${resolvedDeptName}:${staffId}`,
      newData: {
        departmentId: resolvedDeptId,
        departmentName: resolvedDeptName,
        staffId,
        staffName: staffMember.fullName,
        days: uniqueDays,
        shiftType,
        startTime,
        endTime,
        location,
        notes,
      },
    });

    revalidateAllSchedulePaths();
    const payload = await loadHrSchedulesPayload();
    return NextResponse.json({ success: true, ...payload });
  } catch (error) {
    console.error('POST /api/hr/shifts error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ الوردية في جدول العمل' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !checkHrSchedulePermission(auth.dbUser, 'delete') &&
    !checkHrSchedulePermission(auth.dbUser, 'edit')
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الورديات من جداول العمل' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    const staffId = (searchParams.get('staffId') || '').trim();
    const day = (searchParams.get('day') || '').trim();
    const departmentName = (searchParams.get('departmentName') || '').trim();

    let target: typeof hrDepartmentSchedules.$inferSelect | undefined;

    if (id && !id.startsWith('legacy_')) {
      const [row] = await db
        .select()
        .from(hrDepartmentSchedules)
        .where(eq(hrDepartmentSchedules.id, id))
        .limit(1);
      target = row;
    } else if (staffId && day && departmentName) {
      const [row] = await db
        .select()
        .from(hrDepartmentSchedules)
        .where(
          and(
            eq(hrDepartmentSchedules.departmentName, departmentName),
            eq(hrDepartmentSchedules.staffId, staffId),
            eq(hrDepartmentSchedules.day, day)
          )
        )
        .limit(1);
      target = row;
    }

    if (target) {
      await db
        .delete(hrDepartmentSchedules)
        .where(eq(hrDepartmentSchedules.id, target.id));

      await logDeletion({
        userId: auth.dbUser.id,
        entity: 'hr_department_schedules',
        entityId: target.id,
        snapshot: target,
        reason: 'حذف وردية من جدول العمل في الموارد البشرية',
      });

      if (isReceptionDepartmentName(target.departmentName)) {
        await syncReceptionScheduleMirror();
      }
    } else if (id.startsWith('legacy_') && staffId && day) {
      const [existing] = await db
        .select()
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1);
      if (
        existing?.printTemplates &&
        typeof existing.printTemplates === 'object' &&
        !Array.isArray(existing.printTemplates)
      ) {
        const templates = existing.printTemplates as Record<string, unknown>;
        const rawList = Array.isArray(templates.receptionSchedule)
          ? templates.receptionSchedule
          : [];
        const filtered = rawList.filter(
          (item: any) => !(item?.staffId === staffId && item?.day === day)
        );
        await db
          .update(centerSettings)
          .set({
            printTemplates: { ...templates, receptionSchedule: filtered },
            updatedAt: new Date(),
          })
          .where(eq(centerSettings.id, 'default'));
      }
    } else {
      return NextResponse.json({ error: 'الوردية غير موجودة' }, { status: 404 });
    }

    revalidateAllSchedulePaths();
    const payload = await loadHrSchedulesPayload();
    return NextResponse.json({ success: true, ...payload });
  } catch (error) {
    console.error('DELETE /api/hr/shifts error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف الوردية' },
      { status: 500 }
    );
  }
}
