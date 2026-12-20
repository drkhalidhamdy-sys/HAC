import { resolveEffectivePermissions } from '@/lib/permissions';

export type HrTaskTargetType = 'EMPLOYEE' | 'DEPARTMENT';
export type HrTaskPriority = 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
export type HrTaskStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'PENDING_MANAGER_CONFIRMATION'
  | 'COMPLETED'
  | 'CANCELLED';
export type HrTaskKind = 'STANDARD' | 'MANAGER_CONFIRMATION';
export type HrConfirmationRefType = 'DAILY_TASK' | 'JOB_DUTY';

export const ALLOWED_HR_TASK_TARGETS = new Set<HrTaskTargetType>([
  'EMPLOYEE',
  'DEPARTMENT',
]);

export const ALLOWED_HR_TASK_PRIORITIES = new Set<HrTaskPriority>([
  'URGENT',
  'HIGH',
  'MEDIUM',
  'LOW',
]);

export const ALLOWED_HR_TASK_STATUSES = new Set<HrTaskStatus>([
  'PENDING',
  'IN_PROGRESS',
  'PENDING_MANAGER_CONFIRMATION',
  'COMPLETED',
  'CANCELLED',
]);

export const HR_TASK_TARGET_LABELS: Record<HrTaskTargetType, string> = {
  EMPLOYEE: 'موظف محدد',
  DEPARTMENT: 'قسم كامل',
};

export const HR_TASK_PRIORITY_LABELS: Record<HrTaskPriority, string> = {
  URGENT: 'عاجل جداً',
  HIGH: 'مرتفع',
  MEDIUM: 'متوسط',
  LOW: 'عادي',
};

export const HR_TASK_STATUS_LABELS: Record<HrTaskStatus, string> = {
  PENDING: 'بانتظار التنفيذ',
  IN_PROGRESS: 'قيد التنفيذ',
  PENDING_MANAGER_CONFIRMATION: 'في انتظار تأكيد المدير المباشر',
  COMPLETED: 'مكتملة ومؤكدة',
  CANCELLED: 'ملغاة',
};

export interface HrDailyTaskDepartment {
  id: string;
  name: string;
  managerName: string;
}

export interface HrDailyTaskEmployee {
  id: string;
  fullName: string;
  jobTitle: string;
  department: string;
  role: string;
}

export interface HrDailyTaskRecord {
  id: string;
  title: string;
  description: string;
  targetType: HrTaskTargetType;
  assignedToId: string;
  assignedToName: string;
  assignedToJobTitle: string;
  directManagerId: string;
  directManagerName: string;
  departmentId: string;
  departmentName: string;
  priority: HrTaskPriority;
  status: HrTaskStatus;
  taskKind: HrTaskKind;
  confirmationRefType: HrConfirmationRefType | null;
  confirmationRefId: string;
  confirmationEmployeeId: string;
  confirmationEmployeeName: string;
  points: number;
  taskDate: string;
  dueTime: string;
  completionProof: string;
  completedAt: string | null;
  completedByName: string;
  confirmedAt: string | null;
  confirmedByName: string;
  createdByName: string;
  createdAt: string;
}

export function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeDepartmentMatch(val?: string | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function doesHrDailyTaskApplyToUser(
  task: {
    targetType: string;
    assignedToId?: string | null;
    departmentName?: string | null;
  },
  user: {
    id: string;
    department?: string | null;
  }
): boolean {
  if (task.targetType === 'EMPLOYEE') {
    return Boolean(task.assignedToId && task.assignedToId === user.id);
  }
  if (task.targetType === 'DEPARTMENT') {
    const userDept = normalizeDepartmentMatch(user.department);
    const taskDept = normalizeDepartmentMatch(task.departmentName);
    return Boolean(userDept && taskDept && userDept === taskDept);
  }
  return false;
}

export function checkHrDailyTasksPermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(
    eff.subModules['hr:daily-tasks']?.[action] ||
      eff.subModules['management:tasks']?.[action]
  );
}
