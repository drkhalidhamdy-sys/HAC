import { resolveEffectivePermissions } from '@/lib/permissions';

export type HrPointSourceType =
  | 'JOB_DUTY'
  | 'DAILY_TASK'
  | 'INVOICE'
  | 'INVOICE_REFUND'
  | 'APPOINTMENT'
  | 'MANAGER_CONFIRMATION'
  | 'MANUAL';

export const HR_POINT_SOURCE_LABELS: Record<HrPointSourceType, string> = {
  JOB_DUTY: 'مهمة وظيفية ثابتة',
  DAILY_TASK: 'مهمة يومية خاصة',
  INVOICE: 'تسجيل فاتورة',
  INVOICE_REFUND: 'استرداد / إلغاء فاتورة',
  APPOINTMENT: 'تسجيل حجز موعد جديد',
  MANAGER_CONFIRMATION: 'تأكيد تنفيذ مهمة (المدير المباشر)',
  MANUAL: 'تعديل نقاط يدوي',
};

export interface HrPointsConfig {
  enabled: boolean;
  pointValueEgp: number;
  invoicePoints: number;
  invoiceOnlyPaid: boolean;
  excludeRefundedInvoices: boolean;
  appointmentPoints: number;
  managerConfirmationPoints: number;
  defaultJobDutyPoints: number;
  defaultDailyTaskPoints: number;
}

export const DEFAULT_HR_POINTS_CONFIG: HrPointsConfig = {
  enabled: true,
  pointValueEgp: 1,
  invoicePoints: 2,
  invoiceOnlyPaid: false,
  excludeRefundedInvoices: true,
  appointmentPoints: 1,
  managerConfirmationPoints: 1,
  defaultJobDutyPoints: 1,
  defaultDailyTaskPoints: 5,
};

export interface EmployeeMonthlyPointsRow {
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  employeeJobTitle: string;
  jobDutyPoints: number;
  dailyTaskPoints: number;
  invoicePoints: number;
  appointmentPoints: number;
  managerConfirmationPoints: number;
  manualPoints: number;
  totalPoints: number;
  estimatedAmountEgp: number;
  transactionsCount: number;
  postedIncentiveId: string | null;
  postedIncentiveAmount: number;
  postedIncentiveStatus: string | null;
}

export interface HrPointTransactionItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  sourceType: HrPointSourceType;
  sourceKey: string;
  title: string;
  points: number;
  pointValueSnapshot: number;
  month: string;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export function getCurrentYearMonth(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function roundPoints(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function sanitizePointsValue(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(100000, roundPoints(num));
}

export function sanitizeHrPointsConfig(raw: unknown): HrPointsConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_HR_POINTS_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const pointValueEgp = Number(obj.pointValueEgp);
  const invoicePoints = Number(obj.invoicePoints);
  const appointmentPoints = Number(obj.appointmentPoints);
  const managerConfirmationPoints = Number(obj.managerConfirmationPoints);
  const defaultJobDutyPoints = Number(obj.defaultJobDutyPoints);
  const defaultDailyTaskPoints = Number(obj.defaultDailyTaskPoints);

  return {
    enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : true,
    pointValueEgp:
      Number.isFinite(pointValueEgp) && pointValueEgp > 0
        ? Math.min(100000, roundPoints(pointValueEgp))
        : DEFAULT_HR_POINTS_CONFIG.pointValueEgp,
    invoicePoints:
      Number.isFinite(invoicePoints) && invoicePoints >= 0
        ? Math.min(100000, roundPoints(invoicePoints))
        : DEFAULT_HR_POINTS_CONFIG.invoicePoints,
    invoiceOnlyPaid: Boolean(obj.invoiceOnlyPaid),
    excludeRefundedInvoices:
      obj.excludeRefundedInvoices !== undefined
        ? Boolean(obj.excludeRefundedInvoices)
        : DEFAULT_HR_POINTS_CONFIG.excludeRefundedInvoices,
    appointmentPoints:
      obj.appointmentPoints !== undefined &&
      Number.isFinite(appointmentPoints) &&
      appointmentPoints >= 0
        ? Math.min(100000, roundPoints(appointmentPoints))
        : DEFAULT_HR_POINTS_CONFIG.appointmentPoints,
    managerConfirmationPoints:
      obj.managerConfirmationPoints !== undefined &&
      Number.isFinite(managerConfirmationPoints) &&
      managerConfirmationPoints >= 0
        ? Math.min(100000, roundPoints(managerConfirmationPoints))
        : DEFAULT_HR_POINTS_CONFIG.managerConfirmationPoints,
    defaultJobDutyPoints:
      Number.isFinite(defaultJobDutyPoints) && defaultJobDutyPoints >= 0
        ? Math.min(100000, roundPoints(defaultJobDutyPoints))
        : DEFAULT_HR_POINTS_CONFIG.defaultJobDutyPoints,
    defaultDailyTaskPoints:
      Number.isFinite(defaultDailyTaskPoints) && defaultDailyTaskPoints >= 0
        ? Math.min(100000, roundPoints(defaultDailyTaskPoints))
        : DEFAULT_HR_POINTS_CONFIG.defaultDailyTaskPoints,
  };
}

export function checkHrPointsPermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['hr:bonuses']?.[action]);
}

export function getPointsBonusMarker(month: string): string {
  return `[POINTS_BONUS:${month}]`;
}
