import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import {
  canManageSystemLiveCards,
  createDefaultSystemLiveCardsConfig,
  extractLiveCardsConfigFromTemplates,
  getAllDefaultSectionCards,
  resolveAllowedCardIdsForUser,
  resolveEffectiveRoleDefaultCards,
  sanitizeSystemLiveCardsConfig,
  type SystemLiveCardsConfig,
  VALID_LIVE_CARD_ROLE_IDS,
  VALID_LIVE_CARD_SECTION_IDS,
} from '@/lib/live-cards-config';
import {
  sanitizeWorkspaceCardIds,
  VALID_WORKSPACE_CARD_IDS,
} from '@/lib/workspace-cards';

function extractObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? { ...(raw as Record<string, unknown>) }
    : {};
}

async function loadCenterSettingsRow() {
  const [row] = await db
    .select()
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);
  return row;
}

async function saveLiveCardsConfig(
  existingRow: typeof centerSettings.$inferSelect | undefined,
  nextConfig: SystemLiveCardsConfig
) {
  const prevTemplates = extractObject(existingRow?.printTemplates);
  const nextTemplates = {
    ...prevTemplates,
    liveCardsConfig: nextConfig,
  };

  if (existingRow) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextTemplates,
        updatedAt: new Date(),
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: 'المركز الطبي المتكامل',
      printTemplates: nextTemplates,
    });
  }
}

async function loadUsersSummary(config: SystemLiveCardsConfig) {
  const allUsers = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      role: users.role,
      jobTitle: users.jobTitle,
      department: users.department,
      isActive: users.isActive,
      permissions: users.permissions,
      dashboardWidgets: users.dashboardWidgets,
    })
    .from(users)
    .orderBy(asc(users.fullName));

  return allUsers.map((u) => {
    const { allowedCardIds } = resolveAllowedCardIdsForUser(
      u.role,
      u.permissions,
      config.disabledCardIds
    );
    const allowedSet = new Set(allowedCardIds);
    const widgets = extractObject(u.dashboardWidgets);
    const hasCustomWorkspaceCards = Array.isArray(widgets.workspaceCards);
    const rawSelected = hasCustomWorkspaceCards
      ? sanitizeWorkspaceCardIds(widgets.workspaceCards, false)
      : resolveEffectiveRoleDefaultCards(config, u.role);
    const effectiveCardIds = rawSelected.filter((id) => allowedSet.has(id));

    return {
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      jobTitle: u.jobTitle,
      departmentName: u.department || null,
      isActive: u.isActive,
      hasCustomWorkspaceCards,
      selectedCardIds: effectiveCardIds,
      allowedCardIds,
    };
  });
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const existingRow = await loadCenterSettingsRow();
    const config = extractLiveCardsConfigFromTemplates(
      existingRow?.printTemplates
    );
    const canManageSystem = canManageSystemLiveCards(auth.dbUser);
    const defaultSectionCards = getAllDefaultSectionCards();

    const usersList = canManageSystem ? await loadUsersSummary(config) : [];

    return NextResponse.json({
      config,
      canManageSystem,
      defaultSectionCards,
      users: usersList,
    });
  } catch (error) {
    console.error('GET /api/settings/live-cards error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات البطاقات الحية للنظام' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!canManageSystemLiveCards(auth.dbUser)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إدارة البطاقات الحية على مستوى النظام' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action.trim() : '';

    const existingRow = await loadCenterSettingsRow();
    const currentConfig = extractLiveCardsConfigFromTemplates(
      existingRow?.printTemplates
    );

    if (action === 'update_section') {
      const sectionId =
        typeof body?.sectionId === 'string' ? body.sectionId.trim() : '';
      if (!VALID_LIVE_CARD_SECTION_IDS.has(sectionId)) {
        return NextResponse.json(
          { error: 'القسم المحدد غير صالح' },
          { status: 400 }
        );
      }

      const nextConfig: SystemLiveCardsConfig = {
        ...currentConfig,
        sectionCards: { ...currentConfig.sectionCards },
        sectionEnabled: { ...currentConfig.sectionEnabled },
      };

      if (body?.reset === true) {
        delete nextConfig.sectionCards[sectionId];
        nextConfig.sectionEnabled[sectionId] = true;
      } else {
        if (Array.isArray(body?.cardIds)) {
          nextConfig.sectionCards[sectionId] = sanitizeWorkspaceCardIds(
            body.cardIds,
            false
          );
        }
        if (typeof body?.enabled === 'boolean') {
          nextConfig.sectionEnabled[sectionId] = body.enabled;
        }
      }

      const sanitized = sanitizeSystemLiveCardsConfig(nextConfig);
      await saveLiveCardsConfig(existingRow, sanitized);
      await logAudit({
        userId: auth.dbUser.id,
        action: 'UPDATE_SECTION_LIVE_CARDS',
        entity: 'center_settings',
        entityId: `live_cards_section:${sectionId}`,
        oldData: {
          cards: currentConfig.sectionCards[sectionId] ?? null,
          enabled: currentConfig.sectionEnabled[sectionId] ?? true,
        },
        newData: {
          cards: sanitized.sectionCards[sectionId] ?? null,
          enabled: sanitized.sectionEnabled[sectionId] ?? true,
        },
      });

      return NextResponse.json({ success: true, config: sanitized });
    }

    if (action === 'update_role') {
      const roleId =
        typeof body?.roleId === 'string' ? body.roleId.trim() : '';
      if (!VALID_LIVE_CARD_ROLE_IDS.has(roleId)) {
        return NextResponse.json(
          { error: 'الدور الوظيفي المحدد غير صالح' },
          { status: 400 }
        );
      }

      const nextConfig: SystemLiveCardsConfig = {
        ...currentConfig,
        roleDefaultCards: { ...currentConfig.roleDefaultCards },
      };

      if (body?.reset === true) {
        delete nextConfig.roleDefaultCards[roleId];
      } else if (Array.isArray(body?.cardIds)) {
        nextConfig.roleDefaultCards[roleId] = sanitizeWorkspaceCardIds(
          body.cardIds,
          false
        );
      } else {
        return NextResponse.json(
          { error: 'يرجى إرسال قائمة بطاقات صالحة للدور الوظيفي' },
          { status: 400 }
        );
      }

      const sanitized = sanitizeSystemLiveCardsConfig(nextConfig);
      await saveLiveCardsConfig(existingRow, sanitized);

      let appliedUsersCount = 0;
      if (body?.applyToExistingUsers === true) {
        const roleUsers = await db
          .select({
            id: users.id,
            dashboardWidgets: users.dashboardWidgets,
          })
          .from(users)
          .where(eq(users.role, roleId));

        for (const u of roleUsers) {
          const prevWidgets = extractObject(u.dashboardWidgets);
          if ('workspaceCards' in prevWidgets) {
            delete prevWidgets.workspaceCards;
            await db
              .update(users)
              .set({
                dashboardWidgets: prevWidgets,
                updatedAt: new Date(),
              })
              .where(eq(users.id, u.id));
            appliedUsersCount++;
          }
        }
      }

      await logAudit({
        userId: auth.dbUser.id,
        action: 'UPDATE_ROLE_LIVE_CARDS',
        entity: 'center_settings',
        entityId: `live_cards_role:${roleId}`,
        oldData: currentConfig.roleDefaultCards[roleId] ?? null,
        newData: {
          cardIds: sanitized.roleDefaultCards[roleId] ?? null,
          applyToExistingUsers: Boolean(body?.applyToExistingUsers),
          appliedUsersCount,
        },
      });

      const usersList = await loadUsersSummary(sanitized);
      return NextResponse.json({
        success: true,
        config: sanitized,
        appliedUsersCount,
        users: usersList,
      });
    }

    if (action === 'update_user') {
      const targetUserId =
        typeof body?.userId === 'string' ? body.userId.trim() : '';
      if (!targetUserId) {
        return NextResponse.json(
          { error: 'يرجى تحديد الموظف المطلوب' },
          { status: 400 }
        );
      }

      const [targetUser] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          role: users.role,
          permissions: users.permissions,
          dashboardWidgets: users.dashboardWidgets,
        })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);

      if (!targetUser) {
        return NextResponse.json(
          { error: 'الموظف المطلوب غير موجود' },
          { status: 404 }
        );
      }

      const prevWidgets = extractObject(targetUser.dashboardWidgets);
      const oldSelection = prevWidgets.workspaceCards ?? null;

      if (body?.resetToRoleDefault === true) {
        delete prevWidgets.workspaceCards;
      } else if (Array.isArray(body?.cardIds)) {
        const { allowedCardIds } = resolveAllowedCardIdsForUser(
          targetUser.role,
          targetUser.permissions,
          currentConfig.disabledCardIds
        );
        const allowedSet = new Set(allowedCardIds);
        const sanitizedCards = sanitizeWorkspaceCardIds(
          body.cardIds,
          false
        ).filter((id) => allowedSet.has(id));
        prevWidgets.workspaceCards = sanitizedCards;
      } else {
        return NextResponse.json(
          { error: 'يرجى إرسال قائمة بطاقات صالحة للموظف' },
          { status: 400 }
        );
      }

      await db
        .update(users)
        .set({
          dashboardWidgets: prevWidgets,
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetUser.id));

      await logAudit({
        userId: auth.dbUser.id,
        action: 'UPDATE_USER_LIVE_CARDS',
        entity: 'users',
        entityId: targetUser.id,
        oldData: oldSelection,
        newData: prevWidgets.workspaceCards ?? { resetToRoleDefault: true },
      });

      const usersList = await loadUsersSummary(currentConfig);
      return NextResponse.json({
        success: true,
        config: currentConfig,
        users: usersList,
      });
    }

    if (action === 'update_global') {
      const nextConfig: SystemLiveCardsConfig = {
        ...currentConfig,
      };

      if (Array.isArray(body?.disabledCardIds)) {
        const seen = new Set<string>();
        const clean: string[] = [];
        for (const item of body.disabledCardIds) {
          if (typeof item !== 'string') continue;
          const id = item.trim();
          if (!VALID_WORKSPACE_CARD_IDS.has(id) || seen.has(id)) continue;
          seen.add(id);
          clean.push(id);
        }
        nextConfig.disabledCardIds = clean;
      }

      if (typeof body?.allowUserSelfCustomization === 'boolean') {
        nextConfig.allowUserSelfCustomization = body.allowUserSelfCustomization;
      }

      const sanitized = sanitizeSystemLiveCardsConfig(nextConfig);
      await saveLiveCardsConfig(existingRow, sanitized);

      await logAudit({
        userId: auth.dbUser.id,
        action: 'UPDATE_GLOBAL_LIVE_CARDS',
        entity: 'center_settings',
        entityId: 'live_cards_global',
        oldData: {
          disabledCardIds: currentConfig.disabledCardIds,
          allowUserSelfCustomization: currentConfig.allowUserSelfCustomization,
        },
        newData: {
          disabledCardIds: sanitized.disabledCardIds,
          allowUserSelfCustomization: sanitized.allowUserSelfCustomization,
        },
      });

      const usersList = await loadUsersSummary(sanitized);
      return NextResponse.json({
        success: true,
        config: sanitized,
        users: usersList,
      });
    }

    if (action === 'reset_all') {
      const fresh = createDefaultSystemLiveCardsConfig();
      await saveLiveCardsConfig(existingRow, fresh);

      await logAudit({
        userId: auth.dbUser.id,
        action: 'RESET_ALL_LIVE_CARDS',
        entity: 'center_settings',
        entityId: 'live_cards_all',
        oldData: currentConfig,
        newData: fresh,
      });

      const usersList = await loadUsersSummary(fresh);
      return NextResponse.json({
        success: true,
        config: fresh,
        users: usersList,
      });
    }

    return NextResponse.json(
      { error: 'نوع الإجراء المطلوب غير مدعوم' },
      { status: 400 }
    );
  } catch (error) {
    console.error('PUT /api/settings/live-cards error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات البطاقات الحية للنظام' },
      { status: 500 }
    );
  }
}
