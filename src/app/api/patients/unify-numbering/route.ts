import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule, resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import { unifyPatientFileNumbers } from '@/lib/patient-numbering-unify';

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const isPrivileged =
    auth.dbUser.role === 'SUPER_ADMIN' || auth.dbUser.role === 'MANAGER';
  if (!isPrivileged) {
    const eff = resolveEffectivePermissions(auth.dbUser.role, auth.dbUser.permissions);
    const allowed =
      Boolean(eff.subModules['patients:list']?.edit) ||
      canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'patients');
    if (!allowed) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية توحيد ترقيم ملفات المرضى' },
        { status: 403 }
      );
    }
  }

  try {
    const result = await unifyPatientFileNumbers({ onlyWhenMixed: false });

    if (result.updatedCount > 0 || result.settingsUpdated) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'UNIFY_PATIENT_FILE_NUMBERS',
        entity: 'patients',
        entityId: 'batch-numbering-unify',
        newData: {
          updatedCount: result.updatedCount,
          targetPrefix: result.targetPrefix,
          firstNewCode: result.firstNewCode,
          lastNewCode: result.lastNewCode,
          nextCode: result.nextCode,
        },
      });
    }

    revalidatePath('/dashboard/patients/list');
    revalidatePath('/dashboard/patients');
    revalidatePath('/dashboard/settings/numbering-tax');

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    console.error('POST /api/patients/unify-numbering error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'تعذر توحيد ترقيم ملفات المرضى',
      },
      { status: 500 }
    );
  }
}
