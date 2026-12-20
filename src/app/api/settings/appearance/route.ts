import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { DEFAULT_APPEARANCE, sanitizeAppearance } from '@/lib/appearance';

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const widgets =
      auth.dbUser.dashboardWidgets &&
      typeof auth.dbUser.dashboardWidgets === 'object' &&
      !Array.isArray(auth.dbUser.dashboardWidgets)
        ? (auth.dbUser.dashboardWidgets as Record<string, unknown>)
        : {};

    const appearance = widgets.appearance
      ? sanitizeAppearance(widgets.appearance)
      : { ...DEFAULT_APPEARANCE };

    return NextResponse.json({ appearance });
  } catch (error) {
    console.error('GET /api/settings/appearance error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب إعدادات المظهر' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const appearance = body?.reset
      ? { ...DEFAULT_APPEARANCE }
      : sanitizeAppearance(body?.appearance ?? body);

    const existingWidgets =
      auth.dbUser.dashboardWidgets &&
      typeof auth.dbUser.dashboardWidgets === 'object' &&
      !Array.isArray(auth.dbUser.dashboardWidgets)
        ? (auth.dbUser.dashboardWidgets as Record<string, unknown>)
        : {};

    const nextWidgets = {
      ...existingWidgets,
      appearance,
    };

    await db
      .update(users)
      .set({
        dashboardWidgets: nextWidgets,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    revalidatePath('/dashboard/settings/appearance');
    revalidatePath('/dashboard/settings');

    return NextResponse.json({ success: true, appearance });
  } catch (error) {
    console.error('PUT /api/settings/appearance error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات المظهر' },
      { status: 500 }
    );
  }
}
