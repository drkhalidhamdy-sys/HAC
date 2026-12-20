import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule, canAccessSubModule } from '@/lib/permissions';

export async function requireReportsAuth(
  req: Request,
  subModuleId: string,
  alsoAllowModules: string[] = []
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

  const allowed =
    canAccessSubModule(dbUser.role, dbUser.permissions, 'reports', subModuleId) ||
    alsoAllowModules.some((m) => canAccessModule(dbUser.role, dbUser.permissions, m));

  if (!allowed) {
    return {
      errorResponse: NextResponse.json(
        { error: 'ليس لديك صلاحية عرض هذا التقرير' },
        { status: 403 }
      ),
    };
  }

  return { dbUser };
}

export function parseDateRange(searchParams: URLSearchParams) {
  const fromParam = searchParams.get('from') || '';
  const toParam = searchParams.get('to') || '';
  const fromDate = fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : null;
  const toDate = toParam ? new Date(`${toParam}T23:59:59.999Z`) : null;

  const isInRange = (val: Date | string | null | undefined) => {
    if (!val) return false;
    const d = typeof val === 'string' ? new Date(val) : val;
    if (Number.isNaN(d.getTime())) return false;
    if (fromDate && !Number.isNaN(fromDate.getTime()) && d < fromDate) return false;
    if (toDate && !Number.isNaN(toDate.getTime()) && d > toDate) return false;
    return true;
  };

  return { fromParam, toParam, fromDate, toDate, isInRange };
}
