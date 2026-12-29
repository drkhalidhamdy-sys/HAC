import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { sanitizeAppearance } from '@/lib/appearance';
import {
  getCenterDefaultAppearanceState,
  resetCenterDefaultAppearance,
  saveCenterDefaultAppearance,
} from '@/lib/default-appearance';
import { canManageUsers, hasPermission } from '@/lib/permissions';
import { logAudit } from '@/lib/security';

function canManageDefaultAppearance(role: string, permissions: unknown): boolean {
  if (role === 'SUPER_ADMIN') return true;
  return (
    hasPermission(role, permissions, 'settings', 'appearance', 'edit') ||
    canManageUsers(role, permissions, 'edit')
  );
}

function asWidgetsRecord(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const [centerDefaultState] = await Promise.all([
      getCenterDefaultAppearanceState(),
    ]);

    const widgets = asWidgetsRecord(auth.dbUser.dashboardWidgets);
    const hasPersonalOverride = Boolean(
      widgets.appearance &&
        typeof widgets.appearance === 'object' &&
        !Array.isArray(widgets.appearance)
    );

    const appearance = hasPersonalOverride
      ? sanitizeAppearance(widgets.appearance)
      : centerDefaultState.appearance;

    return NextResponse.json({
      appearance,
      hasPersonalOverride,
      defaultAppearance: centerDefaultState.appearance,
      isDefaultCustomized: centerDefaultState.isCustomized,
      defaultUpdatedAt: centerDefaultState.updatedAt,
      canManageDefault: canManageDefaultAppearance(
        auth.dbUser.role,
        auth.dbUser.permissions
      ),
    });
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

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    const scope = typeof body.scope === 'string' ? body.scope.trim() : 'personal';

    // Scope 1: Center-wide default appearance for new users (and optionally all existing users)
    if (scope === 'default') {
      if (!canManageDefaultAppearance(auth.dbUser.role, auth.dbUser.permissions)) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية تعديل المظهر الافتراضي للمستخدمين الجدد' },
          { status: 403 }
        );
      }

      const nextState =
        body.reset === true
          ? await resetCenterDefaultAppearance()
          : await saveCenterDefaultAppearance(body.appearance ?? body);

      let affectedUsersCount = 0;
      const applyToAllExisting = body.applyToExistingUsers === true;

      if (applyToAllExisting) {
        const allUsers = await db
          .select({
            id: users.id,
            dashboardWidgets: users.dashboardWidgets,
          })
          .from(users);

        const now = new Date();
        for (const u of allUsers) {
          const existingW = asWidgetsRecord(u.dashboardWidgets);
          if ('appearance' in existingW) {
            const nextW = { ...existingW };
            delete nextW.appearance;
            await db
              .update(users)
              .set({
                dashboardWidgets: nextW,
                updatedAt: now,
              })
              .where(eq(users.id, u.id));
            affectedUsersCount++;
          }
        }
      }

      await logAudit({
        userId: auth.dbUser.id,
        action:
          body.reset === true
            ? 'RESET_DEFAULT_APPEARANCE'
            : 'UPDATE_DEFAULT_APPEARANCE',
        entity: 'center_settings',
        entityId: 'default',
        newData: {
          defaultAppearance: nextState.appearance,
          applyToAllExisting,
          clearedPersonalOverridesCount: affectedUsersCount,
        },
      });

      revalidatePath('/dashboard/settings/appearance');
      revalidatePath('/dashboard/settings');
      revalidatePath('/manifest.webmanifest');
      revalidatePath('/', 'layout');

      return NextResponse.json({
        success: true,
        scope: 'default',
        defaultAppearance: nextState.appearance,
        isDefaultCustomized: nextState.isCustomized,
        defaultUpdatedAt: nextState.updatedAt,
        applyToAllExisting,
        clearedPersonalOverridesCount: affectedUsersCount,
      });
    }

    // Scope 2: Personal appearance preference for the current user
    const existingWidgets = asWidgetsRecord(auth.dbUser.dashboardWidgets);

    if (body.reset === true) {
      // Removing personal override makes the user inherit the center's default appearance
      const nextWidgets = { ...existingWidgets };
      delete nextWidgets.appearance;

      await db
        .update(users)
        .set({
          dashboardWidgets: nextWidgets,
          updatedAt: new Date(),
        })
        .where(eq(users.id, auth.dbUser.id));

      const centerDefault = await getCenterDefaultAppearanceState();

      revalidatePath('/dashboard/settings/appearance');
      revalidatePath('/dashboard/settings');
      revalidatePath('/manifest.webmanifest');
      revalidatePath('/', 'layout');

      return NextResponse.json({
        success: true,
        scope: 'personal',
        hasPersonalOverride: false,
        appearance: centerDefault.appearance,
        defaultAppearance: centerDefault.appearance,
      });
    }

    const appearance = sanitizeAppearance(body.appearance ?? body);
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
    revalidatePath('/manifest.webmanifest');
    revalidatePath('/', 'layout');

    return NextResponse.json({
      success: true,
      scope: 'personal',
      hasPersonalOverride: true,
      appearance,
    });
  } catch (error) {
    console.error('PUT /api/settings/appearance error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات المظهر' },
      { status: 500 }
    );
  }
}
