export type DutyFrequency = 'daily' | 'weekly' | 'monthly' | 'as_needed';
export type DutyPriority = 'high' | 'medium' | 'normal';

export interface JobDutyItem {
  id: string;
  title: string;
  details: string;
  frequency: DutyFrequency;
  priority: DutyPriority;
  points: number;
}

export interface JobDescriptionRecord {
  id: string;
  departmentName: string;
  jobTitle: string;
  summary: string;
  responsibilities: string;
  duties: JobDutyItem[];
  assignedEmployeeIds: string[];
  directManagerId: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type DutyApprovalStatus =
  | 'PENDING_EXECUTION'
  | 'PENDING_MANAGER_CONFIRMATION'
  | 'CONFIRMED';

export interface DutyCompletionEntry {
  done: boolean;
  approvalStatus?: DutyApprovalStatus;
  proof: string;
  completedAt: string;
  executedAt?: string;
  confirmedAt?: string;
  confirmedById?: string;
  confirmedByName?: string;
  directManagerId?: string;
  confirmationTaskId?: string;
}

export interface PersonalTaskRecord {
  id: string;
  title: string;
  priority: 'عاجل' | 'متوسط' | 'عادي';
  done: boolean;
  proof: string;
  createdAt: string;
  completedAt?: string;
}

export const DUTY_FREQUENCY_LABELS: Record<DutyFrequency, string> = {
  daily: 'يومية',
  weekly: 'أسبوعية',
  monthly: 'شهرية',
  as_needed: 'عند الحاجة',
};

export const DUTY_PRIORITY_LABELS: Record<DutyPriority, string> = {
  high: 'أولوية قصوى',
  medium: 'أولوية متوسطة',
  normal: 'أولوية عادية',
};

export interface DepartmentJobPosition {
  id: string;
  departmentName: string;
  title: string;
  createdAt: string;
}

export const DEFAULT_HR_DEPARTMENTS = [
  'الاستقبال وخدمة العملاء',
  'العيادات والتمريض',
  'الحسابات والخزينة',
  'الصيدلية والمخازن',
  'الإدارة والشؤون الإدارية',
];

export const DEFAULT_HR_JOB_POSITIONS: DepartmentJobPosition[] = [
  { id: 'pos-rec-1', departmentName: 'الاستقبال وخدمة العملاء', title: 'مشرف استقبال', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-rec-2', departmentName: 'الاستقبال وخدمة العملاء', title: 'موظف استقبال', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-rec-3', departmentName: 'الاستقبال وخدمة العملاء', title: 'مسؤول خدمة عملاء', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-nur-1', departmentName: 'العيادات والتمريض', title: 'رئيس تمريض', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-nur-2', departmentName: 'العيادات والتمريض', title: 'ممرض / ممرضة عيادة', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-nur-3', departmentName: 'العيادات والتمريض', title: 'مساعد طبيب', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-acc-1', departmentName: 'الحسابات والخزينة', title: 'المدير المالي', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-acc-2', departmentName: 'الحسابات والخزينة', title: 'محاسب عام', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-acc-3', departmentName: 'الحسابات والخزينة', title: 'أمين خزينة', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-inv-1', departmentName: 'الصيدلية والمخازن', title: 'مسؤول مخزن', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-inv-2', departmentName: 'الصيدلية والمخازن', title: 'مسؤول مشتريات', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-adm-1', departmentName: 'الإدارة والشؤون الإدارية', title: 'مدير المركز', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-adm-2', departmentName: 'الإدارة والشؤون الإدارية', title: 'مسؤول موارد بشرية', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pos-adm-3', departmentName: 'الإدارة والشؤون الإدارية', title: 'منسق إداري', createdAt: '2026-01-01T00:00:00.000Z' },
];

export function sanitizeJobPositions(raw: unknown): DepartmentJobPosition[] {
  if (raw === undefined || raw === null) {
    return DEFAULT_HR_JOB_POSITIONS;
  }
  if (!Array.isArray(raw)) return [];
  const out: DepartmentJobPosition[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : crypto.randomUUID();
    const departmentName =
      typeof obj.departmentName === 'string' ? obj.departmentName.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!departmentName || !title) continue;
    const dedupeKey = `${departmentName}::${title}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      id,
      departmentName,
      title,
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return out;
}

export function sanitizeJobDuties(raw: unknown): JobDutyItem[] {
  if (!Array.isArray(raw)) return [];
  const out: JobDutyItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!title) continue;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : crypto.randomUUID();
    const details = typeof obj.details === 'string' ? obj.details.trim() : '';
    const frequency: DutyFrequency =
      obj.frequency === 'daily' ||
      obj.frequency === 'weekly' ||
      obj.frequency === 'monthly' ||
      obj.frequency === 'as_needed'
        ? obj.frequency
        : 'daily';
    const priority: DutyPriority =
      obj.priority === 'high' || obj.priority === 'medium'
        ? obj.priority
        : 'normal';
    const rawPts = Number(obj.points);
    const points =
      Number.isFinite(rawPts) && rawPts >= 0
        ? Math.min(100000, Math.round(rawPts * 100) / 100)
        : 0;

    out.push({ id, title, details, frequency, priority, points });
  }
  return out;
}

export function sanitizeJobDescriptions(raw: unknown): JobDescriptionRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: JobDescriptionRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const departmentName =
      typeof obj.departmentName === 'string' ? obj.departmentName.trim() : '';
    const jobTitle =
      typeof obj.jobTitle === 'string' ? obj.jobTitle.trim() : '';
    const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
    const responsibilities =
      typeof obj.responsibilities === 'string'
        ? obj.responsibilities.trim()
        : '';

    if (!id || !departmentName || !jobTitle) continue;

    const duties = sanitizeJobDuties(obj.duties);
    const assignedEmployeeIds = Array.isArray(obj.assignedEmployeeIds)
      ? Array.from(
          new Set(
            obj.assignedEmployeeIds
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim())
          )
        )
      : [];

    const directManagerId =
      typeof obj.directManagerId === 'string' ? obj.directManagerId.trim() : '';

    const nowIso = new Date().toISOString();
    out.push({
      id,
      departmentName,
      jobTitle,
      summary,
      responsibilities,
      duties,
      assignedEmployeeIds,
      directManagerId,
      createdBy:
        typeof obj.createdBy === 'string' && obj.createdBy.trim()
          ? obj.createdBy.trim()
          : 'الموارد البشرية',
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : nowIso,
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt
          ? obj.updatedAt
          : nowIso,
    });
  }
  return out;
}

export function sanitizeDutyCompletions(
  raw: unknown
): Record<string, DutyCompletionEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, DutyCompletionEntry> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const rawStatus = obj.approvalStatus;
    const approvalStatus: DutyApprovalStatus =
      rawStatus === 'PENDING_MANAGER_CONFIRMATION' ||
      rawStatus === 'CONFIRMED' ||
      rawStatus === 'PENDING_EXECUTION'
        ? rawStatus
        : Boolean(obj.done)
          ? 'CONFIRMED'
          : 'PENDING_EXECUTION';

    out[key] = {
      done: approvalStatus === 'CONFIRMED',
      approvalStatus,
      proof: typeof obj.proof === 'string' ? obj.proof.trim() : '',
      completedAt:
        typeof obj.completedAt === 'string' && obj.completedAt
          ? obj.completedAt
          : new Date().toISOString(),
      executedAt:
        typeof obj.executedAt === 'string' && obj.executedAt
          ? obj.executedAt
          : undefined,
      confirmedAt:
        typeof obj.confirmedAt === 'string' && obj.confirmedAt
          ? obj.confirmedAt
          : undefined,
      confirmedById:
        typeof obj.confirmedById === 'string' && obj.confirmedById.trim()
          ? obj.confirmedById.trim()
          : undefined,
      confirmedByName:
        typeof obj.confirmedByName === 'string' && obj.confirmedByName.trim()
          ? obj.confirmedByName.trim()
          : undefined,
      directManagerId:
        typeof obj.directManagerId === 'string' && obj.directManagerId.trim()
          ? obj.directManagerId.trim()
          : undefined,
      confirmationTaskId:
        typeof obj.confirmationTaskId === 'string' && obj.confirmationTaskId.trim()
          ? obj.confirmationTaskId.trim()
          : undefined,
    };
  }
  return out;
}

export function sanitizePersonalTasks(raw: unknown): PersonalTaskRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: PersonalTaskRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!id || !title) continue;
    const priority =
      obj.priority === 'عاجل' || obj.priority === 'متوسط' ? obj.priority : 'عادي';
    out.push({
      id,
      title,
      priority,
      done: Boolean(obj.done),
      proof: typeof obj.proof === 'string' ? obj.proof.trim() : '',
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : new Date().toISOString(),
      completedAt:
        typeof obj.completedAt === 'string' && obj.completedAt
          ? obj.completedAt
          : undefined,
    });
  }
  return out;
}

export function getDutyPeriodKey(
  jobId: string,
  dutyId: string,
  frequency: DutyFrequency,
  now = new Date()
): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  if (frequency === 'daily') {
    return `${yyyy}-${mm}-${dd}:${jobId}:${dutyId}`;
  }
  if (frequency === 'weekly') {
    const startOfYear = new Date(yyyy, 0, 1);
    const diffDays = Math.floor(
      (now.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000)
    );
    const weekNum = Math.ceil((diffDays + startOfYear.getDay() + 1) / 7);
    return `${yyyy}-W${String(weekNum).padStart(2, '0')}:${jobId}:${dutyId}`;
  }
  if (frequency === 'monthly') {
    return `${yyyy}-${mm}:${jobId}:${dutyId}`;
  }
  return `ever:${jobId}:${dutyId}`;
}

export function doesJobApplyToUser(
  job: JobDescriptionRecord,
  user: { id: string; department?: string | null; jobTitle?: string | null }
): boolean {
  if (job.assignedEmployeeIds.includes(user.id)) return true;
  const userDept = (user.department || '').trim();
  const userTitle = (user.jobTitle || '').trim();
  if (
    userDept &&
    userTitle &&
    userDept === job.departmentName &&
    userTitle === job.jobTitle
  ) {
    return true;
  }
  return false;
}
