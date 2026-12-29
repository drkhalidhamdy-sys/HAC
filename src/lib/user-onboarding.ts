import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, users } from '@/db/schema.ts';
import { DEFAULT_CENTER_PROFILE } from '@/lib/center-settings';

export interface PendingUserAccessRequest {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  status: 'PENDING' | 'REJECTED';
  requestedAt: string;
  updatedAt: string;
}

export interface UnlinkedEmployeeCandidate {
  id: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  role: string;
  email: string | null;
  phone: string | null;
}

export interface PublicEmployeeOption {
  id: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  matchScore: number;
}

export type LoginMethodMode = 'GOOGLE_ONLY' | 'LOCAL_ONLY' | 'BOTH';

export const VALID_LOGIN_METHODS = new Set<LoginMethodMode>([
  'GOOGLE_ONLY',
  'LOCAL_ONLY',
  'BOTH',
]);

export function isValidLoginMethod(value: unknown): value is LoginMethodMode {
  return typeof value === 'string' && VALID_LOGIN_METHODS.has(value as LoginMethodMode);
}

export function sanitizeLoginMethod(value: unknown): LoginMethodMode {
  if (isValidLoginMethod(value)) return value;
  return process.env.NEXT_PUBLIC_LOCAL_ONLY === 'true' ? 'LOCAL_ONLY' : 'BOTH';
}

interface OnboardingState {
  requireNewUserApproval: boolean;
  loginMethod: LoginMethodMode;
  pendingRequests: PendingUserAccessRequest[];
}

const LOGIN_METHOD_CACHE_TTL_MS = 5_000;
let cachedLoginMethod: { value: LoginMethodMode; expiresAt: number } | null = null;

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function sanitizePendingRequests(raw: unknown): PendingUserAccessRequest[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: PendingUserAccessRequest[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const uid = typeof obj.uid === 'string' ? obj.uid.trim() : '';
    const email = typeof obj.email === 'string' ? obj.email.trim().toLowerCase() : '';
    if (!uid || !email || seen.has(uid)) continue;
    seen.add(uid);
    const displayName =
      typeof obj.displayName === 'string' && obj.displayName.trim()
        ? obj.displayName.trim().slice(0, 120)
        : email.split('@')[0] || 'مستخدم جديد';
    const photoUrl =
      typeof obj.photoUrl === 'string' &&
      (obj.photoUrl.startsWith('https://') || obj.photoUrl.startsWith('http://'))
        ? obj.photoUrl.slice(0, 500)
        : null;
    const status = obj.status === 'REJECTED' ? 'REJECTED' : 'PENDING';
    const requestedAt =
      typeof obj.requestedAt === 'string' && obj.requestedAt
        ? obj.requestedAt
        : new Date().toISOString();
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : requestedAt;

    list.push({
      uid,
      email,
      displayName,
      photoUrl,
      status,
      requestedAt,
      updatedAt,
    });
  }
  return list.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

async function readSettingsBag(): Promise<{
  exists: boolean;
  bag: Record<string, unknown>;
}> {
  const [row] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  return {
    exists: Boolean(row),
    bag: asRecord(row?.printTemplates),
  };
}

async function writeSettingsBag(
  exists: boolean,
  nextBag: Record<string, unknown>
): Promise<void> {
  const now = new Date();
  if (exists) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextBag,
        updatedAt: now,
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: DEFAULT_CENTER_PROFILE.centerName,
      printTemplates: nextBag,
      updatedAt: now,
    });
  }
}

export async function getOnboardingState(): Promise<OnboardingState> {
  const { bag } = await readSettingsBag();
  const cfg = asRecord(bag.userOnboardingConfig);
  const requireNewUserApproval = cfg.requireNewUserApproval === true;
  const loginMethod = sanitizeLoginMethod(cfg.loginMethod);
  cachedLoginMethod = {
    value: loginMethod,
    expiresAt: Date.now() + LOGIN_METHOD_CACHE_TTL_MS,
  };
  const pendingRequests = sanitizePendingRequests(bag.pendingUserAccessRequests);
  return {
    requireNewUserApproval,
    loginMethod,
    pendingRequests,
  };
}

export async function getLoginMethodPolicy(): Promise<LoginMethodMode> {
  const now = Date.now();
  if (cachedLoginMethod && cachedLoginMethod.expiresAt > now) {
    return cachedLoginMethod.value;
  }
  const { bag } = await readSettingsBag();
  const cfg = asRecord(bag.userOnboardingConfig);
  const loginMethod = sanitizeLoginMethod(cfg.loginMethod);
  cachedLoginMethod = {
    value: loginMethod,
    expiresAt: now + LOGIN_METHOD_CACHE_TTL_MS,
  };
  return loginMethod;
}

export async function setLoginMethodPolicy(
  mode: LoginMethodMode
): Promise<LoginMethodMode> {
  const normalized = sanitizeLoginMethod(mode);
  const { exists, bag } = await readSettingsBag();
  const cfg = asRecord(bag.userOnboardingConfig);
  const nextBag: Record<string, unknown> = {
    ...bag,
    userOnboardingConfig: {
      ...cfg,
      loginMethod: normalized,
      updatedAt: new Date().toISOString(),
    },
  };
  await writeSettingsBag(exists, nextBag);
  cachedLoginMethod = {
    value: normalized,
    expiresAt: Date.now() + LOGIN_METHOD_CACHE_TTL_MS,
  };
  return normalized;
}

export async function setRequireNewUserApproval(enabled: boolean): Promise<boolean> {
  const { exists, bag } = await readSettingsBag();
  const cfg = asRecord(bag.userOnboardingConfig);
  const nextBag: Record<string, unknown> = {
    ...bag,
    userOnboardingConfig: {
      ...cfg,
      requireNewUserApproval: Boolean(enabled),
      updatedAt: new Date().toISOString(),
    },
  };
  await writeSettingsBag(exists, nextBag);
  return Boolean(enabled);
}

export async function upsertPendingAccessRequest(input: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
  resetRejected?: boolean;
}): Promise<PendingUserAccessRequest> {
  const uid = input.uid.trim();
  const email = input.email.trim().toLowerCase();
  const displayName =
    (input.displayName || '').trim().slice(0, 120) ||
    email.split('@')[0] ||
    'مستخدم جديد';
  const photoUrl =
    typeof input.photoUrl === 'string' &&
    (input.photoUrl.startsWith('https://') || input.photoUrl.startsWith('http://'))
      ? input.photoUrl.slice(0, 500)
      : null;

  const { exists, bag } = await readSettingsBag();
  const list = sanitizePendingRequests(bag.pendingUserAccessRequests);
  const nowIso = new Date().toISOString();

  const existingIdx = list.findIndex((r) => r.uid === uid);
  let saved: PendingUserAccessRequest;

  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    saved = {
      ...prev,
      email,
      displayName: displayName || prev.displayName,
      photoUrl: photoUrl ?? prev.photoUrl,
      status: input.resetRejected ? 'PENDING' : prev.status,
      requestedAt: input.resetRejected ? nowIso : prev.requestedAt,
      updatedAt: nowIso,
    };
    list[existingIdx] = saved;
  } else {
    saved = {
      uid,
      email,
      displayName,
      photoUrl,
      status: 'PENDING',
      requestedAt: nowIso,
      updatedAt: nowIso,
    };
    list.unshift(saved);
  }

  // Keep latest 200 requests max
  const trimmed = list.slice(0, 200);
  await writeSettingsBag(exists, {
    ...bag,
    pendingUserAccessRequests: trimmed,
  });

  return saved;
}

export async function updatePendingAccessRequestStatus(
  uid: string,
  action: 'REJECT' | 'REMOVE'
): Promise<PendingUserAccessRequest | null> {
  const cleanUid = uid.trim();
  const { exists, bag } = await readSettingsBag();
  const list = sanitizePendingRequests(bag.pendingUserAccessRequests);
  const target = list.find((r) => r.uid === cleanUid) || null;
  if (!target) return null;

  let nextList: PendingUserAccessRequest[];
  if (action === 'REMOVE') {
    nextList = list.filter((r) => r.uid !== cleanUid);
  } else {
    const nowIso = new Date().toISOString();
    nextList = list.map((r) =>
      r.uid === cleanUid ? { ...r, status: 'REJECTED' as const, updatedAt: nowIso } : r
    );
  }

  await writeSettingsBag(exists, {
    ...bag,
    pendingUserAccessRequests: nextList,
  });

  return target;
}

export async function listUnlinkedEmployees(options?: {
  includeSuperAdmin?: boolean;
}): Promise<UnlinkedEmployeeCandidate[]> {
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      department: users.department,
      jobTitle: users.jobTitle,
      role: users.role,
      email: users.email,
      phone: users.phone,
    })
    .from(users)
    .where(and(isNull(users.uid), eq(users.isActive, true)))
    .orderBy(asc(users.fullName));

  if (options?.includeSuperAdmin) {
    return rows;
  }
  return rows.filter((r) => r.role !== 'SUPER_ADMIN');
}

function normalizeSearchName(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreEmployeeMatch(
  applicant: { displayName?: string | null; email?: string | null },
  employee: { fullName: string; email?: string | null }
): number {
  const appEmail = (applicant.email || '').trim().toLowerCase();
  const empEmail = (employee.email || '').trim().toLowerCase();

  if (appEmail && empEmail && appEmail === empEmail) {
    return 100;
  }

  const appNameNorm = normalizeSearchName(applicant.displayName);
  const empNameNorm = normalizeSearchName(employee.fullName);
  const emailLocalNorm = normalizeSearchName((appEmail.split('@')[0] || '').replace(/[._-]+/g, ' '));

  let score = 0;

  if (appNameNorm && empNameNorm) {
    if (appNameNorm === empNameNorm) {
      return 95;
    }
    if (empNameNorm.includes(appNameNorm) || appNameNorm.includes(empNameNorm)) {
      score = Math.max(score, 75);
    }

    const appTokens = appNameNorm.split(' ').filter((t) => t.length >= 2);
    const empTokens = empNameNorm.split(' ').filter((t) => t.length >= 2);
    if (appTokens.length > 0 && empTokens.length > 0) {
      let matched = 0;
      for (const at of appTokens) {
        if (empTokens.some((et) => et === at || et.startsWith(at) || at.startsWith(et))) {
          matched++;
        }
      }
      if (matched > 0) {
        const ratio = matched / Math.max(appTokens.length, empTokens.length);
        score = Math.max(score, Math.round(35 + ratio * 55));
      }
    }
  }

  if (emailLocalNorm && empNameNorm) {
    const emailTokens = emailLocalNorm.split(' ').filter((t) => t.length >= 3);
    const empTokens = empNameNorm.split(' ').filter((t) => t.length >= 2);
    for (const et of emailTokens) {
      if (empTokens.some((t) => t.includes(et) || et.includes(t))) {
        score = Math.max(score, 50);
      }
    }
  }

  return Math.min(99, score);
}

export function rankEmployeesForApplicant<
  T extends { id: string; fullName: string; email?: string | null },
>(
  applicant: { displayName?: string | null; email?: string | null },
  employees: T[]
): Array<T & { matchScore: number }> {
  return employees
    .map((emp) => ({
      ...emp,
      matchScore: scoreEmployeeMatch(applicant, emp),
    }))
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return a.fullName.localeCompare(b.fullName, 'ar');
    });
}

export async function linkGoogleUserToEmployee(input: {
  uid: string;
  email: string;
  employeeId: string;
  allowSuperAdmin?: boolean;
}): Promise<
  | { user: typeof users.$inferSelect; error?: undefined }
  | { user?: undefined; error: string; status: number }
> {
  const uid = input.uid.trim();
  const normalizedEmail = input.email.trim().toLowerCase();
  const employeeId = input.employeeId.trim();

  if (!uid || !normalizedEmail || !employeeId) {
    return { error: 'بيانات الربط غير مكتملة', status: 400 };
  }

  // Ensure this UID isn't already linked to another user
  const [alreadyLinked] = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (alreadyLinked) {
    return { user: alreadyLinked };
  }

  const [targetEmployee] = await db
    .select()
    .from(users)
    .where(eq(users.id, employeeId))
    .limit(1);

  if (!targetEmployee) {
    return { error: 'سجل الموظف المحدد غير موجود', status: 404 };
  }

  if (targetEmployee.uid) {
    return {
      error: 'هذا الموظف مرتبط بالفعل بحساب Google آخر',
      status: 409,
    };
  }

  if (!targetEmployee.isActive) {
    return {
      error: 'حساب هذا الموظف معطّل حالياً، يرجى مراجعة إدارة النظام',
      status: 403,
    };
  }

  if (targetEmployee.role === 'SUPER_ADMIN' && !input.allowSuperAdmin) {
    return {
      error: 'لا يمكن ربط هذا الحساب تلقائياً، يرجى التواصل مع مدير النظام',
      status: 403,
    };
  }

  // Ensure no other row holds this exact email already
  const [emailConflict] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizedEmail}`)
    .limit(1);

  if (emailConflict && emailConflict.id !== targetEmployee.id) {
    return {
      error: 'هذا البريد الإلكتروني مسجل بالفعل لحساب آخر في النظام',
      status: 409,
    };
  }

  const [linked] = await db
    .update(users)
    .set({
      uid,
      email: normalizedEmail,
      username: targetEmployee.username || uid,
      isActive: true,
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, targetEmployee.id), isNull(users.uid)))
    .returning();

  if (!linked) {
    return {
      error: 'تعذر إتمام الربط لأن الموظف تم ربطه للتو بحساب آخر',
      status: 409,
    };
  }

  await updatePendingAccessRequestStatus(uid, 'REMOVE');
  return { user: linked };
}
