import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';

export type InventoryAction = 'view' | 'create' | 'edit' | 'delete';

export async function requireInventoryAuth(
  req: Request,
  subModuleId: string,
  action: InventoryAction = 'view'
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

  if (!hasPermission(dbUser.role, dbUser.permissions, 'inventory', subModuleId, action)) {
    return {
      errorResponse: NextResponse.json(
        {
          error:
            action === 'view'
              ? 'ليس لديك صلاحية الوصول إلى هذه الشاشة في قسم المخزن'
              : 'ليس لديك صلاحية تنفيذ هذا الإجراء في قسم المخزن',
        },
        { status: 403 }
      ),
    };
  }

  return { dbUser };
}
