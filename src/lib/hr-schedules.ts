import { resolveEffectivePermissions } from '@/lib/permissions';

export type WeekDayKey =
  | 'sat'
  | 'sun'
  | 'mon'
  | 'tue'
  | 'wed'
  | 'thu'
  | 'fri';

export type ShiftTypeKey = 'morning' | 'evening' | 'full' | 'night' | 'off';

export interface DepartmentShiftEntry {
  id: string;
  departmentId: string | null;
  departmentName: string;
  staffId: string;
  staffName: string;
  day: WeekDayKey;
  shiftType: ShiftTypeKey;
  startTime: string;
  endTime: string;
  location: string;
  notes?: string;
}

export interface ScheduleDepartmentItem {
  id: string;
  name: string;
  managerName: string;
  description: string;
}

export interface ScheduleStaffMember {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  jobTitle: string | null;
  department: string | null;
  isActive: boolean;
}

export const WEEK_DAYS: { key: WeekDayKey; label: string; jsDay: number }[] = [
  { key: 'sat', label: 'السبت', jsDay: 6 },
  { key: 'sun', label: 'الأحد', jsDay: 0 },
  { key: 'mon', label: 'الإثنين', jsDay: 1 },
  { key: 'tue', label: 'الثلاثاء', jsDay: 2 },
  { key: 'wed', label: 'الأربعاء', jsDay: 3 },
  { key: 'thu', label: 'الخميس', jsDay: 4 },
  { key: 'fri', label: 'الجمعة', jsDay: 5 },
];

export const VALID_WEEK_DAYS = new Set<WeekDayKey>(WEEK_DAYS.map((d) => d.key));

export const SHIFT_PRESETS: Record<
  ShiftTypeKey,
  {
    label: string;
    defaultStart: string;
    defaultEnd: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
  }
> = {
  morning: {
    label: 'وردية صباحية',
    defaultStart: '09:00',
    defaultEnd: '16:00',
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-800',
    borderClass: 'border-sky-200',
  },
  evening: {
    label: 'وردية مسائية',
    defaultStart: '16:00',
    defaultEnd: '23:00',
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-800',
    borderClass: 'border-indigo-200',
  },
  full: {
    label: 'دوام كامل',
    defaultStart: '09:00',
    defaultEnd: '21:00',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-200',
  },
  night: {
    label: 'وردية ليلية',
    defaultStart: '22:00',
    defaultEnd: '06:00',
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-800',
    borderClass: 'border-slate-300',
  },
  off: {
    label: 'إجازة / راحة',
    defaultStart: '',
    defaultEnd: '',
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-700',
    borderClass: 'border-rose-200',
  },
};

export const VALID_SHIFT_TYPES = new Set<ShiftTypeKey>([
  'morning',
  'evening',
  'full',
  'night',
  'off',
]);

export const DEFAULT_HR_DEPARTMENTS = [
  {
    name: 'الاستقبال وخدمة العملاء',
    managerName: 'مشرف الاستقبال',
    description: 'استقبال المرضى وتنظيم المواعيد',
  },
  {
    name: 'التسويق والمبيعات',
    managerName: 'مدير التسويق',
    description: 'الحملات الإعلانية ومتابعة العملاء المحتملين',
  },
  {
    name: 'العيادات والتمريض',
    managerName: 'رئيس التمريض',
    description: 'الطاقم الطبي والتمريض بالعيادات',
  },
  {
    name: 'الحسابات والخزينة',
    managerName: 'المدير المالي',
    description: 'التحصيل والفواتير والمرتبات',
  },
  {
    name: 'الصيدلية والمخازن',
    managerName: 'مسؤول المخزن',
    description: 'إدارة الأدوية والمستلزمات الطبية',
  },
  {
    name: 'الإدارة والشؤون الإدارية',
    managerName: 'مدير المركز',
    description: 'الإشراف العام والموارد البشرية',
  },
];

export function isReceptionDepartmentName(name?: string | null): boolean {
  if (!name) return false;
  const n = name.trim().toLowerCase();
  return n.includes('استقبال') || n.includes('reception');
}

export function getTodayWeekKey(): WeekDayKey {
  const jsDay = new Date().getDay();
  return WEEK_DAYS.find((d) => d.jsDay === jsDay)?.key || 'sat';
}

export function formatStaffRoleLabel(
  role: string,
  jobTitle: string | null | undefined
): string {
  if (jobTitle?.trim()) return jobTitle.trim();
  const map: Record<string, string> = {
    RECEPTIONIST: 'موظف استقبال',
    SUPER_ADMIN: 'مدير النظام',
    MANAGER: 'مدير المركز',
    ACCOUNTANT: 'محاسب',
    NURSE: 'تمريض',
    DOCTOR: 'طبيب',
    HR_OFFICER: 'موارد بشرية',
    STOREKEEPER: 'أمين مخزن',
  };
  return map[role] || role;
}

export function checkHrSchedulePermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['hr:shifts']?.[action]);
}

export function sanitizeLegacyReceptionSchedule(
  raw: unknown,
  receptionDeptId: string | null,
  receptionDeptName: string
): DepartmentShiftEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: DepartmentShiftEntry[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const staffId = typeof obj.staffId === 'string' ? obj.staffId.trim() : '';
    const day =
      typeof obj.day === 'string' && VALID_WEEK_DAYS.has(obj.day as WeekDayKey)
        ? (obj.day as WeekDayKey)
        : null;
    const shiftType =
      typeof obj.shiftType === 'string' &&
      VALID_SHIFT_TYPES.has(obj.shiftType as ShiftTypeKey)
        ? (obj.shiftType as ShiftTypeKey)
        : 'morning';
    if (!staffId || !day) continue;
    const key = `${staffId}__${day}`;
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `legacy_${staffId}_${day}`,
      departmentId: receptionDeptId,
      departmentName: receptionDeptName,
      staffId,
      staffName:
        typeof obj.staffName === 'string' && obj.staffName.trim()
          ? obj.staffName.trim()
          : 'موظف استقبال',
      day,
      shiftType,
      startTime:
        typeof obj.startTime === 'string'
          ? obj.startTime.trim()
          : SHIFT_PRESETS[shiftType].defaultStart,
      endTime:
        typeof obj.endTime === 'string'
          ? obj.endTime.trim()
          : SHIFT_PRESETS[shiftType].defaultEnd,
      location:
        typeof obj.desk === 'string' && obj.desk.trim()
          ? obj.desk.trim()
          : 'الاستقبال الرئيسي',
      notes:
        typeof obj.notes === 'string' && obj.notes.trim()
          ? obj.notes.trim()
          : undefined,
    });
  }

  return result;
}
