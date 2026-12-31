import {
  canAccessModule,
  canAccessRoute,
  hasPermission,
  resolveEffectivePermissions,
  ROLE_DEFINITIONS,
} from '@/lib/permissions';
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  sanitizeWorkspaceCardIds,
  VALID_WORKSPACE_CARD_IDS,
  WORKSPACE_CARD_CATALOG,
  WORKSPACE_SECTIONS_META,
} from '@/lib/workspace-cards';

export interface SystemLiveCardsConfig {
  /** Ordered list of live card IDs displayed at the top of each main section page */
  sectionCards: Record<string, string[]>;
  /** Whether the live cards strip is enabled on a given section page (default: true) */
  sectionEnabled: Record<string, boolean>;
  /** Default live cards shown in "مساحتي" for users of each role who have no custom override */
  roleDefaultCards: Record<string, string[]>;
  /** Cards globally disabled across all sections, roles, and personal workspaces */
  disabledCardIds: string[];
  /** Whether non-admin users may customize their own "مساحتي" live cards */
  allowUserSelfCustomization: boolean;
}

export const SYSTEM_LIVE_CARD_SECTIONS = WORKSPACE_SECTIONS_META.filter(
  (sec) => sec.id !== 'workspace'
);

export const VALID_LIVE_CARD_SECTION_IDS = new Set<string>(
  SYSTEM_LIVE_CARD_SECTIONS.map((sec) => sec.id)
);

export const VALID_LIVE_CARD_ROLE_IDS = new Set<string>(
  ROLE_DEFINITIONS.map((role) => role.id)
);

export function getDefaultSectionCardIds(sectionId: string): string[] {
  return WORKSPACE_CARD_CATALOG.filter((c) => c.sectionId === sectionId).map(
    (c) => c.id
  );
}

export function getAllDefaultSectionCards(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const sec of SYSTEM_LIVE_CARD_SECTIONS) {
    result[sec.id] = getDefaultSectionCardIds(sec.id);
  }
  return result;
}

export function createDefaultSystemLiveCardsConfig(): SystemLiveCardsConfig {
  return {
    sectionCards: {},
    sectionEnabled: {},
    roleDefaultCards: {},
    disabledCardIds: [],
    allowUserSelfCustomization: true,
  };
}

export function sanitizeSystemLiveCardsConfig(
  raw: unknown
): SystemLiveCardsConfig {
  const base = createDefaultSystemLiveCardsConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const obj = raw as Record<string, unknown>;

  if (
    obj.sectionCards &&
    typeof obj.sectionCards === 'object' &&
    !Array.isArray(obj.sectionCards)
  ) {
    for (const [secId, rawIds] of Object.entries(
      obj.sectionCards as Record<string, unknown>
    )) {
      if (!VALID_LIVE_CARD_SECTION_IDS.has(secId)) continue;
      if (!Array.isArray(rawIds)) continue;
      base.sectionCards[secId] = sanitizeWorkspaceCardIds(rawIds, false);
    }
  }

  if (
    obj.sectionEnabled &&
    typeof obj.sectionEnabled === 'object' &&
    !Array.isArray(obj.sectionEnabled)
  ) {
    for (const [secId, val] of Object.entries(
      obj.sectionEnabled as Record<string, unknown>
    )) {
      if (!VALID_LIVE_CARD_SECTION_IDS.has(secId)) continue;
      if (typeof val === 'boolean') {
        base.sectionEnabled[secId] = val;
      }
    }
  }

  if (
    obj.roleDefaultCards &&
    typeof obj.roleDefaultCards === 'object' &&
    !Array.isArray(obj.roleDefaultCards)
  ) {
    for (const [roleId, rawIds] of Object.entries(
      obj.roleDefaultCards as Record<string, unknown>
    )) {
      if (!VALID_LIVE_CARD_ROLE_IDS.has(roleId)) continue;
      if (!Array.isArray(rawIds)) continue;
      base.roleDefaultCards[roleId] = sanitizeWorkspaceCardIds(rawIds, false);
    }
  }

  if (Array.isArray(obj.disabledCardIds)) {
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const item of obj.disabledCardIds) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!VALID_WORKSPACE_CARD_IDS.has(id) || seen.has(id)) continue;
      seen.add(id);
      clean.push(id);
    }
    base.disabledCardIds = clean;
  }

  if (typeof obj.allowUserSelfCustomization === 'boolean') {
    base.allowUserSelfCustomization = obj.allowUserSelfCustomization;
  }

  return base;
}

export function extractLiveCardsConfigFromTemplates(
  printTemplates: unknown
): SystemLiveCardsConfig {
  if (
    !printTemplates ||
    typeof printTemplates !== 'object' ||
    Array.isArray(printTemplates)
  ) {
    return createDefaultSystemLiveCardsConfig();
  }
  const tpl = printTemplates as Record<string, unknown>;
  return sanitizeSystemLiveCardsConfig(tpl.liveCardsConfig);
}

export function canManageSystemLiveCards(user: {
  role: string;
  permissions?: unknown;
} | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'MANAGER') return true;
  const eff = resolveEffectivePermissions(user.role, user.permissions);
  if (eff.critical.manageUsers) return true;
  return hasPermission(
    user.role,
    user.permissions,
    'settings',
    'live-cards',
    'edit'
  );
}

export function resolveAllowedCardIdsForUser(
  role: string,
  permissions: unknown,
  disabledCardIds: string[] = []
): {
  allowedSectionIds: string[];
  allowedCardIds: string[];
} {
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const eff = resolveEffectivePermissions(role, permissions);
  const canViewFinancialTotals =
    isSuperAdmin || Boolean(eff.critical.viewFinancialTotals);
  const disabledSet = new Set(disabledCardIds);

  const allowedSections = new Set<string>();
  const allowedCardIds: string[] = [];

  for (const card of WORKSPACE_CARD_CATALOG) {
    if (disabledSet.has(card.id)) continue;
    if (card.requiresFinancialTotals && !canViewFinancialTotals) continue;

    if (card.sectionId === 'workspace') {
      if (!isSuperAdmin && !canAccessModule(role, permissions, 'workspace')) {
        continue;
      }
    } else {
      if (
        !isSuperAdmin &&
        (!canAccessModule(role, permissions, card.sectionId) ||
          !canAccessRoute(role, permissions, card.href))
      ) {
        continue;
      }
    }

    allowedSections.add(card.sectionId);
    allowedCardIds.push(card.id);
  }

  return {
    allowedSectionIds: WORKSPACE_SECTIONS_META.filter((sec) =>
      allowedSections.has(sec.id)
    ).map((sec) => sec.id),
    allowedCardIds,
  };
}

export function resolveEffectiveSectionCardIds(
  config: SystemLiveCardsConfig,
  sectionId: string,
  allowedCardSet?: Set<string>
): string[] {
  if (!VALID_LIVE_CARD_SECTION_IDS.has(sectionId)) return [];
  if (config.sectionEnabled[sectionId] === false) return [];

  const disabledSet = new Set(config.disabledCardIds);
  const rawIds = Array.isArray(config.sectionCards[sectionId])
    ? config.sectionCards[sectionId]
    : getDefaultSectionCardIds(sectionId);

  return rawIds.filter((id) => {
    if (disabledSet.has(id)) return false;
    if (allowedCardSet && !allowedCardSet.has(id)) return false;
    return VALID_WORKSPACE_CARD_IDS.has(id);
  });
}

export function resolveEffectiveRoleDefaultCards(
  config: SystemLiveCardsConfig,
  roleId: string
): string[] {
  if (Array.isArray(config.roleDefaultCards[roleId])) {
    return config.roleDefaultCards[roleId];
  }
  return [...DEFAULT_WORKSPACE_CARD_IDS];
}
