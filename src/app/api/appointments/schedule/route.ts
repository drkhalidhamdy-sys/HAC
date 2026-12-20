import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  departments,
  hrDepartmentSchedules,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  isReceptionDepartmentName,
  sanitizeLegacyReceptionSchedule,
  ShiftTypeKey,
  VALID_SHIFT_TYPES,
  VALID_WEEK_DAYS,
  WeekDayKey,
} from '@/lib/hr-schedules';

export type { WeekDayKey, ShiftTypeKey };

export interface ReceptionShiftEntry {
  id: string;
  staffId: string;
  staffName: string;
  day: WeekDayKey;
  shiftType: ShiftTypeKey;
  startTime: string;
  endTime: string;
  desk: string;
  notes?: string;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const [staffRows, deptRows, hrRows, settingsRows] = await Promise.all([
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          role: users.role,
          jobTitle: users.jobTitle,
          department: users.department,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.fullName)),
      db.select().from(departments),
      db
        .select()
        .from(hrDepartmentSchedules)
        .orderBy(desc(hrDepartmentSchedules.updatedAt)),
      db
        .select({
          id: centerSettings.id,
          printTemplates: centerSettings.printTemplates,
          updatedAt: centerSettings.updatedAt,
        })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
    ]);

    const staffNameMap = new Map(staffRows.map((u) => [u.id, u.fullName]));
    const receptionDept =
      deptRows.find((d) => isReceptionDepartmentName(d.name)) || null;

    const hrReceptionRows = hrRows.filter(
      (r) =>
        isReceptionDepartmentName(r.departmentName) &&
        VALID_WEEK_DAYS.has(r.day as WeekDayKey)
    );

    let schedule: ReceptionShiftEntry[] = hrReceptionRows.map((r) => ({
      id: r.id,
      staffId: r.staffId,
      staffName: staffNameMap.get(r.staffId) || 'موظف استقبال',
      day: r.day as WeekDayKey,
      shiftType: VALID_SHIFT_TYPES.has(r.shiftType as ShiftTypeKey)
        ? (r.shiftType as ShiftTypeKey)
        : 'morning',
      startTime: r.startTime || '',
      endTime: r.endTime || '',
      desk: r.location || 'الاستقبال الرئيسي',
      notes: r.notes || undefined,
    }));

    // Fallback to legacy receptionSchedule if HR hasn't saved reception rows into hr_department_schedules yet
    if (schedule.length === 0) {
      const templates =
        settingsRows[0]?.printTemplates &&
        typeof settingsRows[0].printTemplates === 'object' &&
        !Array.isArray(settingsRows[0].printTemplates)
          ? (settingsRows[0].printTemplates as Record<string, unknown>)
          : {};
      const legacy = sanitizeLegacyReceptionSchedule(
        templates.receptionSchedule,
        receptionDept?.id || null,
        receptionDept?.name || 'الاستقبال وخدمة العملاء'
      );
      schedule = legacy.map((item) => ({
        id: item.id,
        staffId: item.staffId,
        staffName: staffNameMap.get(item.staffId) || item.staffName,
        day: item.day,
        shiftType: item.shiftType,
        startTime: item.startTime,
        endTime: item.endTime,
        desk: item.location || 'الاستقبال الرئيسي',
        notes: item.notes,
      }));
    }

    return NextResponse.json({
      staff: staffRows,
      schedule,
      departmentId: receptionDept?.id || null,
      departmentName: receptionDept?.name || 'الاستقبال وخدمة العملاء',
      readOnly: true,
      updatedAt: hrReceptionRows[0]?.updatedAt || settingsRows[0]?.updatedAt || null,
    });
  } catch (error) {
    console.error('GET /api/appointments/schedule error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب جدول الاستقبال' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  return NextResponse.json(
    {
      error:
        'جدول الاستقبال للعرض فقط — يتم تعديل وإدارة جميع الجداول حصرياً من شاشة جداول العمل في قسم الموارد البشرية',
    },
    { status: 403 }
  );
}
