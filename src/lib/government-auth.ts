import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';

export type GovernmentAction = 'view' | 'create' | 'edit' | 'delete';

export async function requireGovernmentAuth(
  req: Request,
  subModuleId: string,
  action: GovernmentAction = 'view'
) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return { errorResponse: auth.errorResponse };

  const dbUser = auth.dbUser;
  if (!dbUser) {
    return {
      errorResponse: NextResponse.json(
        { error: 'المستخدم غير مسجل بالنظام' },
        { status: 403 }
      ),
    };
  }

  if (dbUser.role === 'SUPER_ADMIN') {
    return { dbUser };
  }

  if (!hasPermission(dbUser.role, dbUser.permissions, 'government', subModuleId, action)) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            action === 'view'
              ? 'ليس لديك صلاحية الوصول إلى هذه الشاشة في قسم المصالح الحكومية'
              : 'ليس لديك صلاحية تنفيذ هذا الإجراء في قسم المصالح الحكومية',
        },
        { status: 403 }
      ),
    };
  }

  return { dbUser };
}

export function cleanText(value: unknown, maxLen = 400): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function cleanDateIso(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export function parseMoney(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Number(num.toFixed(2));
}

export function parseNonNegInt(value: unknown, fallback = 0): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function computeDaysUntil(dateInput: string | Date | null | undefined): number | null {
  if (!dateInput) return null;
  const target = typeof dateInput === 'string' ? new Date(`${dateInput.slice(0, 10)}T00:00:00`) : new Date(dateInput);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetMidnight = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / 86400000);
}
