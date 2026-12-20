import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, safeClosings, safes } from '@/db/schema.ts';

export interface SafeClosingLockInfo {
  safeId: string;
  safeName: string;
  latestClosedDate: string; // YYYY-MM-DD
}

export interface PeriodLockPolicy {
  accountingLockDate: string | null; // YYYY-MM-DD
  autoLockOnDailyClosing: boolean;
  latestGlobalDailyClosingDate: string | null;
  safeClosingLocks: SafeClosingLockInfo[];
  todayYmd: string;
}

export interface DateLockCheckResult {
  isLocked: boolean;
  lockSource: 'GLOBAL_LOCK' | 'DAILY_CLOSING' | null;
  lockedUntilDate: string | null;
  lockReason: string | null;
  isBackdated: boolean;
  targetYmd: string;
  todayYmd: string;
}

export function toYmdDate(input: Date | string | null | undefined): string {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayYmd(): string {
  return toYmdDate(new Date());
}

export function isValidYmd(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false;
  const parsed = new Date(`${val.trim()}T12:00:00.000Z`);
  return !Number.isNaN(parsed.getTime());
}

export function isPeriodLockAdmin(dbUser: { role: string }): boolean {
  return dbUser.role === 'SUPER_ADMIN';
}

const SAFE_EVIDENCE_DATA_URL_REGEX =
  /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/;

export function validateEvidenceDataUrl(raw: unknown): {
  valid: boolean;
  value: string | null;
  error?: string;
} {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: null, error: 'صيغة المستند المرفق غير صالحة' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: null };
  }
  // Limit ~2.5MB base64 payload (~1.8MB binary file)
  if (trimmed.length > 3_400_000) {
    return {
      valid: false,
      value: null,
      error: 'حجم المستند المرفق كبير جداً (الحد الأقصى 1.8 ميجابايت)',
    };
  }
  if (!SAFE_EVIDENCE_DATA_URL_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: null,
      error: 'يُسمح فقط بإرفاق صور (PNG / JPG / WEBP) أو ملفات PDF كمستند مؤيد',
    };
  }
  return { valid: true, value: trimmed };
}

export async function getPeriodLockPolicy(): Promise<PeriodLockPolicy> {
  const todayYmd = getTodayYmd();

  const [settingsRow, closingRows, safeRows] = await Promise.all([
    db.select().from(centerSettings).limit(1).then((r) => r[0] ?? null),
    db
      .select({
        safeId: safeClosings.safeId,
        closingDate: safeClosings.closingDate,
        isClosed: safeClosings.isClosed,
      })
      .from(safeClosings)
      .where(eq(safeClosings.isClosed, true))
      .orderBy(desc(safeClosings.closingDate)),
    db.select({ id: safes.id, name: safes.name }).from(safes),
  ]);

  const safeNameMap = new Map(safeRows.map((s) => [s.id, s.name]));
  const latestBySafe = new Map<string, string>();
  let latestGlobalDailyClosingDate: string | null = null;

  for (const row of closingRows) {
    const ymd = toYmdDate(row.closingDate);
    if (!ymd) continue;
    if (!latestGlobalDailyClosingDate || ymd > latestGlobalDailyClosingDate) {
      latestGlobalDailyClosingDate = ymd;
    }
    const cur = latestBySafe.get(row.safeId);
    if (!cur || ymd > cur) {
      latestBySafe.set(row.safeId, ymd);
    }
  }

  const safeClosingLocks: SafeClosingLockInfo[] = Array.from(latestBySafe.entries()).map(
    ([safeId, latestClosedDate]) => ({
      safeId,
      safeName: safeNameMap.get(safeId) || 'خزينة',
      latestClosedDate,
    })
  );

  return {
    accountingLockDate: settingsRow?.accountingLockDate || null,
    autoLockOnDailyClosing:
      settingsRow?.autoLockOnDailyClosing !== undefined
        ? Boolean(settingsRow.autoLockOnDailyClosing)
        : true,
    latestGlobalDailyClosingDate,
    safeClosingLocks,
    todayYmd,
  };
}

export async function checkDateLockStatus(params: {
  targetDate: Date | string;
  safeId?: string | null;
}): Promise<DateLockCheckResult> {
  const policy = await getPeriodLockPolicy();
  const targetYmd = toYmdDate(params.targetDate) || policy.todayYmd;
  const isBackdated = targetYmd < policy.todayYmd;

  // 1. Check explicit Global Accounting Period Lock
  if (policy.accountingLockDate && targetYmd <= policy.accountingLockDate) {
    return {
      isLocked: true,
      lockSource: 'GLOBAL_LOCK',
      lockedUntilDate: policy.accountingLockDate,
      lockReason: `الفترة المحاسبية مقفلة حتى تاريخ ${policy.accountingLockDate}. لا يمكن الإضافة أو التعديل أو الحذف المباشر؛ يرجى رفع طلب قيد/تسوية بأثر رجعي لاعتماد المدير العام.`,
      isBackdated,
      targetYmd,
      todayYmd: policy.todayYmd,
    };
  }

  // 2. Check Daily Safe Closing Auto-Lock
  if (policy.autoLockOnDailyClosing) {
    if (params.safeId) {
      const safeLock = policy.safeClosingLocks.find((s) => s.safeId === params.safeId);
      if (safeLock && targetYmd <= safeLock.latestClosedDate) {
        return {
          isLocked: true,
          lockSource: 'DAILY_CLOSING',
          lockedUntilDate: safeLock.latestClosedDate,
          lockReason: `تم اعتماد الجرد والإقفال اليومي لـ «${safeLock.safeName}» حتى تاريخ ${safeLock.latestClosedDate}. لإضافة أو تسوية حركة في هذه الفترة يرجى رفع طلب أثر رجعي للمدير العام.`,
          isBackdated,
          targetYmd,
          todayYmd: policy.todayYmd,
        };
      }
    } else if (
      policy.latestGlobalDailyClosingDate &&
      targetYmd <= policy.latestGlobalDailyClosingDate
    ) {
      return {
        isLocked: true,
        lockSource: 'DAILY_CLOSING',
        lockedUntilDate: policy.latestGlobalDailyClosingDate,
        lockReason: `تاريخ الحركة (${targetYmd}) يقع ضمن فترة تم إقفال جردها اليومي (حتى ${policy.latestGlobalDailyClosingDate}). يرجى رفع طلب أثر رجعي لاعتماد المدير العام.`,
        isBackdated,
        targetYmd,
        todayYmd: policy.todayYmd,
      };
    }
  }

  return {
    isLocked: false,
    lockSource: null,
    lockedUntilDate: null,
    lockReason: null,
    isBackdated,
    targetYmd,
    todayYmd: policy.todayYmd,
  };
}
