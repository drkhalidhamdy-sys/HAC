import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { adminAuth } from './firebase-admin';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { findOrAutoLinkExistingUser } from '@/db/users.ts';
import { getLocalSessionFromRequest } from './local-auth';
import { getLoginMethodPolicy } from './user-onboarding';

export async function verifyFirebaseTokenOnly(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Missing token' },
        { status: 401 }
      ),
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return { decoded };
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return {
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Invalid token' },
        { status: 401 }
      ),
    };
  }
}

export async function requireApiAuth(
  req: Request,
  options?: { allowInactive?: boolean }
) {
  const authHeader = req.headers.get('authorization');

  // 1. Firebase Bearer Token Auth (Cloud / Google Sign-In)
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const verified = await verifyFirebaseTokenOnly(req);
    if (verified.errorResponse) {
      return { errorResponse: verified.errorResponse };
    }

    const decoded = verified.decoded!;
    try {
      const dbUser = await findOrAutoLinkExistingUser(
        decoded.uid,
        decoded.email || `${decoded.uid}@user.local`,
        decoded.name
      );

      if (!dbUser) {
        return {
          errorResponse: NextResponse.json(
            {
              error: 'الحساب بانتظار الربط بسجل الموظف أو موافقة مدير النظام',
              onboardingRequired: true,
            },
            { status: 403 }
          ),
        };
      }

      if (!options?.allowInactive && dbUser.isActive === false) {
        return {
          errorResponse: NextResponse.json(
            { error: 'تم تعطيل هذا الحساب من قِبل إدارة النظام' },
            { status: 403 }
          ),
        };
      }

      const loginMethod = await getLoginMethodPolicy();
      if (loginMethod === 'LOCAL_ONLY' && dbUser.role !== 'SUPER_ADMIN') {
        return {
          errorResponse: NextResponse.json(
            {
              error:
                'تسجيل الدخول عبر Google معطّل حالياً من إعدادات النظام. يرجى استخدام الحساب المحلي.',
              loginMethodBlocked: true,
            },
            { status: 403 }
          ),
        };
      }

      return { decoded, dbUser };
    } catch (error) {
      console.error('Error resolving authenticated user:', error);
      return {
        errorResponse: NextResponse.json(
          { error: 'تعذر التحقق من حساب المستخدم في قاعدة البيانات' },
          { status: 500 }
        ),
      };
    }
  }

  // 2. Local On-Premise / LAN Signed HttpOnly Cookie Session
  const localSession = getLocalSessionFromRequest(req);
  if (!localSession) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Missing token' },
        { status: 401 }
      ),
    };
  }

  try {
    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, localSession.sub))
      .limit(1);

    if (!dbUser) {
      return {
        errorResponse: NextResponse.json(
          { error: 'Unauthorized: Session user not found' },
          { status: 401 }
        ),
      };
    }

    if (!options?.allowInactive && dbUser.isActive === false) {
      return {
        errorResponse: NextResponse.json(
          { error: 'تم تعطيل هذا الحساب من قِبل إدارة النظام' },
          { status: 403 }
        ),
      };
    }

    const loginMethod = await getLoginMethodPolicy();
    if (loginMethod === 'GOOGLE_ONLY' && dbUser.role !== 'SUPER_ADMIN') {
      return {
        errorResponse: NextResponse.json(
          {
            error:
              'تسجيل الدخول بالحساب المحلي معطّل حالياً من إعدادات النظام. يرجى تسجيل الدخول عبر Google.',
            loginMethodBlocked: true,
          },
          { status: 403 }
        ),
      };
    }

    return {
      decoded: {
        uid: dbUser.uid || `local:${dbUser.id}`,
        email: dbUser.email || (dbUser.username ? `${dbUser.username}@local` : undefined),
        name: dbUser.fullName,
      },
      dbUser,
    };
  } catch (error) {
    console.error('Error resolving local session user:', error);
    return {
      errorResponse: NextResponse.json(
        { error: 'تعذر التحقق من جلسة الدخول المحلية' },
        { status: 500 }
      ),
    };
  }
}
