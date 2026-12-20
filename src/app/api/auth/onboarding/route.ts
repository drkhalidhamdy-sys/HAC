import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyFirebaseTokenOnly } from '@/lib/api-auth';
import { findOrAutoLinkExistingUser } from '@/db/users.ts';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { extractSafeAvatarUrl } from '@/lib/user-avatar';
import { logAudit } from '@/lib/security';
import {
  getOnboardingState,
  linkGoogleUserToEmployee,
  upsertPendingAccessRequest,
} from '@/lib/user-onboarding';

export async function POST(req: Request) {
  try {
    const verified = await verifyFirebaseTokenOnly(req);
    if ('errorResponse' in verified && verified.errorResponse) {
      return verified.errorResponse;
    }

    const decoded = verified.decoded;
    const email = (decoded.email || `${decoded.uid}@user.local`).trim().toLowerCase();
    const displayName =
      (typeof decoded.name === 'string' && decoded.name.trim()) ||
      email.split('@')[0] ||
      'مستخدم جديد';
    const photoUrl = typeof decoded.picture === 'string' ? decoded.picture : null;

    const body = await req.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim() : '';

    // If user is already linked, return them directly
    const existing = await findOrAutoLinkExistingUser(decoded.uid, email, displayName);
    if (existing) {
      return NextResponse.json({
        user: {
          id: existing.id,
          uid: existing.uid,
          email: existing.email,
          fullName: existing.fullName,
          role: existing.role,
          department: existing.department,
          jobTitle: existing.jobTitle,
          isActive: existing.isActive,
          avatarUrl: extractSafeAvatarUrl(existing.dashboardWidgets),
          permissions: resolveEffectivePermissions(existing.role, existing.permissions),
        },
        onboarding: null,
      });
    }

    if (action === 'request-approval') {
      const savedReq = await upsertPendingAccessRequest({
        uid: decoded.uid,
        email,
        displayName,
        photoUrl,
        resetRejected: true,
      });

      revalidatePath('/dashboard/settings/users-roles');

      return NextResponse.json({
        success: true,
        onboarding: {
          mode: 'APPROVAL_REQUIRED' as const,
          status: savedReq.status,
          email: savedReq.email,
          displayName: savedReq.displayName,
          requestedAt: savedReq.requestedAt,
        },
      });
    }

    if (action === 'self-link') {
      const state = await getOnboardingState();
      if (state.requireNewUserApproval) {
        return NextResponse.json(
          {
            error:
              'تم تفعيل وضع موافقة مدير النظام؛ يرجى انتظار موافقة مدير النظام لربط حسابك.',
          },
          { status: 403 }
        );
      }

      const employeeId =
        typeof body?.employeeId === 'string' ? body.employeeId.trim() : '';
      if (!employeeId) {
        return NextResponse.json(
          { error: 'يرجى اختيار اسمك من قائمة الموظفين أولاً' },
          { status: 400 }
        );
      }

      const result = await linkGoogleUserToEmployee({
        uid: decoded.uid,
        email,
        employeeId,
        allowSuperAdmin: false,
      });

      if ('error' in result && result.error) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status || 400 }
        );
      }

      const linked = result.user!;
      await logAudit({
        userId: linked.id,
        action: 'SELF_LINK_EMPLOYEE_ACCOUNT',
        entity: 'users',
        entityId: linked.id,
        newData: {
          fullName: linked.fullName,
          email: linked.email,
          role: linked.role,
        },
      });

      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');

      return NextResponse.json({
        user: {
          id: linked.id,
          uid: linked.uid,
          email: linked.email,
          fullName: linked.fullName,
          role: linked.role,
          department: linked.department,
          jobTitle: linked.jobTitle,
          isActive: linked.isActive,
          avatarUrl: extractSafeAvatarUrl(linked.dashboardWidgets),
          permissions: resolveEffectivePermissions(linked.role, linked.permissions),
        },
        onboarding: null,
      });
    }

    return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/auth/onboarding error:', error);
    return NextResponse.json(
      { error: 'تعذر إتمام عملية الربط أو إرسال الطلب' },
      { status: 500 }
    );
  }
}
