import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  clinicRooms,
  departments,
  doctors,
  hrDepartmentSchedules,
  specialties,
  users,
} from '@/db/schema.ts';
import { sanitizeWorkSchedule } from '@/lib/doctor-schedule';
import {
  DEFAULT_HR_DEPARTMENTS,
  DepartmentShiftEntry,
  isReceptionDepartmentName,
  sanitizeLegacyReceptionSchedule,
  ShiftTypeKey,
  VALID_SHIFT_TYPES,
  VALID_WEEK_DAYS,
  WeekDayKey,
} from '@/lib/hr-schedules';

export async function loadHrSchedulesPayload() {
  let deptRows = await db
    .select()
    .from(departments)
    .orderBy(asc(departments.createdAt), asc(departments.name));

  if (deptRows.length === 0) {
    deptRows = await db
      .insert(departments)
      .values(DEFAULT_HR_DEPARTMENTS)
      .returning();
  }

  const [staffRows, scheduleRows, settingsRows, doctorRows, roomRows] =
    await Promise.all([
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
      db
        .select()
        .from(hrDepartmentSchedules)
        .orderBy(desc(hrDepartmentSchedules.updatedAt)),
      db
        .select({ printTemplates: centerSettings.printTemplates })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          phone: doctors.phone,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          workSchedule: doctors.workSchedule,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(asc(doctors.fullName)),
      db
        .select({
          id: clinicRooms.id,
          name: clinicRooms.name,
          floor: clinicRooms.floor,
          specialtyId: clinicRooms.specialtyId,
        })
        .from(clinicRooms)
        .where(eq(clinicRooms.isActive, true))
        .orderBy(asc(clinicRooms.floor), asc(clinicRooms.name)),
    ]);

  const staffNameMap = new Map(staffRows.map((s) => [s.id, s.fullName]));
  const receptionDept =
    deptRows.find((d) => isReceptionDepartmentName(d.name)) || null;

  const shifts: DepartmentShiftEntry[] = scheduleRows
    .filter((r) => VALID_WEEK_DAYS.has(r.day as WeekDayKey))
    .map((r) => ({
      id: r.id,
      departmentId: r.departmentId || null,
      departmentName: r.departmentName,
      staffId: r.staffId,
      staffName: staffNameMap.get(r.staffId) || 'موظف',
      day: r.day as WeekDayKey,
      shiftType: VALID_SHIFT_TYPES.has(r.shiftType as ShiftTypeKey)
        ? (r.shiftType as ShiftTypeKey)
        : 'morning',
      startTime: r.startTime || '',
      endTime: r.endTime || '',
      location: r.location || '',
      notes: r.notes || undefined,
    }));

  const hasReceptionDbRows = shifts.some((s) =>
    isReceptionDepartmentName(s.departmentName)
  );
  if (!hasReceptionDbRows && settingsRows[0]?.printTemplates) {
    const templates =
      typeof settingsRows[0].printTemplates === 'object' &&
      !Array.isArray(settingsRows[0].printTemplates)
        ? (settingsRows[0].printTemplates as Record<string, unknown>)
        : {};
    const legacy = sanitizeLegacyReceptionSchedule(
      templates.receptionSchedule,
      receptionDept?.id || null,
      receptionDept?.name || 'الاستقبال وخدمة العملاء'
    );
    for (const item of legacy) {
      shifts.push({
        ...item,
        staffName: staffNameMap.get(item.staffId) || item.staffName,
      });
    }
  }

  return {
    departments: deptRows.map((d) => ({
      id: d.id,
      name: d.name,
      managerName: d.managerName || '',
      description: d.description || '',
    })),
    staff: staffRows,
    shifts,
    doctors: doctorRows.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      phone: d.phone || '',
      specialtyId: d.specialtyId,
      specialtyName: d.specialtyName || 'غير محدد',
      isActive: Boolean(d.isActive),
      slots: sanitizeWorkSchedule(d.workSchedule),
    })),
    rooms: roomRows.map((r) => ({
      id: r.id,
      name: r.name,
      floor: r.floor || '',
      specialtyId: r.specialtyId || null,
    })),
  };
}
