import { NextResponse } from 'next/server';
import { verifyFirebaseTokenOnly } from '@/lib/api-auth';
import { findOrAutoLinkExistingUser } from '@/db/users.ts';
import { resolveServerUserPermissions } from '@/lib/role-templates';
import { extractSafeAvatarUrl } from '@/lib/user-avatar';
import {
  getLoginMethodPolicy,
  getOnboardingState,
  listUnlinkedEmployees,
  rankEmployeesForApplicant,
  upsertPendingAccessRequest,
} from '@/lib/user-onboarding';

export async function POST(req: Request) {
  try {
    const loginMethod = await getLoginMethodPolicy();
    if (loginMethod === 'LOCAL_ONLY') {
      return NextResponse.json(
        {
          error:
            'تسجيل الدخول عبر Google معطّل حالياً من إعدادات النظام. يرجى استخدام الحساب المحلي.',
          loginMethodBlocked: true,
          loginMethod,
        },
        { status: 403 }
      );
    }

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
    const photoUrl =
      typeof decoded.picture === 'string' ? decoded.picture : null;

    const u = await findOrAutoLinkExistingUser(decoded.uid, email, displayName);

    if (u) {
      const effectivePermissions = await resolveServerUserPermissions(u.role, u.permissions);
      return NextResponse.json({
        user: {
          id: u.id,
          uid: u.uid,
          email: u.email,
          fullName: u.fullName,
          systemSignature: u.systemSignature ?? null,
          role: u.role,
          department: u.department,
          jobTitle: u.jobTitle,
          isActive: u.isActive,
          avatarUrl: extractSafeAvatarUrl(u.dashboardWidgets),
          permissions: effectivePermissions,
        },
        onboarding: null,
        loginMethod,
      });
    }

    // Unrecognized new user -> determine onboarding mode from system setting
    const state = await getOnboardingState();

    if (state.requireNewUserApproval) {
      const savedReq = await upsertPendingAccessRequest({
        uid: decoded.uid,
        email,
        displayName,
        photoUrl,
        resetRejected: false,
      });

      return NextResponse.json({
        user: null,
        onboarding: {
          mode: 'APPROVAL_REQUIRED' as const,
          status: savedReq.status,
          email: savedReq.email,
          displayName: savedReq.displayName,
          requestedAt: savedReq.requestedAt,
        },
      });
    }

    // Approval toggle is OFF -> require mandatory profile registration (Arabic triple name, email, username, password)
    // and start the new user with workspace-only ("مساحتي") permissions until Super Admin grants further access.
    const unlinked = await listUnlinkedEmployees({ includeSuperAdmin: false });
    const ranked = rankEmployeesForApplicant({ displayName, email }, unlinked).map(
      (emp) => ({
        id: emp.id,
        fullName: emp.fullName,
        department: emp.department,
        jobTitle: emp.jobTitle,
        matchScore: emp.matchScore,
      })
    );

    const existingReq = state.pendingRequests.find((r) => r.uid === decoded.uid);

    return NextResponse.json({
      user: null,
      onboarding: {
        mode: 'COMPLETE_REGISTRATION' as const,
        email: decoded.email ? decoded.email.trim().toLowerCase() : '',
        displayName,
        employees: ranked,
        pendingStatus: existingReq?.status ?? null,
      },
    });
  } catch (error) {
    console.error('POST /api/auth/sync error:', error);
    return NextResponse.json(
      { error: 'تعذر مزامنة بيانات الحساب مع الخادم' },
      { status: 500 }
    );
  }
}
