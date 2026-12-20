import { NextResponse } from 'next/server';
import { eq, isNotNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule } from '@/lib/permissions';
import { SYSTEM_NAVIGATION, QuickActionItem } from '@/lib/navigation';

function sanitizeQuickActionsMap(raw: unknown): Record<string, QuickActionItem[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, QuickActionItem[]> = {};
  for (const [modId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const valid = list
      .filter((item): item is QuickActionItem => {
        if (!item || typeof item !== 'object') return false;
        const candidate = item as Record<string, unknown>;
        return (
          typeof candidate.label === 'string' &&
          candidate.label.trim().length > 0 &&
          typeof candidate.href === 'string' &&
          candidate.href.trim().startsWith('/')
        );
      })
      .map((item) => ({
        label: item.label.trim(),
        href: item.href.trim(),
      }));
    result[modId] = valid;
  }
  return result;
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    let map = sanitizeQuickActionsMap(auth.dbUser.quickActions);

    if (Object.keys(map).length === 0) {
      const [fallbackRow] = await db
        .select({ quickActions: users.quickActions })
        .from(users)
        .where(isNotNull(users.quickActions))
        .limit(1);
      if (fallbackRow?.quickActions) {
        map = sanitizeQuickActionsMap(fallbackRow.quickActions);
      }
    }

    return NextResponse.json({ quickActions: map });
  } catch (error) {
    console.error('GET /api/settings/quick-actions error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب إعدادات الإجراءات السريعة' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    if (!canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'settings')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تخصيص الإجراءات السريعة' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const validModuleIds = new Set(
      SYSTEM_NAVIGATION.filter((m) => m.id !== 'dashboard').map((m) => m.id)
    );

    const existingMap = sanitizeQuickActionsMap(auth.dbUser.quickActions);

    if (typeof body?.resetModuleId === 'string') {
      const targetMod = body.resetModuleId.trim();
      if (!validModuleIds.has(targetMod)) {
        return NextResponse.json({ error: 'القسم المحدد غير صالح' }, { status: 400 });
      }
      const nextMap = { ...existingMap };
      delete nextMap[targetMod];

      await db
        .update(users)
        .set({ quickActions: nextMap, updatedAt: new Date() })
        .where(eq(users.id, auth.dbUser.id));

      revalidatePath('/dashboard/settings/quick-actions');
      revalidatePath(`/dashboard/${targetMod}/quick-actions`);
      return NextResponse.json({ success: true, quickActions: nextMap });
    }

    if (typeof body?.moduleId !== 'string' || !Array.isArray(body?.actions)) {
      return NextResponse.json(
        { error: 'البيانات المرسلة غير مكتملة' },
        { status: 400 }
      );
    }

    const moduleId = body.moduleId.trim();
    if (!validModuleIds.has(moduleId)) {
      return NextResponse.json({ error: 'القسم المحدد غير صالح' }, { status: 400 });
    }

    const sanitizedActions: QuickActionItem[] = [];
    for (const rawItem of body.actions) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const label = typeof rawItem.label === 'string' ? rawItem.label.trim() : '';
      const href = typeof rawItem.href === 'string' ? rawItem.href.trim() : '';
      if (!label || !href) continue;
      if (!href.startsWith('/') || href.startsWith('//')) {
        return NextResponse.json(
          { error: 'يجب أن يكون المسار داخلياً ويبدأ بـ /' },
          { status: 400 }
        );
      }
      sanitizedActions.push({ label, href });
    }

    const nextMap: Record<string, QuickActionItem[]> = {
      ...existingMap,
      [moduleId]: sanitizedActions,
    };

    await db
      .update(users)
      .set({ quickActions: nextMap, updatedAt: new Date() })
      .where(eq(users.id, auth.dbUser.id));

    revalidatePath('/dashboard/settings/quick-actions');
    revalidatePath(`/dashboard/${moduleId}/quick-actions`);

    return NextResponse.json({ success: true, quickActions: nextMap });
  } catch (error) {
    console.error('PUT /api/settings/quick-actions error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ الإجراءات السريعة' },
      { status: 500 }
    );
  }
}
