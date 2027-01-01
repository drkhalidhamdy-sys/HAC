import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { DEFAULT_CENTER_PROFILE } from '@/lib/center-settings';
import {
  CRITICAL_CAPABILITY_META,
  PERMISSION_MODULES,
  ROLE_DEFINITIONS,
  type CriticalCapabilities,
  type ModulePermission,
  type UserPermissions,
  getDefaultPermissionsForRole,
  getEffectiveSafePermission,
  resolveEffectivePermissions,
  sanitizePermissions,
} from '@/lib/permissions';

export const EDITABLE_ROLE_IDS = ROLE_DEFINITIONS.filter((r) => r.id !== 'SUPER_ADMIN').map(
  (r) => r.id
);

const EDITABLE_ROLE_SET = new Set<string>(EDITABLE_ROLE_IDS);

export function isEditableRoleId(role: string): boolean {
  return EDITABLE_ROLE_SET.has(role);
}

export interface RoleTemplateEntry {
  role: string;
  permissions: UserPermissions;
  isCustomized: boolean;
  updatedAt: string | null;
}

interface StoredRoleTemplateRecord {
  permissions: UserPermissions;
  updatedAt: string | null;
}

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

async function readSettingsBag(): Promise<{
  exists: boolean;
  bag: Record<string, unknown>;
}> {
  const [row] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  return {
    exists: Boolean(row),
    bag: asRecord(row?.printTemplates),
  };
}

async function writeSettingsBag(
  exists: boolean,
  nextBag: Record<string, unknown>
): Promise<void> {
  const now = new Date();
  if (exists) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextBag,
        updatedAt: now,
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: DEFAULT_CENTER_PROFILE.centerName,
      printTemplates: nextBag,
      updatedAt: now,
    });
  }
}

export function arePermissionsEqual(a: UserPermissions, b: UserPermissions): boolean {
  for (const mod of PERMISSION_MODULES) {
    const ma = a.modules[mod.id];
    const mb = b.modules[mod.id];
    if (
      Boolean(ma?.view) !== Boolean(mb?.view) ||
      Boolean(ma?.create) !== Boolean(mb?.create) ||
      Boolean(ma?.edit) !== Boolean(mb?.edit) ||
      Boolean(ma?.delete) !== Boolean(mb?.delete)
    ) {
      return false;
    }
    for (const sub of mod.children) {
      const sa = a.subModules[sub.key];
      const sb = b.subModules[sub.key];
      if (
        Boolean(sa?.view) !== Boolean(sb?.view) ||
        Boolean(sa?.create) !== Boolean(sb?.create) ||
        Boolean(sa?.edit) !== Boolean(sb?.edit) ||
        Boolean(sa?.delete) !== Boolean(sb?.delete)
      ) {
        return false;
      }
    }
  }

  for (const cap of CRITICAL_CAPABILITY_META) {
    if (Boolean(a.critical?.[cap.key]) !== Boolean(b.critical?.[cap.key])) {
      return false;
    }
  }

  const safesA = a.safes || {};
  const safesB = b.safes || {};
  const safeKeys = new Set([...Object.keys(safesA), ...Object.keys(safesB)]);
  for (const safeId of safeKeys) {
    const sa = safesA[safeId];
    const sb = safesB[safeId];
    if (Boolean(sa) !== Boolean(sb)) return false;
    if (
      Boolean(sa?.view) !== Boolean(sb?.view) ||
      Boolean(sa?.create) !== Boolean(sb?.create) ||
      Boolean(sa?.edit) !== Boolean(sb?.edit) ||
      Boolean(sa?.delete) !== Boolean(sb?.delete)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Prevents privilege escalation when a non-SUPER_ADMIN manager modifies a global role template
 * or user permissions: clamps every module/sub-module flag, per-safe permission, and critical
 * capability to what the actor themselves holds.
 */
export function clampPermissionsToActor(
  requested: UserPermissions,
  actorRole: string,
  actorRawPermissions: unknown,
  targetRole: string
): UserPermissions {
  if (actorRole === 'SUPER_ADMIN') {
    return sanitizePermissions(requested, targetRole);
  }

  const actorEff = resolveEffectivePermissions(actorRole, actorRawPermissions);
  const modules: Record<string, ModulePermission> = {};
  const subModules: Record<string, ModulePermission> = {};

  for (const mod of PERMISSION_MODULES) {
    const reqMod = requested.modules[mod.id];
    const actMod = actorEff.modules[mod.id];
    modules[mod.id] = {
      view: Boolean(reqMod?.view) && Boolean(actMod?.view),
      create: Boolean(reqMod?.create) && Boolean(actMod?.create),
      edit: Boolean(reqMod?.edit) && Boolean(actMod?.edit),
      delete: Boolean(reqMod?.delete) && Boolean(actMod?.delete),
    };

    for (const sub of mod.children) {
      const reqSub = requested.subModules[sub.key];
      const actSub = actorEff.subModules[sub.key];
      subModules[sub.key] = {
        view: Boolean(reqSub?.view) && Boolean(actSub?.view),
        create: Boolean(reqSub?.create) && Boolean(actSub?.create),
        edit: Boolean(reqSub?.edit) && Boolean(actSub?.edit),
        delete: Boolean(reqSub?.delete) && Boolean(actSub?.delete),
      };
    }
  }

  const critical: CriticalCapabilities = {
    manageUsers: Boolean(requested.critical?.manageUsers) && Boolean(actorEff.critical.manageUsers),
    createRefund:
      Boolean(requested.critical?.createRefund) && Boolean(actorEff.critical.createRefund),
    reopenSafe: Boolean(requested.critical?.reopenSafe) && Boolean(actorEff.critical.reopenSafe),
    viewFinancialTotals:
      Boolean(requested.critical?.viewFinancialTotals) &&
      Boolean(actorEff.critical.viewFinancialTotals),
    deleteRecords:
      Boolean(requested.critical?.deleteRecords) && Boolean(actorEff.critical.deleteRecords),
    exportReports:
      Boolean(requested.critical?.exportReports) && Boolean(actorEff.critical.exportReports),
  };

  const safes: Record<string, ModulePermission> = {};
  const reqSafes = requested.safes || {};
  for (const [safeId, reqSafePerm] of Object.entries(reqSafes)) {
    const actSafePerm = getEffectiveSafePermission(actorRole, actorRawPermissions, safeId);
    safes[safeId] = {
      view: Boolean(reqSafePerm?.view) && Boolean(actSafePerm.view),
      create: Boolean(reqSafePerm?.create) && Boolean(actSafePerm.create),
      edit: Boolean(reqSafePerm?.edit) && Boolean(actSafePerm.edit),
      delete: Boolean(reqSafePerm?.delete) && Boolean(actSafePerm.delete),
    };
  }

  return sanitizePermissions({ modules, subModules, critical, safes }, targetRole);
}

export async function loadCustomRoleTemplates(): Promise<
  Record<string, StoredRoleTemplateRecord>
> {
  const { bag } = await readSettingsBag();
  const rawMap = asRecord(bag.rolePermissionTemplates);
  const result: Record<string, StoredRoleTemplateRecord> = {};

  for (const roleId of EDITABLE_ROLE_IDS) {
    const entry = rawMap[roleId];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const rawPerms =
      obj.permissions && typeof obj.permissions === 'object' ? obj.permissions : obj;
    const sanitized = sanitizePermissions(rawPerms, roleId);
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim() : null;
    result[roleId] = {
      permissions: sanitized,
      updatedAt,
    };
  }

  return result;
}

export async function getEffectiveRoleTemplate(role: string): Promise<UserPermissions> {
  if (role === 'SUPER_ADMIN' || !isEditableRoleId(role)) {
    return getDefaultPermissionsForRole(role);
  }
  const customMap = await loadCustomRoleTemplates();
  return customMap[role]?.permissions ?? getDefaultPermissionsForRole(role);
}

/**
 * Resolves effective permissions on the server. When a user has explicit permissions
 * stored in DB, sanitizes them; when permissions is null/unset, falls back to the
 * clinic's saved custom role template rather than hardcoded defaults.
 */
export async function resolveServerUserPermissions(
  role: string,
  rawPermissions: unknown
): Promise<UserPermissions> {
  if (role === 'SUPER_ADMIN') {
    return getDefaultPermissionsForRole('SUPER_ADMIN');
  }
  const hasStoredValue =
    rawPermissions !== null &&
    rawPermissions !== undefined &&
    (typeof rawPermissions === 'object' ||
      (typeof rawPermissions === 'string' && rawPermissions.trim().length > 0));
  if (hasStoredValue) {
    return sanitizePermissions(rawPermissions, role);
  }
  return getEffectiveRoleTemplate(role);
}

export async function canUserCreateRefundServer(
  role: string,
  rawPermissions: unknown
): Promise<boolean> {
  if (role === 'SUPER_ADMIN') return true;
  const eff = await resolveServerUserPermissions(role, rawPermissions);
  return Boolean(eff.critical.createRefund);
}

export async function getAllRoleTemplates(): Promise<Record<string, RoleTemplateEntry>> {
  const customMap = await loadCustomRoleTemplates();
  const out: Record<string, RoleTemplateEntry> = {};

  for (const roleId of EDITABLE_ROLE_IDS) {
    const builtIn = getDefaultPermissionsForRole(roleId);
    const stored = customMap[roleId];
    if (stored) {
      out[roleId] = {
        role: roleId,
        permissions: stored.permissions,
        isCustomized: !arePermissionsEqual(stored.permissions, builtIn),
        updatedAt: stored.updatedAt,
      };
    } else {
      out[roleId] = {
        role: roleId,
        permissions: builtIn,
        isCustomized: false,
        updatedAt: null,
      };
    }
  }

  return out;
}

export async function saveCustomRoleTemplate(
  role: string,
  permissions: UserPermissions
): Promise<{ saved: UserPermissions; updatedAt: string }> {
  if (!isEditableRoleId(role)) {
    throw new Error('لا يمكن تعديل قالب صلاحيات هذا الدور');
  }

  const sanitized = sanitizePermissions(permissions, role);
  const updatedAt = new Date().toISOString();
  const { exists, bag } = await readSettingsBag();
  const existingMap = asRecord(bag.rolePermissionTemplates);

  const nextBag: Record<string, unknown> = {
    ...bag,
    rolePermissionTemplates: {
      ...existingMap,
      [role]: {
        permissions: sanitized,
        updatedAt,
      },
    },
  };

  await writeSettingsBag(exists, nextBag);
  return { saved: sanitized, updatedAt };
}

export async function resetCustomRoleTemplate(role: string): Promise<UserPermissions> {
  if (!isEditableRoleId(role)) {
    throw new Error('لا يمكن إعادة تعيين هذا الدور');
  }

  const { exists, bag } = await readSettingsBag();
  const existingMap = { ...asRecord(bag.rolePermissionTemplates) };
  delete existingMap[role];

  const nextBag: Record<string, unknown> = {
    ...bag,
    rolePermissionTemplates: existingMap,
  };

  await writeSettingsBag(exists, nextBag);
  return getDefaultPermissionsForRole(role);
}
