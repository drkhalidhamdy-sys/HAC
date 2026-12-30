import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  buildLocalSessionCookieHeader,
  getLocalSessionFromRequest,
  hashLocalPassword,
  shouldUseSecureCookie,
  signLocalSessionToken,
  verifyLocalPassword,
} from '@/lib/local-auth';
import {
  MAX_AVATAR_DATA_URL_LENGTH,
  SAFE_IMAGE_DATA_URL_RE,
  extractSafeAvatarUrl,
  extractUserWidgetsObject,
} from '@/lib/user-avatar';
import { logAudit } from '@/lib/security';

export const dynamic = 'force-dynamic';

const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

function isTrustedSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return true;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function serializeOwnProfile(dbUser: typeof users.$inferSelect) {
  const hasLocalPassword = Boolean(
    dbUser.passwordHash && dbUser.passwordHash.startsWith('$2')
  );
  return {
    id: dbUser.id,
    fullName: dbUser.fullName,
    username: dbUser.username || '',
    email: dbUser.email || '',
    phone: dbUser.phone || '',
    role: dbUser.role,
    department: dbUser.department || '',
    jobTitle: dbUser.jobTitle || '',
    avatarUrl: extractSafeAvatarUrl(dbUser.dashboardWidgets),
    hasLocalPassword,
    canEditUsername: dbUser.role === 'SUPER_ADMIN',
  };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  return NextResponse.json({
    profile: serializeOwnProfile(auth.dbUser),
  });
}

export async function PUT(req: Request) {
  if (!isTrustedSameOrigin(req)) {
    return NextResponse.json(
      { error: 'مصدر الطلب غير مصرح به' },
      { status: 403 }
    );
  }

  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;
  const dbUser = auth.dbUser;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'بيانات الطلب غير صالحة' },
        { status: 400 }
      );
    }

    const action =
      typeof body.action === 'string' ? body.action.trim() : 'profile';

    // Action 1: Update display name, avatar, and (SUPER_ADMIN only) username
    if (action === 'profile') {
      const hasFullName = body.fullName !== undefined;
      const hasAvatar = body.avatarUrl !== undefined;
      const hasUsername = body.username !== undefined;

      const updateValues: Partial<typeof users.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (hasFullName) {
        if (typeof body.fullName !== 'string') {
          return NextResponse.json(
            { error: 'اسم الظهور غير صالح' },
            { status: 400 }
          );
        }
        const cleanedName = body.fullName.trim().replace(/\s+/g, ' ');
        if (cleanedName.length < 2 || cleanedName.length > 120) {
          return NextResponse.json(
            { error: 'اسم الظهور يجب أن يكون بين حرفين و120 حرفاً' },
            { status: 400 }
          );
        }
        updateValues.fullName = cleanedName;
      }

      if (hasUsername) {
        const requestedUsername =
          typeof body.username === 'string'
            ? body.username.trim().toLowerCase()
            : '';
        const currentUsername = (dbUser.username || '').trim().toLowerCase();

        // Only SUPER_ADMIN is allowed to modify username
        if (requestedUsername !== currentUsername) {
          if (dbUser.role !== 'SUPER_ADMIN') {
            return NextResponse.json(
              {
                error:
                  'تغيير اسم المستخدم غير مسموح إلا من قِبل مدير النظام فقط',
              },
              { status: 403 }
            );
          }

          if (requestedUsername && !USERNAME_RE.test(requestedUsername)) {
            return NextResponse.json(
              {
                error:
                  'اسم المستخدم يجب أن يكون بالإنجليزية (3 إلى 40 حرفاً بدون مسافات)',
              },
              { status: 400 }
            );
          }

          if (requestedUsername) {
            const [conflict] = await db
              .select({ id: users.id })
              .from(users)
              .where(
                sql`lower(coalesce(${users.username}, '')) = ${requestedUsername}`
              )
              .limit(1);

            if (conflict && conflict.id !== dbUser.id) {
              return NextResponse.json(
                { error: 'اسم المستخدم مستخدم بالفعل لحساب آخر' },
                { status: 409 }
              );
            }
          }

          updateValues.username = requestedUsername || null;
        }
      }

      if (hasAvatar) {
        const rawAvatar = body.avatarUrl;
        let nextAvatar: string | null = null;
        if (rawAvatar !== null && rawAvatar !== '') {
          if (typeof rawAvatar !== 'string') {
            return NextResponse.json(
              { error: 'صيغة الصورة الشخصية غير صالحة' },
              { status: 400 }
            );
          }
          const trimmed = rawAvatar.trim();
          if (!SAFE_IMAGE_DATA_URL_RE.test(trimmed)) {
            return NextResponse.json(
              { error: 'يرجى اختيار صورة بصيغة PNG أو JPG أو WEBP صالحة' },
              { status: 400 }
            );
          }
          if (trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) {
            return NextResponse.json(
              { error: 'حجم الصورة كبير جداً، يرجى اختيار صورة أصغر' },
              { status: 400 }
            );
          }
          nextAvatar = trimmed;
        }

        const existingWidgets = extractUserWidgetsObject(
          dbUser.dashboardWidgets
        );
        const nextWidgets: Record<string, unknown> = { ...existingWidgets };
        if (nextAvatar) {
          nextWidgets.avatarUrl = nextAvatar;
        } else {
          delete nextWidgets.avatarUrl;
        }
        updateValues.dashboardWidgets = nextWidgets;
      }

      const [updated] = await db
        .update(users)
        .set(updateValues)
        .where(eq(users.id, dbUser.id))
        .returning();

      await logAudit({
        userId: dbUser.id,
        action: 'UPDATE_OWN_PROFILE',
        entity: 'users',
        entityId: dbUser.id,
        oldData: {
          fullName: dbUser.fullName,
          username: dbUser.username,
        },
        newData: {
          fullName: updated.fullName,
          username: updated.username,
          avatarUpdated: hasAvatar,
        },
      });

      revalidatePath('/dashboard/workspace');
      revalidatePath('/dashboard/workspace/profile');

      return NextResponse.json({
        success: true,
        profile: serializeOwnProfile(updated),
        message: 'تم حفظ بيانات الملف الشخصي بنجاح',
      });
    }

    // Action 2: Change own local password
    if (action === 'password') {
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword =
        typeof body.newPassword === 'string' ? body.newPassword : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        return NextResponse.json(
          { error: 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف' },
          { status: 400 }
        );
      }

      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: 'كلمتا المرور غير متطابقتين' },
          { status: 400 }
        );
      }

      const hasExistingPassword = Boolean(
        dbUser.passwordHash && dbUser.passwordHash.startsWith('$2')
      );

      if (hasExistingPassword) {
        if (!currentPassword) {
          return NextResponse.json(
            { error: 'يرجى إدخال كلمة المرور الحالية أولاً للتحقق' },
            { status: 400 }
          );
        }
        const validCurrent = await verifyLocalPassword(
          currentPassword,
          dbUser.passwordHash
        );
        if (!validCurrent) {
          return NextResponse.json(
            { error: 'كلمة المرور الحالية غير صحيحة' },
            { status: 401 }
          );
        }
      }

      const newHash = await hashLocalPassword(newPassword);
      const [updated] = await db
        .update(users)
        .set({
          passwordHash: newHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, dbUser.id))
        .returning();

      await logAudit({
        userId: dbUser.id,
        action: 'CHANGE_OWN_PASSWORD',
        entity: 'users',
        entityId: dbUser.id,
        newData: {
          hadPreviousPassword: hasExistingPassword,
        },
      });

      const res = NextResponse.json({
        success: true,
        profile: serializeOwnProfile(updated),
        message: 'تم تحديث كلمة المرور بنجاح',
      });

      // Refresh local session cookie if user is on a local session
      if (getLocalSessionFromRequest(req)) {
        const freshToken = signLocalSessionToken(dbUser.id);
        res.headers.set(
          'Set-Cookie',
          buildLocalSessionCookieHeader(freshToken, shouldUseSecureCookie(req))
        );
      }

      return res;
    }

    return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 });
  } catch (error) {
    console.error('PUT /api/workspace/profile error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث بيانات الملف الشخصي، يرجى المحاولة مجدداً' },
      { status: 500 }
    );
  }
}
