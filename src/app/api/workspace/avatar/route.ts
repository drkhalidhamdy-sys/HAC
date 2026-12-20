import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  MAX_AVATAR_DATA_URL_LENGTH,
  SAFE_IMAGE_DATA_URL_RE,
  extractSafeAvatarUrl,
  extractUserWidgetsObject,
} from '@/lib/user-avatar';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  return NextResponse.json({
    avatarUrl: extractSafeAvatarUrl(auth.dbUser.dashboardWidgets),
  });
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const rawAvatar = body?.avatarUrl;

    let nextAvatar: string | null = null;
    if (rawAvatar !== null && rawAvatar !== undefined && rawAvatar !== '') {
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
      auth.dbUser.dashboardWidgets
    );
    const nextWidgets: Record<string, unknown> = { ...existingWidgets };
    if (nextAvatar) {
      nextWidgets.avatarUrl = nextAvatar;
    } else {
      delete nextWidgets.avatarUrl;
    }

    await db
      .update(users)
      .set({
        dashboardWidgets: nextWidgets,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    return NextResponse.json({
      success: true,
      avatarUrl: nextAvatar,
    });
  } catch (error) {
    console.error('PUT /api/workspace/avatar error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ الصورة الشخصية، يرجى المحاولة مجدداً' },
      { status: 500 }
    );
  }
}
