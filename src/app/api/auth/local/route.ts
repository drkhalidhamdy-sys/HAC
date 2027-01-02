import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import {
  buildClearLocalSessionCookieHeader,
  buildLocalSessionCookieHeader,
  getLocalSessionFromRequest,
  hashLocalPassword,
  shouldUseSecureCookie,
  signLocalSessionToken,
  verifyLocalPassword,
} from '@/lib/local-auth';
import {
  getDefaultPermissionsForRole,
  getWorkspaceOnlyPermissions,
} from '@/lib/permissions';
import { resolveServerUserPermissions } from '@/lib/role-templates';
import { validateNewUserRegistrationPayload } from '@/lib/registration-validation';
import { logAudit } from '@/lib/security';
import { getLoginMethodPolicy } from '@/lib/user-onboarding';
import { getServerAppBranding } from '@/lib/app-branding';

export const dynamic = 'force-dynamic';

// Simple in-memory rate limiters for local login and self-registration attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const registerAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REGISTRATIONS_PER_HOUR = 10;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;

function isRegisterRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = registerAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return false;
  return entry.count >= MAX_REGISTRATIONS_PER_HOUR;
}

function recordRegistrationAttempt(ip: string) {
  const now = Date.now();
  const entry = registerAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    registerAttempts.set(ip, { count: 1, resetAt: now + REGISTER_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local';
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) return false;
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(key: string) {
  loginAttempts.delete(key);
}

async function toClientUser(dbUser: typeof users.$inferSelect) {
  const effectivePermissions = await resolveServerUserPermissions(
    dbUser.role,
    dbUser.permissions
  );
  return {
    id: dbUser.id,
    uid: dbUser.uid,
    username: dbUser.username,
    email: dbUser.email,
    fullName: dbUser.fullName,
    systemSignature: dbUser.systemSignature ?? null,
    role: dbUser.role,
    department: dbUser.department,
    jobTitle: dbUser.jobTitle,
    isActive: dbUser.isActive,
    permissions: effectivePermissions,
  };
}

export async function GET(req: Request) {
  try {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    const totalUsers = Number(countRow?.count ?? 0);
    const bootstrapRequired = totalUsers === 0;
    const [loginMethod, branding] = await Promise.all([
      getLoginMethodPolicy(),
      getServerAppBranding(),
    ]);
    const localOnlyMode = loginMethod === 'LOCAL_ONLY';
    const brandingPayload = {
      centerName: branding.centerName,
      appLogoUrl: branding.hasCustomLogo
        ? branding.icon192Path
        : branding.logoUrl || '/app-logo.png',
    };

    const session = getLocalSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({
        authenticated: false,
        user: null,
        bootstrapRequired,
        loginMethod,
        localOnlyMode,
        branding: brandingPayload,
      });
    }

    if (loginMethod === 'GOOGLE_ONLY' && !bootstrapRequired) {
      const res = NextResponse.json({
        authenticated: false,
        user: null,
        bootstrapRequired,
        loginMethod,
        localOnlyMode,
        branding: brandingPayload,
      });
      res.headers.set(
        'Set-Cookie',
        buildClearLocalSessionCookieHeader(shouldUseSecureCookie(req))
      );
      return res;
    }

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.sub))
      .limit(1);

    if (!dbUser || dbUser.isActive === false) {
      const res = NextResponse.json({
        authenticated: false,
        user: null,
        bootstrapRequired,
        loginMethod,
        localOnlyMode,
        branding: brandingPayload,
      });
      res.headers.set(
        'Set-Cookie',
        buildClearLocalSessionCookieHeader(shouldUseSecureCookie(req))
      );
      return res;
    }

    return NextResponse.json({
      authenticated: true,
      user: await toClientUser(dbUser),
      bootstrapRequired: false,
      loginMethod,
      localOnlyMode,
      branding: brandingPayload,
    });
  } catch (error) {
    console.error('GET /api/auth/local error:', error);
    return NextResponse.json(
      { error: 'تعذر التحقق من حالة الدخول المحلي' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim() : 'login';
    const secure = shouldUseSecureCookie(req);

    // Action: Logout
    if (action === 'logout') {
      const res = NextResponse.json({ ok: true });
      res.headers.set('Set-Cookie', buildClearLocalSessionCookieHeader(secure));
      return res;
    }

    // Action: First-time Bootstrap Super Admin (ONLY when users table is completely empty)
    if (action === 'bootstrap') {
      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      if (Number(countRow?.count ?? 0) > 0) {
        return NextResponse.json(
          { error: 'تم إعداد حساب مدير النظام بالفعل. يرجى تسجيل الدخول بحسابك.' },
          { status: 403 }
        );
      }

      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!fullName || fullName.length < 2) {
        return NextResponse.json({ error: 'يرجى إدخال اسم المدير بالكامل' }, { status: 400 });
      }
      if (!username || !/^[a-z0-9._-]{3,40}$/.test(username)) {
        return NextResponse.json(
          { error: 'اسم المستخدم يجب أن يكون بالإنجليزية (3 إلى 40 حرفاً بدون مسافات)' },
          { status: 400 }
        );
      }
      if (password.length < 8) {
        return NextResponse.json(
          { error: 'كلمة المرور يجب أن لا تقل عن 8 أحرف لحماية النظام' },
          { status: 400 }
        );
      }

      const passwordHash = await hashLocalPassword(password);
      const [created] = await db
        .insert(users)
        .values({
          fullName: fullName.slice(0, 120),
          username,
          email: email || `${username}@clinic.local`,
          passwordHash,
          role: 'SUPER_ADMIN',
          permissions: getDefaultPermissionsForRole('SUPER_ADMIN'),
          isActive: true,
        })
        .returning();

      await logAudit({
        userId: created.id,
        action: 'LOCAL_BOOTSTRAP_ADMIN',
        entity: 'users',
        entityId: created.id,
        newData: { username: created.username, role: created.role, ip: getClientIp(req) },
      });

      const token = signLocalSessionToken(created.id);
      const res = NextResponse.json({ user: await toClientUser(created) }, { status: 201 });
      res.headers.set('Set-Cookie', buildLocalSessionCookieHeader(token, secure));
      return res;
    }

    // Action: New User Self-Registration (strictly workspace-only EMPLOYEE until admin grants permissions)
    if (action === 'register') {
      const loginMethod = await getLoginMethodPolicy();
      if (loginMethod === 'GOOGLE_ONLY') {
        return NextResponse.json(
          {
            error:
              'التسجيل بالحساب المحلي معطّل حالياً من إعدادات النظام. يرجى تسجيل الدخول عبر Google.',
            loginMethodBlocked: true,
            loginMethod,
          },
          { status: 403 }
        );
      }

      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      if (Number(countRow?.count ?? 0) === 0) {
        return NextResponse.json(
          { error: 'يرجى إعداد حساب مدير النظام أولاً قبل تسجيل الموظفين الجدد' },
          { status: 400 }
        );
      }

      const clientIp = getClientIp(req);
      if (isRegisterRateLimited(clientIp)) {
        return NextResponse.json(
          { error: 'تم تجاوز عدد محاولات إنشاء الحسابات المسموح بها. يرجى المحاولة بعد ساعة.' },
          { status: 429 }
        );
      }

      const validation = validateNewUserRegistrationPayload({
        fullName: body.fullName,
        email: body.email,
        username: body.username,
        password: body.password,
      });

      if (!validation.ok) {
        return NextResponse.json(
          { error: validation.error, field: validation.field },
          { status: 400 }
        );
      }

      const { fullName, email, username, password } = validation.data;

      const [existingUsername] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(coalesce(${users.username}, '')) = ${username}`)
        .limit(1);

      if (existingUsername) {
        return NextResponse.json(
          { error: 'اسم المستخدم مسجل بالفعل، يرجى اختيار اسم مستخدم آخر', field: 'username' },
          { status: 409 }
        );
      }

      const [existingEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(coalesce(${users.email}, '')) = ${email}`)
        .limit(1);

      if (existingEmail) {
        return NextResponse.json(
          { error: 'هذا البريد الإلكتروني مسجل بالفعل في النظام', field: 'email' },
          { status: 409 }
        );
      }

      recordRegistrationAttempt(clientIp);
      const passwordHash = await hashLocalPassword(password);
      const workspaceOnlyPerms = getWorkspaceOnlyPermissions();

      const [created] = await db
        .insert(users)
        .values({
          fullName,
          email,
          username,
          passwordHash,
          role: 'EMPLOYEE',
          permissions: workspaceOnlyPerms,
          isActive: true,
        })
        .returning();

      await logAudit({
        userId: created.id,
        action: 'SELF_REGISTER_NEW_USER',
        entity: 'users',
        entityId: created.id,
        newData: {
          fullName: created.fullName,
          username: created.username,
          email: created.email,
          role: created.role,
          ip: clientIp,
        },
      });

      revalidatePath('/dashboard/settings/users-roles');
      revalidatePath('/dashboard/hr/employees');

      const token = signLocalSessionToken(created.id);
      const res = NextResponse.json({ user: await toClientUser(created) }, { status: 201 });
      res.headers.set('Set-Cookie', buildLocalSessionCookieHeader(token, secure));
      return res;
    }

    // Action: Local Login (username or email + password)
    if (action === 'login') {
      const loginMethod = await getLoginMethodPolicy();
      if (loginMethod === 'GOOGLE_ONLY') {
        return NextResponse.json(
          {
            error:
              'تسجيل الدخول بالحساب المحلي معطّل حالياً من إعدادات النظام. يرجى تسجيل الدخول عبر Google.',
            loginMethodBlocked: true,
            loginMethod,
          },
          { status: 403 }
        );
      }

      const identifier =
        typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!identifier || !password) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم المستخدم (أو البريد الإلكتروني) وكلمة المرور' },
          { status: 400 }
        );
      }

      const rateKey = `${getClientIp(req)}:${identifier}`;
      if (isRateLimited(rateKey)) {
        return NextResponse.json(
          { error: 'تم تجاوز عدد المحاولات المسموح بها. يرجى الانتظار 15 دقيقة ثم المحاولة مجدداً.' },
          { status: 429 }
        );
      }

      const [matchedUser] = await db
        .select()
        .from(users)
        .where(
          sql`lower(coalesce(${users.username}, '')) = ${identifier} OR lower(coalesce(${users.email}, '')) = ${identifier}`
        )
        .limit(1);

      if (!matchedUser) {
        recordFailedAttempt(rateKey);
        return NextResponse.json(
          { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
          { status: 401 }
        );
      }

      if (!matchedUser.isActive) {
        return NextResponse.json(
          { error: 'تم تعطيل هذا الحساب من قِبل إدارة النظام' },
          { status: 403 }
        );
      }

      if (!matchedUser.passwordHash) {
        return NextResponse.json(
          {
            error:
              'لم يتم تعيين كلمة مرور محلية لهذا الحساب بعد. يرجى التواصل مع مدير النظام لتعيين كلمة مرور من شاشة المستخدمين والصلاحيات.',
          },
          { status: 401 }
        );
      }

      const valid = await verifyLocalPassword(password, matchedUser.passwordHash);
      if (!valid) {
        recordFailedAttempt(rateKey);
        return NextResponse.json(
          { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
          { status: 401 }
        );
      }

      clearFailedAttempts(rateKey);

      await logAudit({
        userId: matchedUser.id,
        action: 'LOCAL_LOGIN',
        entity: 'users',
        entityId: matchedUser.id,
        newData: { identifier, ip: getClientIp(req) },
      });

      const token = signLocalSessionToken(matchedUser.id);
      const res = NextResponse.json({ user: await toClientUser(matchedUser) });
      res.headers.set('Set-Cookie', buildLocalSessionCookieHeader(token, secure));
      return res;
    }

    return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/auth/local error:', error);
    return NextResponse.json(
      { error: 'حدث خطأ أثناء تنفيذ تسجيل الدخول المحلي' },
      { status: 500 }
    );
  }
}
