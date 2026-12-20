import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';

export type HrAction = 'view' | 'create' | 'edit' | 'delete';

export async function requireHrAuth(
  req: Request,
  subModuleId = 'attendance',
  action: HrAction = 'view'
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

  if (!hasPermission(dbUser.role, dbUser.permissions, 'hr', subModuleId, action)) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            action === 'view'
              ? 'ليس لديك صلاحية الوصول إلى هذه الشاشة في قسم الموارد البشرية'
              : 'ليس لديك صلاحية تنفيذ هذا الإجراء في قسم الموارد البشرية',
        },
        { status: 403 }
      ),
    };
  }

  return { dbUser };
}
