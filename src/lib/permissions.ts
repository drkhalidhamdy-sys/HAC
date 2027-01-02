import { SYSTEM_NAVIGATION } from '@/lib/navigation';
import type { RoleType } from '@/lib/security';

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export interface CriticalCapabilities {
  manageUsers: boolean;
  createRefund: boolean;
  reopenSafe: boolean;
  viewFinancialTotals: boolean;
  deleteRecords: boolean;
  exportReports: boolean;
}

export interface UserPermissions {
  modules: Record<string, ModulePermission>;
  subModules: Record<string, ModulePermission>;
  critical: CriticalCapabilities;
  safes?: Record<string, ModulePermission>;
}

export interface RoleDefinition {
  id: RoleType;
  label: string;
  description: string;
  badgeClass: string;
}

export interface PermissionSubModule {
  id: string;
  key: string; // `${moduleId}:${subId}`
  moduleId: string;
  label: string;
  href: string;
  description: string;
}

export interface PermissionModule {
  id: string;
  number: string;
  label: string;
  description: string;
  children: PermissionSubModule[];
}

export function getSubModuleKey(moduleId: string, subId: string): string {
  return `${moduleId}:${subId}`;
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'SUPER_ADMIN',
    label: 'مدير النظام العام',
    description: 'صلاحيات كاملة غير مقيدة على جميع الشاشات والأقسام الفرعية والإعدادات الحساسة',
    badgeClass: 'bg-sky-50 text-[#0284c7] border-sky-200',
  },
  {
    id: 'MANAGER',
    label: 'مدير المركز',
    description: 'إدارة التشغيل اليومي، الموارد البشرية، التقارير، واعتماد العمليات الإدارية',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    id: 'DOCTOR',
    label: 'طبيب',
    description: 'شاشة الكشف الطبي، الملفات الطبية للمرضى، المواعيد، كشف حسابه ومساعد الطبيب',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  {
    id: 'RECEPTIONIST',
    label: 'موظف استقبال',
    description: 'حجز المواعيد، قائمة الانتظار، تسجيل المرضى، وفواتير الاستقبال دون المصروفات أو الخزائن',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    id: 'ACCOUNTANT',
    label: 'محاسب',
    description: 'إدارة الفواتير، الخزائن، المصروفات، الإقفال اليومي، القوائم المالية والتقارير',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    id: 'HR_OFFICER',
    label: 'مسؤول موارد بشرية',
    description: 'شؤون الموظفين، الأقسام والوظائف، المهام الوظيفية، الحضور والرواتب والتقييمات',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  {
    id: 'NURSE',
    label: 'تمريض',
    description: 'قائمة الانتظار، تجهيز المرضى والملفات الطبية، غرف العيادات والمستلزمات',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    id: 'STOREKEEPER',
    label: 'أمين مخزن',
    description: 'أصناف المخزن، فواتير المشتريات، الجرد والنواقص، الأجهزة الطبية والصيانة',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  {
    id: 'EMPLOYEE',
    label: 'موظف جديد (مساحتي فقط)',
    description: 'صلاحية الدخول إلى قائمة مساحتي فقط لحين قيام مدير النظام بتحديد الصلاحيات',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
];

export const VALID_ROLE_IDS = new Set<string>(ROLE_DEFINITIONS.map((r) => r.id));

export const CRITICAL_CAPABILITY_META: {
  key: keyof CriticalCapabilities;
  label: string;
  description: string;
}[] = [
  {
    key: 'manageUsers',
    label: 'إدارة المستخدمين والصلاحيات',
    description: 'إضافة وتعديل حسابات الموظفين وتغيير الأدوار والصلاحيات',
  },
  {
    key: 'createRefund',
    label: 'إرجاع الفواتير واعتماد المرتجعات المالية',
    description: 'إرجاع الفواتير وتنفيذ عمليات استرداد المبالغ للمرضى من الخزائن',
  },
  {
    key: 'reopenSafe',
    label: 'إعادة فتح الخزائن المغلقة',
    description: 'فك قفل اليومية أو الوردية المالية بعد الإقفال',
  },
  {
    key: 'viewFinancialTotals',
    label: 'عرض الأرباح والإجماليات المالية',
    description: 'الاطلاع على صافي الربح وأرصدة الخزائن والتقارير المالية الحساسة',
  },
  {
    key: 'deleteRecords',
    label: 'حذف السجلات من النظام',
    description: 'حذف البيانات المسجلة مع تقييد العملية في سجل الحذف',
  },
  {
    key: 'exportReports',
    label: 'تصدير وطباعة التقارير الشاملة',
    description: 'تنزيل وطباعة التقارير التنفيذية وكشوف الحسابات',
  },
];

export const PERMISSION_MODULES: PermissionModule[] = SYSTEM_NAVIGATION.map((mod) => ({
  id: mod.id,
  number: mod.number,
  label: mod.label,
  description: mod.description,
  children: mod.children
    .filter((sub) => !sub.href.endsWith('/quick-actions'))
    .map((sub) => ({
      id: sub.id,
      key: getSubModuleKey(mod.id, sub.id),
      moduleId: mod.id,
      label: sub.label,
      href: sub.href,
      description: sub.description || '',
    })),
}));

const MODULE_MAP = new Map<string, PermissionModule>(
  PERMISSION_MODULES.map((m) => [m.id, m])
);

const ALL_SUB_MODULE_ENTRIES: PermissionSubModule[] = PERMISSION_MODULES.flatMap(
  (m) => m.children
);

export const TOTAL_SUB_MODULES_COUNT = ALL_SUB_MODULE_ENTRIES.length;

function fullModule(): ModulePermission {
  return { view: true, create: true, edit: true, delete: true };
}

function emptyModule(): ModulePermission {
  return { view: false, create: false, edit: false, delete: false };
}

function viewOnlyModule(): ModulePermission {
  return { view: true, create: false, edit: false, delete: false };
}

function standardWriteModule(): ModulePermission {
  return { view: true, create: true, edit: true, delete: false };
}

function clonePerm(p: ModulePermission): ModulePermission {
  return { view: p.view, create: p.create, edit: p.edit, delete: p.delete };
}

export function getRoleMeta(role: string): RoleDefinition {
  return (
    ROLE_DEFINITIONS.find((r) => r.id === role) || {
      id: 'RECEPTIONIST',
      label: role || 'موظف',
      description: 'دور وظيفي في النظام',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    }
  );
}

function setModuleAndChildren(
  modules: Record<string, ModulePermission>,
  subModules: Record<string, ModulePermission>,
  moduleId: string,
  perm: ModulePermission,
  onlySubIds?: string[]
) {
  const mod = MODULE_MAP.get(moduleId);
  if (!mod) return;

  modules[moduleId] = clonePerm(perm);
  for (const sub of mod.children) {
    if (!onlySubIds || onlySubIds.includes(sub.id)) {
      subModules[sub.key] = clonePerm(perm);
    } else {
      subModules[sub.key] = emptyModule();
    }
  }
}

export function getDefaultPermissionsForRole(role: string): UserPermissions {
  const modules: Record<string, ModulePermission> = {};
  const subModules: Record<string, ModulePermission> = {};

  for (const mod of PERMISSION_MODULES) {
    modules[mod.id] = emptyModule();
    for (const sub of mod.children) {
      subModules[sub.key] = emptyModule();
    }
  }

  // Newly registered employees get ONLY "مساحتي" (workspace) until Super Admin assigns permissions
  if (role === 'EMPLOYEE') {
    setModuleAndChildren(modules, subModules, 'workspace', standardWriteModule());
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: false,
      },
    };
  }

  // Every other assigned role gets access to their own workspace and dashboard overview
  setModuleAndChildren(modules, subModules, 'dashboard', viewOnlyModule());
  setModuleAndChildren(modules, subModules, 'workspace', standardWriteModule());

  if (role === 'SUPER_ADMIN') {
    for (const mod of PERMISSION_MODULES) {
      setModuleAndChildren(modules, subModules, mod.id, fullModule());
    }
    return {
      modules,
      subModules,
      critical: {
        manageUsers: true,
        createRefund: true,
        reopenSafe: true,
        viewFinancialTotals: true,
        deleteRecords: true,
        exportReports: true,
      },
    };
  }

  if (role === 'MANAGER') {
    for (const mod of PERMISSION_MODULES) {
      setModuleAndChildren(modules, subModules, mod.id, fullModule());
    }
    setModuleAndChildren(modules, subModules, 'settings', standardWriteModule());
    subModules['settings:maintenance-tools'] = viewOnlyModule();
    subModules['settings:data-deletion'] = emptyModule();
    subModules['invoices:revenue-expenses'] = viewOnlyModule();
    subModules['specialties:room-occupancy'] = viewOnlyModule();
    return {
      modules,
      subModules,
      critical: {
        manageUsers: true,
        createRefund: true,
        reopenSafe: false,
        viewFinancialTotals: true,
        deleteRecords: true,
        exportReports: true,
      },
    };
  }

  if (role === 'DOCTOR') {
    setModuleAndChildren(modules, subModules, 'appointments', viewOnlyModule(), [
      'booking',
      'waiting-list',
      'rec-notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'patients', standardWriteModule(), [
      'list',
      'medical-file',
      'consents',
      'notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'doctors', viewOnlyModule(), [
      'consultation',
      'schedule',
      'statement',
      'notifications',
    ]);
    subModules['doctors:consultation'] = standardWriteModule();
    setModuleAndChildren(modules, subModules, 'specialties', viewOnlyModule(), [
      'list',
      'room-occupancy',
      'services',
    ]);
    setModuleAndChildren(modules, subModules, 'ai', viewOnlyModule(), [
      'doctor-assistant',
      'notifications',
    ]);
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: false,
      },
    };
  }

  if (role === 'RECEPTIONIST') {
    setModuleAndChildren(modules, subModules, 'appointments', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'patients', standardWriteModule(), [
      'list',
      'statement',
      'loyalty',
      'consents',
      'notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'doctors', viewOnlyModule(), [
      'list',
      'schedule',
    ]);
    setModuleAndChildren(modules, subModules, 'specialties', viewOnlyModule(), [
      'list',
      'rooms',
      'room-occupancy',
      'services',
      'packages',
    ]);
    setModuleAndChildren(modules, subModules, 'crm', standardWriteModule(), [
      'leads',
      'sources',
      'support',
      'complaints',
      'offers',
      'notifications',
    ]);
    setModuleAndChildren(
      modules,
      subModules,
      'invoices',
      { view: true, create: true, edit: false, delete: false },
      ['list', 'receivables']
    );
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: false,
      },
    };
  }

  if (role === 'ACCOUNTANT') {
    setModuleAndChildren(modules, subModules, 'invoices', standardWriteModule());
    subModules['invoices:revenue-expenses'] = viewOnlyModule();
    setModuleAndChildren(modules, subModules, 'finance', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'reports', viewOnlyModule());
    setModuleAndChildren(modules, subModules, 'patients', viewOnlyModule(), [
      'list',
      'statement',
    ]);
    setModuleAndChildren(modules, subModules, 'doctors', viewOnlyModule(), [
      'list',
      'commissions',
      'statement',
      'reports',
    ]);
    setModuleAndChildren(modules, subModules, 'government', standardWriteModule(), [
      'taxes-insurance',
      'tax-file',
      'notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'ai', viewOnlyModule(), [
      'financial-analyst',
      'smart-pricer',
    ]);
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: true,
        deleteRecords: false,
        exportReports: true,
      },
    };
  }

  if (role === 'HR_OFFICER') {
    setModuleAndChildren(modules, subModules, 'hr', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'management', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'reports', viewOnlyModule(), [
      'employees',
      'notifications',
    ]);
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: true,
      },
    };
  }

  if (role === 'NURSE') {
    setModuleAndChildren(modules, subModules, 'appointments', viewOnlyModule(), [
      'waiting-list',
      'reception-log',
      'rec-notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'patients', standardWriteModule(), [
      'list',
      'medical-file',
      'consents',
    ]);
    setModuleAndChildren(modules, subModules, 'specialties', viewOnlyModule(), [
      'rooms',
      'room-occupancy',
      'supplies',
    ]);
    setModuleAndChildren(modules, subModules, 'inventory', viewOnlyModule(), [
      'items',
      'custody',
      'notifications',
    ]);
    setModuleAndChildren(modules, subModules, 'equipment', viewOnlyModule(), [
      'devices',
      'tickets',
      'notifications',
    ]);
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: false,
      },
    };
  }

  if (role === 'STOREKEEPER') {
    setModuleAndChildren(modules, subModules, 'inventory', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'equipment', standardWriteModule());
    setModuleAndChildren(modules, subModules, 'specialties', viewOnlyModule(), [
      'supplies',
    ]);
    return {
      modules,
      subModules,
      critical: {
        manageUsers: false,
        createRefund: false,
        reopenSafe: false,
        viewFinancialTotals: false,
        deleteRecords: false,
        exportReports: false,
      },
    };
  }

  return {
    modules,
    subModules,
    critical: {
      manageUsers: false,
      createRefund: false,
      reopenSafe: false,
      viewFinancialTotals: false,
      deleteRecords: false,
      exportReports: false,
    },
  };
}

export function getWorkspaceOnlyPermissions(): UserPermissions {
  return getDefaultPermissionsForRole('EMPLOYEE');
}

function normalizeFlagObj(entry: Record<string, unknown>): ModulePermission {
  const canCreate = Boolean(entry.create);
  const canEdit = Boolean(entry.edit);
  const canDelete = Boolean(entry.delete);
  const canView = Boolean(entry.view) || canCreate || canEdit || canDelete;
  return {
    view: canView,
    create: canCreate,
    edit: canEdit,
    delete: canDelete,
  };
}

export function sanitizePermissions(raw: unknown, fallbackRole: string): UserPermissions {
  const defaults = getDefaultPermissionsForRole(fallbackRole);
  let parsedRaw: unknown = raw;
  if (typeof parsedRaw === 'string') {
    const trimmed = parsedRaw.trim();
    if (!trimmed) return defaults;
    try {
      parsedRaw = JSON.parse(trimmed);
    } catch {
      return defaults;
    }
  }
  if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    return defaults;
  }

  const obj = parsedRaw as Record<string, unknown>;
  const rawModules =
    obj.modules && typeof obj.modules === 'object' && !Array.isArray(obj.modules)
      ? (obj.modules as Record<string, unknown>)
      : null;

  const rawSubModules =
    obj.subModules && typeof obj.subModules === 'object' && !Array.isArray(obj.subModules)
      ? (obj.subModules as Record<string, unknown>)
      : null;

  const modules: Record<string, ModulePermission> = {};
  const subModules: Record<string, ModulePermission> = {};

  for (const mod of PERMISSION_MODULES) {
    const defMod = defaults.modules[mod.id] || emptyModule();
    const rawModEntry =
      rawModules &&
      rawModules[mod.id] &&
      typeof rawModules[mod.id] === 'object' &&
      !Array.isArray(rawModules[mod.id])
        ? (rawModules[mod.id] as Record<string, unknown>)
        : null;

    modules[mod.id] = rawModEntry ? normalizeFlagObj(rawModEntry) : clonePerm(defMod);

    let anyChildView = false;
    let anyChildCreate = false;
    let anyChildEdit = false;
    let anyChildDelete = false;

    for (const sub of mod.children) {
      const rawSubEntry =
        rawSubModules &&
        rawSubModules[sub.key] &&
        typeof rawSubModules[sub.key] === 'object' &&
        !Array.isArray(rawSubModules[sub.key])
          ? (rawSubModules[sub.key] as Record<string, unknown>)
          : null;

      if (rawSubEntry) {
        subModules[sub.key] = normalizeFlagObj(rawSubEntry);
      } else if (rawModules && !rawSubModules) {
        // Backward compatibility: existing saved permissions without subModules inherit from parent module
        subModules[sub.key] = clonePerm(modules[mod.id]);
      } else {
        subModules[sub.key] = clonePerm(defaults.subModules[sub.key] || emptyModule());
      }

      if (subModules[sub.key].view) anyChildView = true;
      if (subModules[sub.key].create) anyChildCreate = true;
      if (subModules[sub.key].edit) anyChildEdit = true;
      if (subModules[sub.key].delete) anyChildDelete = true;
    }

    // Keep parent module strictly coherent with enabled children
    if (mod.children.length > 0 && rawSubModules) {
      if (anyChildView) {
        modules[mod.id] = {
          view: true,
          create: anyChildCreate,
          edit: anyChildEdit,
          delete: anyChildDelete,
        };
      } else {
        modules[mod.id] = emptyModule();
      }
    }
  }

  const rawCritical =
    obj.critical && typeof obj.critical === 'object' && !Array.isArray(obj.critical)
      ? (obj.critical as Record<string, unknown>)
      : null;

  const usersRolesView = Boolean(subModules['settings:users-roles']?.view);

  const critical: CriticalCapabilities = {
    manageUsers: usersRolesView
      ? rawCritical
        ? Boolean(rawCritical.manageUsers)
        : defaults.critical.manageUsers
      : false,
    createRefund: rawCritical ? Boolean(rawCritical.createRefund) : defaults.critical.createRefund,
    reopenSafe: rawCritical ? Boolean(rawCritical.reopenSafe) : defaults.critical.reopenSafe,
    viewFinancialTotals: rawCritical
      ? Boolean(rawCritical.viewFinancialTotals)
      : defaults.critical.viewFinancialTotals,
    deleteRecords: rawCritical ? Boolean(rawCritical.deleteRecords) : defaults.critical.deleteRecords,
    exportReports: rawCritical ? Boolean(rawCritical.exportReports) : defaults.critical.exportReports,
  };

  const rawSafes =
    obj.safes && typeof obj.safes === 'object' && !Array.isArray(obj.safes)
      ? (obj.safes as Record<string, unknown>)
      : null;

  const safes: Record<string, ModulePermission> = {};
  if (rawSafes) {
    for (const [safeId, entry] of Object.entries(rawSafes)) {
      if (
        !safeId ||
        safeId.length > 80 ||
        safeId === '__proto__' ||
        safeId === 'constructor' ||
        safeId === 'prototype'
      ) {
        continue;
      }
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        safes[safeId] = normalizeFlagObj(entry as Record<string, unknown>);
      }
    }
  }

  return { modules, subModules, critical, safes };
}

export function hasExplicitSafePermissions(eff: UserPermissions): boolean {
  return Boolean(eff.safes && Object.keys(eff.safes).length > 0);
}

export function getEffectiveSafePermission(
  role: string,
  rawPermissions: unknown,
  safeId: string
): ModulePermission {
  if (role === 'SUPER_ADMIN') return fullModule();
  if (!safeId) return emptyModule();

  const eff = resolveEffectivePermissions(role, rawPermissions);
  const safesMap = eff.safes || {};
  const hasExplicit = Object.keys(safesMap).length > 0;

  if (hasExplicit) {
    if (Object.prototype.hasOwnProperty.call(safesMap, safeId)) {
      return clonePerm(safesMap[safeId]);
    }
    // Newly added or unlisted safes are denied by default once per-safe permissions are configured
    return emptyModule();
  }

  // Legacy / default behavior when no per-safe overrides exist yet: inherit from invoices:safes
  return clonePerm(eff.subModules['invoices:safes'] || emptyModule());
}

export function hasSafePermission(
  role: string,
  rawPermissions: unknown,
  safeId: string,
  action: keyof ModulePermission = 'view'
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  if (!safeId) return false;
  return Boolean(getEffectiveSafePermission(role, rawPermissions, safeId)[action]);
}

export function resolveEffectivePermissions(
  role: string,
  rawPermissions: unknown
): UserPermissions {
  if (role === 'SUPER_ADMIN') {
    return getDefaultPermissionsForRole('SUPER_ADMIN');
  }
  return sanitizePermissions(rawPermissions, role);
}

export function hasPermission(
  role: string,
  rawPermissions: unknown,
  moduleId: string,
  subId?: string | null,
  action: keyof ModulePermission = 'view'
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  if (subId) {
    const key = getSubModuleKey(moduleId, subId);
    if (key in eff.subModules) {
      return Boolean(eff.subModules[key]?.[action]);
    }
  }
  return Boolean(eff.modules[moduleId]?.[action]);
}

export function canCreateRefund(
  role: string,
  rawPermissions: unknown
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  return Boolean(eff.critical.createRefund);
}

export function canManageUsers(
  role: string,
  rawPermissions: unknown,
  action: 'view' | 'create' | 'edit' | 'delete' = 'view'
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  const sub = eff.subModules['settings:users-roles'];
  if (!sub?.view) return false;
  if (action === 'view') return true;
  if (action === 'delete') {
    return Boolean(sub.delete) && (eff.critical.deleteRecords || eff.critical.manageUsers);
  }
  return Boolean(sub[action]) || eff.critical.manageUsers;
}

export function canAccessModule(
  role: string,
  rawPermissions: unknown,
  moduleId: string
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  const mod = MODULE_MAP.get(moduleId);
  if (mod && mod.children.length > 0) {
    return mod.children.some((sub) => Boolean(eff.subModules[sub.key]?.view));
  }
  return Boolean(eff.modules[moduleId]?.view);
}

export function canAccessSubModule(
  role: string,
  rawPermissions: unknown,
  moduleId: string,
  subId: string
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  const key = getSubModuleKey(moduleId, subId);
  if (key in eff.subModules) {
    return Boolean(eff.subModules[key]?.view);
  }
  // Quick-action shortcuts inherit from parent module visibility
  return canAccessModule(role, rawPermissions, moduleId);
}

interface RouteSubRule {
  href: string;
  moduleId: string;
  subId: string;
}

const ROUTE_SUB_RULES: RouteSubRule[] = (() => {
  const rules: RouteSubRule[] = [];
  for (const mod of SYSTEM_NAVIGATION) {
    for (const sub of mod.children) {
      if (sub.href.endsWith('/quick-actions')) continue;
      rules.push({ href: sub.href, moduleId: mod.id, subId: sub.id });
    }
  }
  // Alias & sub-feature routes
  rules.push(
    { href: '/dashboard/invoices/doctor-expenses', moduleId: 'invoices', subId: 'expenses' },
    { href: '/dashboard/treasury', moduleId: 'invoices', subId: 'safes' },
    { href: '/dashboard/workspace/tasks', moduleId: 'workspace', subId: 'daily-tasks' },
    { href: '/dashboard/hr/leaves', moduleId: 'hr', subId: 'attendance' }
  );
  // Longest href first for accurate prefix matching
  rules.sort((a, b) => b.href.length - a.href.length);
  return rules;
})();

const ROUTE_MAIN_RULES = SYSTEM_NAVIGATION.filter((m) => m.href !== '/dashboard')
  .map((m) => ({ href: m.href, moduleId: m.id }))
  .sort((a, b) => b.href.length - a.href.length);

export function canAccessRoute(
  role: string,
  rawPermissions: unknown,
  rawPathname: string
): boolean {
  if (role === 'SUPER_ADMIN') return true;

  const path = (rawPathname || '').split('?')[0].replace(/\/+$/, '') || '/dashboard';

  if (path === '/dashboard') {
    return canAccessModule(role, rawPermissions, 'dashboard');
  }

  // Every authenticated user can always access their own personal profile page
  if (path === '/dashboard/workspace/profile') {
    return true;
  }

  // Personal notes, Google Tasks & Microsoft To Do inside workspace inherit workspace module visibility
  if (
    path === '/dashboard/workspace/notes' ||
    path === '/dashboard/workspace/google-tasks' ||
    path === '/dashboard/workspace/microsoft-todo'
  ) {
    return canAccessModule(role, rawPermissions, 'workspace');
  }

  // Settings quick-actions, Live Cards & Android Play Store setup require settings module access
  if (
    path === '/dashboard/settings/quick-actions' ||
    path === '/dashboard/settings/live-cards' ||
    path === '/dashboard/settings/android-app'
  ) {
    return canAccessModule(role, rawPermissions, 'settings');
  }

  // Module quick-actions pages inherit parent module visibility
  if (path.endsWith('/quick-actions')) {
    const parentHref = path.slice(0, -'/quick-actions'.length);
    const parentMod = ROUTE_MAIN_RULES.find((m) => m.href === parentHref);
    if (parentMod) {
      return canAccessModule(role, rawPermissions, parentMod.moduleId);
    }
  }

  // Match most-specific sub-module href (supports shared hrefs like /dashboard/consultation)
  const firstSubMatch = ROUTE_SUB_RULES.find(
    (r) => path === r.href || path.startsWith(r.href + '/')
  );
  if (firstSubMatch) {
    const sameHrefRules = ROUTE_SUB_RULES.filter((r) => r.href === firstSubMatch.href);
    return sameHrefRules.some((r) =>
      canAccessSubModule(role, rawPermissions, r.moduleId, r.subId)
    );
  }

  // Match main module hub routes (e.g. /dashboard/settings, /dashboard/invoices)
  const mainMatch = ROUTE_MAIN_RULES.find(
    (m) => path === m.href || path.startsWith(m.href + '/')
  );
  if (mainMatch) {
    return canAccessModule(role, rawPermissions, mainMatch.moduleId);
  }

  return false;
}

export function getFirstAllowedRoute(role: string, rawPermissions: unknown): string {
  if (role === 'SUPER_ADMIN') return '/dashboard';
  if (canAccessModule(role, rawPermissions, 'dashboard')) return '/dashboard';
  if (canAccessModule(role, rawPermissions, 'workspace')) return '/dashboard/workspace';
  for (const mod of SYSTEM_NAVIGATION) {
    if (canAccessModule(role, rawPermissions, mod.id)) {
      const firstSub = mod.children.find(
        (sub) =>
          !sub.isQuickAction &&
          canAccessSubModule(role, rawPermissions, mod.id, sub.id)
      );
      return firstSub ? firstSub.href : mod.href;
    }
  }
  return '/dashboard/workspace';
}

/**
 * Determines whether a user is allowed to see safe balances (رصيد الخزينة).
 * Receptionists are strictly blocked from seeing safe balances even when granted
 * invoice collection or expense creation access.
 */
export function canViewSafeBalance(
  role: string,
  rawPermissions: unknown
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  if (role === 'RECEPTIONIST') return false;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  return Boolean(
    eff.critical.viewFinancialTotals || eff.subModules['invoices:safes']?.view
  );
}

/**
 * Determines whether a user is allowed to see doctor commission percentages,
 * revenue totals, earned shares, and net balance due (نسبة الطبيب ومستحقاته).
 * Receptionists are strictly blocked from seeing doctor commission/financial details.
 */
export function canViewDoctorFinancialDetails(
  role: string,
  rawPermissions: unknown
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  if (role === 'RECEPTIONIST') return false;
  const eff = resolveEffectivePermissions(role, rawPermissions);
  return Boolean(
    eff.critical.viewFinancialTotals ||
      eff.subModules['doctors:commissions']?.view ||
      eff.subModules['doctors:statement']?.view
  );
}


