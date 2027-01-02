'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { useAuth } from '@/components/AuthProvider';
import { filterAndRankByName } from '@/lib/name-search';
import {
  CRITICAL_CAPABILITY_META,
  PERMISSION_MODULES,
  ROLE_DEFINITIONS,
  TOTAL_SUB_MODULES_COUNT,
  type CriticalCapabilities,
  type ModulePermission,
  type PermissionModule,
  type UserPermissions,
  canManageUsers,
  getDefaultPermissionsForRole,
  getRoleMeta,
} from '@/lib/permissions';
import {
  ShieldCheck,
  UserPlus,
  Search,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  Users,
  UserCheck,
  Crown,
  Sliders,
  Pencil,
  Trash2,
  RotateCcw,
  Lock,
  Mail,
  Phone,
  Building2,
  Check,
  Minus,
  ChevronDown,
  ChevronLeft,
  ChevronsUpDown,
  Clock,
  Link2,
  Sparkles,
  Layers,
  KeyRound,
  Globe,
  PenLine,
} from 'lucide-react';
import {
  generateSignatureSuggestions,
  MAX_SYSTEM_SIGNATURE_LENGTH,
} from '@/lib/user-signature';
import RoleTemplatesEditor, {
  type RoleTemplateDto,
} from '@/components/settings/RoleTemplatesEditor';
import SafePermissionsPanel, {
  type SafePermissionOption,
} from '@/components/settings/SafePermissionsPanel';

interface ManagedUser {
  id: string;
  uid: string | null;
  email: string | null;
  fullName: string;
  systemSignature?: string | null;
  phone: string | null;
  role: string;
  jobTitle: string | null;
  department: string | null;
  isActive: boolean;
  hasCustomPermissions: boolean;
  username?: string | null;
  hasLocalPassword?: boolean;
  hasLoggedIn?: boolean;
  lastLoginAt?: string | null;
  permissions: UserPermissions;
  createdAt: string;
  updatedAt: string;
}

interface DepartmentOption {
  id: string;
  name: string;
}

interface UnlinkedEmployeeOption {
  id: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  role: string;
  email: string | null;
  phone: string | null;
}

interface PendingAccessRequestItem {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  status: 'PENDING' | 'REJECTED';
  requestedAt: string;
  updatedAt: string;
  suggestedEmployeeId: string | null;
  suggestedEmployees: {
    id: string;
    fullName: string;
    department: string | null;
    jobTitle: string | null;
    role: string;
    matchScore: number;
  }[];
}

const EMPTY_PERM: ModulePermission = {
  view: false,
  create: false,
  edit: false,
  delete: false,
};

const FULL_PERM: ModulePermission = {
  view: true,
  create: true,
  edit: true,
  delete: true,
};

type LoginMethodMode = 'GOOGLE_ONLY' | 'LOCAL_ONLY' | 'BOTH';

const LOGIN_METHOD_OPTIONS: {
  value: LoginMethodMode;
  label: string;
  description: string;
}[] = [
  {
    value: 'GOOGLE_ONLY',
    label: 'جوجل فقط',
    description: 'يسمح بتسجيل الدخول عبر حساب Google فقط ويُخفي الدخول المحلي',
  },
  {
    value: 'LOCAL_ONLY',
    label: 'محلي فقط',
    description: 'يسمح بتسجيل الدخول باسم المستخدم وكلمة المرور فقط ويُخفي دخول Google',
  },
  {
    value: 'BOTH',
    label: 'محلي وجوجل',
    description: 'يسمح بتسجيل الدخول بالحساب المحلي أو عبر حساب Google معاً',
  },
];

export default function UsersRolesClient() {
  const { dbUser, isLocalSession, refreshDbUser } = useAuth();

  const [usersList, setUsersList] = useState<ManagedUser[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [safesList, setSafesList] = useState<SafePermissionOption[]>([]);
  const [requireNewUserApproval, setRequireNewUserApproval] = useState<boolean>(false);
  const [togglingApproval, setTogglingApproval] = useState<boolean>(false);
  const [loginMethod, setLoginMethod] = useState<LoginMethodMode>('BOTH');
  const [updatingLoginMethod, setUpdatingLoginMethod] = useState<boolean>(false);
  const [pendingRequests, setPendingRequests] = useState<PendingAccessRequestItem[]>([]);
  const [unlinkedEmployees, setUnlinkedEmployees] = useState<UnlinkedEmployeeOption[]>([]);
  const [requestLinkSelection, setRequestLinkSelection] = useState<Record<string, string>>({});
  const [requestRoleSelection, setRequestRoleSelection] = useState<Record<string, string>>({});
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users');
  const [roleTemplates, setRoleTemplates] = useState<Record<string, RoleTemplateDto>>({});
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [currentUserRole, setCurrentUserRole] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<string>('RECEPTIONIST');
  const [draftIsActive, setDraftIsActive] = useState<boolean>(true);
  const [draftSignature, setDraftSignature] = useState<string>('');
  const [savingSignature, setSavingSignature] = useState<boolean>(false);
  const [draftPermissions, setDraftPermissions] = useState<UserPermissions>(() =>
    getDefaultPermissionsForRole('RECEPTIONIST')
  );
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Matrix tree expand/collapse & search state
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [matrixSearch, setMatrixSearch] = useState<string>('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add / Edit User Modal state
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [formFullName, setFormFullName] = useState('');
  const [formSystemSignature, setFormSystemSignature] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDepartment, setFormDepartment] = useState('');
  const [formJobTitle, setFormJobTitle] = useState('');
  const [formRole, setFormRole] = useState('RECEPTIONIST');
  const [formIsActive, setFormIsActive] = useState(true);
  const [modalSubmitting, setModalSubmitting] = useState(false);

  const loadDraftFromUser = useCallback((u: ManagedUser) => {
    setSelectedUserId(u.id);
    setDraftRole(u.role);
    setDraftIsActive(u.isActive);
    setDraftSignature(u.systemSignature || '');
    setDraftPermissions(JSON.parse(JSON.stringify(u.permissions)));
    setIsDirty(false);
    setConfirmDeleteId(null);
  }, []);

  const fetchData = useCallback(
    async (preferSelectId?: string) => {
      setLoading(true);
      setAccessDenied(null);
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          setLoading(false);
          return;
        }
        const res = await fetch('/api/settings/users-roles', { headers });
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setAccessDenied(
            data.error || 'ليس لديك صلاحية الوصول إلى شاشة المستخدمين والصلاحيات'
          );
          setUsersList([]);
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تحميل بيانات المستخدمين');
        }

        const fetchedUsers: ManagedUser[] = Array.isArray(data.users) ? data.users : [];
        const fetchedPending: PendingAccessRequestItem[] = Array.isArray(data.pendingRequests)
          ? data.pendingRequests
          : [];
        const fetchedUnlinked: UnlinkedEmployeeOption[] = Array.isArray(data.unlinkedEmployees)
          ? data.unlinkedEmployees
          : [];

        setUsersList(fetchedUsers);
        setDepartments(Array.isArray(data.departments) ? data.departments : []);
        setSafesList(Array.isArray(data.safes) ? data.safes : []);
        setRequireNewUserApproval(Boolean(data.requireNewUserApproval));
        if (
          data.loginMethod === 'GOOGLE_ONLY' ||
          data.loginMethod === 'LOCAL_ONLY' ||
          data.loginMethod === 'BOTH'
        ) {
          setLoginMethod(data.loginMethod);
        }
        setPendingRequests(fetchedPending);
        setUnlinkedEmployees(fetchedUnlinked);
        setRoleTemplates(
          data.roleTemplates && typeof data.roleTemplates === 'object' ? data.roleTemplates : {}
        );
        setCurrentUserId(data.currentUserId || '');
        setCurrentUserRole(data.currentUserRole || '');

        setRequestLinkSelection((prev) => {
          const next = { ...prev };
          for (const reqItem of fetchedPending) {
            if (next[reqItem.uid] === undefined) {
              next[reqItem.uid] = reqItem.suggestedEmployeeId || '';
            }
          }
          return next;
        });
        setRequestRoleSelection((prev) => {
          const next = { ...prev };
          for (const reqItem of fetchedPending) {
            if (!next[reqItem.uid]) {
              next[reqItem.uid] = 'RECEPTIONIST';
            }
          }
          return next;
        });

        if (fetchedUsers.length > 0) {
          const targetId = preferSelectId || selectedUserId;
          const match = fetchedUsers.find((u) => u.id === targetId) || fetchedUsers[0];
          loadDraftFromUser(match);
        } else {
          setSelectedUserId(null);
        }
      } catch (err: any) {
        setFeedback({
          type: 'error',
          text: err?.message || 'حدث خطأ أثناء تحميل بيانات المستخدمين',
        });
      } finally {
        setLoading(false);
      }
    },
    [loadDraftFromUser, selectedUserId]
  );

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((authUser) => {
      if (authUser) {
        fetchData();
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedUser = useMemo(
    () => usersList.find((u) => u.id === selectedUserId) || null,
    [usersList, selectedUserId]
  );

  const filteredUsers = useMemo(() => {
    const base = usersList.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !u.isActive) return false;
      if (statusFilter === 'INACTIVE' && u.isActive) return false;
      return true;
    });

    return filterAndRankByName(
      base,
      searchQuery,
      (u) => [u.fullName, u.systemSignature],
      (u) => [u.email, u.phone, u.department, u.jobTitle, getRoleMeta(u.role).label]
    );
  }, [usersList, searchQuery, roleFilter, statusFilter]);

  const stats = useMemo(() => {
    const total = usersList.length;
    const active = usersList.filter((u) => u.isActive).length;
    const admins = usersList.filter(
      (u) => u.role === 'SUPER_ADMIN' || u.role === 'MANAGER'
    ).length;
    const customized = usersList.filter((u) => u.hasCustomPermissions).length;
    return { total, active, admins, customized };
  }, [usersList]);

  const isTargetSuperAdminLocked =
    selectedUser?.role === 'SUPER_ADMIN' && currentUserRole !== 'SUPER_ADMIN';

  const isSuperAdminDraft = draftRole === 'SUPER_ADMIN';
  const matrixLocked = isSuperAdminDraft || isTargetSuperAdminLocked;

  const canEditRoleTemplates = useMemo(
    () => canManageUsers(dbUser?.role || currentUserRole, dbUser?.permissions, 'edit'),
    [dbUser?.role, dbUser?.permissions, currentUserRole]
  );

  const customizedTemplatesCount = useMemo(
    () => Object.values(roleTemplates).filter((t) => t?.isCustomized).length,
    [roleTemplates]
  );

  const getSubPerm = useCallback(
    (subKey: string): ModulePermission => {
      if (isSuperAdminDraft) return FULL_PERM;
      return draftPermissions.subModules?.[subKey] || EMPTY_PERM;
    },
    [draftPermissions.subModules, isSuperAdminDraft]
  );

  const getParentFlagState = useCallback(
    (
      mod: PermissionModule,
      flag: keyof ModulePermission
    ): 'all' | 'some' | 'none' => {
      if (isSuperAdminDraft) return 'all';
      if (mod.children.length === 0) {
        return draftPermissions.modules?.[mod.id]?.[flag] ? 'all' : 'none';
      }
      let enabledCount = 0;
      for (const sub of mod.children) {
        if (draftPermissions.subModules?.[sub.key]?.[flag]) {
          enabledCount++;
        }
      }
      if (enabledCount === 0) return 'none';
      if (enabledCount === mod.children.length) return 'all';
      return 'some';
    },
    [draftPermissions.modules, draftPermissions.subModules, isSuperAdminDraft]
  );

  // Recalculate parent module summary from its children
  const syncParentFromChildren = (
    mod: PermissionModule,
    nextSubModules: Record<string, ModulePermission>,
    nextModules: Record<string, ModulePermission>
  ) => {
    if (mod.children.length === 0) return;
    const agg: ModulePermission = {
      view: false,
      create: false,
      edit: false,
      delete: false,
    };
    for (const sub of mod.children) {
      const sp = nextSubModules[sub.key] || EMPTY_PERM;
      if (sp.view) agg.view = true;
      if (sp.create) agg.create = true;
      if (sp.edit) agg.edit = true;
      if (sp.delete) agg.delete = true;
    }
    nextModules[mod.id] = agg;
  };

  // Toggle flag on a parent module -> cascades to all its sub-modules
  const handleToggleParentFlag = (
    mod: PermissionModule,
    flag: keyof ModulePermission
  ) => {
    if (matrixLocked) return;
    setDraftPermissions((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };

      const curState = getParentFlagState(mod, flag);
      const nextVal = curState !== 'all';

      if (mod.children.length === 0) {
        const cur = nextModules[mod.id] || { ...EMPTY_PERM };
        const updated: ModulePermission = { ...cur, [flag]: nextVal };
        if (flag === 'view' && !nextVal) {
          updated.create = false;
          updated.edit = false;
          updated.delete = false;
        } else if (flag !== 'view' && nextVal) {
          updated.view = true;
        }
        nextModules[mod.id] = updated;
      } else {
        for (const sub of mod.children) {
          const cur = nextSubModules[sub.key] || { ...EMPTY_PERM };
          const updated: ModulePermission = { ...cur, [flag]: nextVal };
          if (flag === 'view' && !nextVal) {
            updated.create = false;
            updated.edit = false;
            updated.delete = false;
          } else if (flag !== 'view' && nextVal) {
            updated.view = true;
          }
          nextSubModules[sub.key] = updated;
        }
        syncParentFromChildren(mod, nextSubModules, nextModules);
      }

      const nextCritical =
        !nextSubModules['settings:users-roles']?.view
          ? { ...prev.critical, manageUsers: false }
          : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  // Toggle ALL 4 flags on a parent module & all its sub-modules
  const handleToggleEntireParent = (mod: PermissionModule) => {
    if (matrixLocked) return;
    setDraftPermissions((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };

      const allFlagsOn =
        getParentFlagState(mod, 'view') === 'all' &&
        getParentFlagState(mod, 'create') === 'all' &&
        getParentFlagState(mod, 'edit') === 'all' &&
        getParentFlagState(mod, 'delete') === 'all';

      const targetPerm: ModulePermission = allFlagsOn
        ? { ...EMPTY_PERM }
        : { ...FULL_PERM };

      nextModules[mod.id] = { ...targetPerm };
      for (const sub of mod.children) {
        nextSubModules[sub.key] = { ...targetPerm };
      }

      const nextCritical =
        !nextSubModules['settings:users-roles']?.view
          ? { ...prev.critical, manageUsers: false }
          : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  // Toggle single flag on a specific sub-module
  const handleToggleSubFlag = (
    mod: PermissionModule,
    subKey: string,
    flag: keyof ModulePermission
  ) => {
    if (matrixLocked) return;
    setDraftPermissions((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };

      const cur = nextSubModules[subKey] || { ...EMPTY_PERM };
      const nextVal = !cur[flag];
      const updated: ModulePermission = { ...cur, [flag]: nextVal };
      if (flag === 'view' && !nextVal) {
        updated.create = false;
        updated.edit = false;
        updated.delete = false;
      } else if (flag !== 'view' && nextVal) {
        updated.view = true;
      }

      nextSubModules[subKey] = updated;
      syncParentFromChildren(mod, nextSubModules, nextModules);

      const nextCritical =
        !nextSubModules['settings:users-roles']?.view
          ? { ...prev.critical, manageUsers: false }
          : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  // Toggle ALL 4 flags on a specific sub-module
  const handleToggleEntireSub = (mod: PermissionModule, subKey: string) => {
    if (matrixLocked) return;
    setDraftPermissions((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };
      const cur = nextSubModules[subKey] || EMPTY_PERM;
      const allOn = cur.view && cur.create && cur.edit && cur.delete;
      nextSubModules[subKey] = allOn ? { ...EMPTY_PERM } : { ...FULL_PERM };
      syncParentFromChildren(mod, nextSubModules, nextModules);
      const nextCritical =
        !nextSubModules['settings:users-roles']?.view
          ? { ...prev.critical, manageUsers: false }
          : prev.critical;
      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  const handleToggleCritical = (key: keyof CriticalCapabilities) => {
    if (matrixLocked) return;
    setDraftPermissions((prev) => ({
      ...prev,
      critical: {
        ...prev.critical,
        [key]: !prev.critical[key],
      },
    }));
    setIsDirty(true);
  };

  const handleRoleChange = (newRole: string) => {
    setDraftRole(newRole);
    const tplPerms = roleTemplates[newRole]?.permissions;
    setDraftPermissions(
      tplPerms
        ? JSON.parse(JSON.stringify(tplPerms))
        : getDefaultPermissionsForRole(newRole)
    );
    setIsDirty(true);
  };

  const applyQuickPreset = (preset: 'all' | 'view_only' | 'none' | 'role_default') => {
    if (matrixLocked) return;
    if (preset === 'role_default') {
      const tplPerms = roleTemplates[draftRole]?.permissions;
      setDraftPermissions(
        tplPerms
          ? JSON.parse(JSON.stringify(tplPerms))
          : getDefaultPermissionsForRole(draftRole)
      );
      setIsDirty(true);
      return;
    }

    const modules: Record<string, ModulePermission> = {};
    const subModules: Record<string, ModulePermission> = {};

    for (const mod of PERMISSION_MODULES) {
      let target: ModulePermission;
      if (preset === 'all') {
        target = { ...FULL_PERM };
      } else if (preset === 'view_only') {
        target = { view: true, create: false, edit: false, delete: false };
      } else {
        target = {
          view: mod.id === 'dashboard' || mod.id === 'workspace',
          create: false,
          edit: false,
          delete: false,
        };
      }
      modules[mod.id] = { ...target };
      for (const sub of mod.children) {
        subModules[sub.key] = { ...target };
      }
    }

    setDraftPermissions((prev) => ({
      modules,
      subModules,
      critical:
        preset === 'none'
          ? {
              manageUsers: false,
              createRefund: false,
              reopenSafe: false,
              viewFinancialTotals: false,
              deleteRecords: false,
              exportReports: false,
            }
          : prev.critical,
    }));
    setIsDirty(true);
  };

  const toggleExpandModule = (moduleId: string) => {
    setExpandedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const expandableModuleIds = useMemo(
    () => PERMISSION_MODULES.filter((m) => m.children.length > 0).map((m) => m.id),
    []
  );

  const allExpanded = useMemo(
    () =>
      expandableModuleIds.length > 0 &&
      expandableModuleIds.every((id) => Boolean(expandedModules[id])),
    [expandableModuleIds, expandedModules]
  );

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedModules({});
    } else {
      const next: Record<string, boolean> = {};
      for (const id of expandableModuleIds) {
        next[id] = true;
      }
      setExpandedModules(next);
    }
  };

  // Filter modules & sub-modules by matrixSearch
  const visibleMatrixModules = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) {
      return PERMISSION_MODULES.map((mod) => ({
        mod,
        matchingChildren: mod.children,
        forceExpand: false,
      }));
    }
    const result: {
      mod: PermissionModule;
      matchingChildren: PermissionModule['children'];
      forceExpand: boolean;
    }[] = [];

    for (const mod of PERMISSION_MODULES) {
      const parentMatches =
        mod.label.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q);
      const matchingChildren = mod.children.filter(
        (sub) =>
          sub.label.toLowerCase().includes(q) ||
          sub.description.toLowerCase().includes(q)
      );
      if (parentMatches || matchingChildren.length > 0) {
        result.push({
          mod,
          matchingChildren: parentMatches ? mod.children : matchingChildren,
          forceExpand: matchingChildren.length > 0,
        });
      }
    }
    return result;
  }, [matrixSearch]);

  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: selectedUser.id,
          role: draftRole,
          isActive: draftIsActive,
          systemSignature: draftSignature,
          permissions: draftPermissions,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ التعديلات');
      }

      const updated: ManagedUser = data.user;
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      loadDraftFromUser(updated);
      if (updated.id === currentUserId) {
        await refreshDbUser();
      }
      setFeedback({
        type: 'success',
        text: `تم حفظ بيانات وصلاحيات المستخدم "${updated.fullName}" بنجاح.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء حفظ الصلاحيات',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSaveSignature = async (valueOverride?: string) => {
    if (!selectedUser || isTargetSuperAdminLocked) return;
    const sigValue = valueOverride !== undefined ? valueOverride : draftSignature;
    setSavingSignature(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: selectedUser.id,
          systemSignature: sigValue,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ إمضاء الموظف');
      }
      const updated: ManagedUser = data.user;
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setDraftSignature(updated.systemSignature || '');
      if (updated.id === currentUserId) {
        await refreshDbUser();
      }
      setFeedback({
        type: 'success',
        text: updated.systemSignature
          ? `تم حفظ إمضاء الموظف "${updated.fullName}" في النظام باسم "${updated.systemSignature}".`
          : `تمت إعادة إمضاء الموظف "${updated.fullName}" لاستخدام الاسم الكامل الافتراضي.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء حفظ إمضاء الموظف',
      });
    } finally {
      setSavingSignature(false);
    }
  };

  const handleToggleRequireApproval = async () => {
    setTogglingApproval(true);
    setFeedback(null);
    const nextValue = !requireNewUserApproval;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'toggle_approval',
          requireNewUserApproval: nextValue,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحديث إعداد طلب الإذن');
      }
      setRequireNewUserApproval(Boolean(data.requireNewUserApproval));
      setFeedback({
        type: 'success',
        text: data.requireNewUserApproval
          ? 'تم تفعيل "طلب الإذن بدخول مستخدم جديد" — سيُطلب من مدير النظام الموافقة واقتراح ربط المستخدم بموظف موجود.'
          : 'تم إلغاء تفعيل "طلب الإذن بدخول مستخدم جديد" — سيعرض النظام قائمة الموظفين للمستخدم الجديد ليربط حسابه باسمه مباشرة.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تحديث إعداد دخول المستخدمين الجدد',
      });
    } finally {
      setTogglingApproval(false);
    }
  };

  const handleChangeLoginMethod = async (nextMode: LoginMethodMode) => {
    if (updatingLoginMethod || nextMode === loginMethod) return;
    setUpdatingLoginMethod(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'update_login_method',
          loginMethod: nextMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحديث طريقة تسجيل الدخول');
      }
      const savedMode: LoginMethodMode =
        data.loginMethod === 'GOOGLE_ONLY' ||
        data.loginMethod === 'LOCAL_ONLY' ||
        data.loginMethod === 'BOTH'
          ? data.loginMethod
          : nextMode;
      setLoginMethod(savedMode);

      const selectedLabel =
        LOGIN_METHOD_OPTIONS.find((opt) => opt.value === savedMode)?.label || savedMode;
      const sessionNote =
        (savedMode === 'GOOGLE_ONLY' && isLocalSession) ||
        (savedMode === 'LOCAL_ONLY' && !isLocalSession)
          ? ' سيُطبق الاختيار الجديد عند تسجيل الدخول في الجلسة القادمة.'
          : '';

      setFeedback({
        type: 'success',
        text: `تم تحديث طرق تسجيل الدخول إلى "${selectedLabel}" بنجاح.${sessionNote}`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تحديث طرق تسجيل الدخول',
      });
    } finally {
      setUpdatingLoginMethod(false);
    }
  };

  const handleApproveRequest = async (reqItem: PendingAccessRequestItem) => {
    setBusyId(`req:${reqItem.uid}`);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const selectedEmpId = (requestLinkSelection[reqItem.uid] || '').trim();
      const selectedRole = requestRoleSelection[reqItem.uid] || 'RECEPTIONIST';

      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'approve_request',
          uid: reqItem.uid,
          employeeId: selectedEmpId || undefined,
          role: selectedEmpId ? undefined : selectedRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر قبول طلب الدخول');
      }
      const approvedUser: ManagedUser | undefined = data.user;
      await fetchData(approvedUser?.id);
      setFeedback({
        type: 'success',
        text:
          data.mode === 'linked'
            ? `تم قبول دخول "${reqItem.displayName}" وربط حسابه بالموظف "${approvedUser?.fullName || ''}" بنجاح.`
            : `تم قبول دخول "${reqItem.displayName}" وإنشاء حساب مستخدم جديد له بنجاح.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء معالجة طلب الدخول',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (
    reqItem: PendingAccessRequestItem,
    remove = false
  ) => {
    setBusyId(`req:${reqItem.uid}`);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'reject_request',
          uid: reqItem.uid,
          remove,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحديث حالة الطلب');
      }
      await fetchData();
      setFeedback({
        type: 'success',
        text: remove
          ? `تمت إزالة طلب "${reqItem.displayName}" من القائمة.`
          : `تم رفض طلب دخول "${reqItem.displayName}".`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تنفيذ الإجراء على الطلب',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickToggleStatus = async (target: ManagedUser) => {
    setBusyId(target.id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: target.id,
          isActive: !target.isActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تغيير حالة الحساب');
      }
      const updated: ManagedUser = data.user;
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (selectedUserId === updated.id) {
        setDraftIsActive(updated.isActive);
      }
      setFeedback({
        type: 'success',
        text: updated.isActive
          ? `تم تفعيل حساب "${updated.fullName}".`
          : `تم تعطيل حساب "${updated.fullName}" وإيقاف دخوله للنظام.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تحديث حالة الحساب',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (target: ManagedUser) => {
    setBusyId(target.id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/settings/users-roles?id=${encodeURIComponent(target.id)}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حذف المستخدم');
      }
      setConfirmDeleteId(null);
      if (data.mode === 'deactivated') {
        setFeedback({
          type: 'success',
          text:
            data.message ||
            'تم تعطيل الحساب بدلاً من حذفه لارتباطه بسجلات سابقة في النظام.',
        });
        await fetchData(target.id);
      } else {
        setFeedback({
          type: 'success',
          text: `تم حذف حساب "${target.fullName}" بنجاح.`,
        });
        await fetchData();
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء حذف المستخدم',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openCreateModal = () => {
    setModalMode('create');
    setEditingUserId(null);
    setFormFullName('');
    setFormSystemSignature('');
    setFormUsername('');
    setFormPassword('');
    setFormEmail('');
    setFormPhone('');
    setFormDepartment(departments[0]?.name || '');
    setFormJobTitle('');
    setFormRole('RECEPTIONIST');
    setFormIsActive(true);
    setFeedback(null);
  };

  const openEditModal = (target: ManagedUser) => {
    setModalMode('edit');
    setEditingUserId(target.id);
    setFormFullName(target.fullName);
    setFormSystemSignature(target.systemSignature || '');
    setFormUsername(target.username || '');
    setFormPassword('');
    setFormEmail(target.email || '');
    setFormPhone(target.phone || '');
    setFormDepartment(target.department || '');
    setFormJobTitle(target.jobTitle || '');
    setFormRole(target.role);
    setFormIsActive(target.isActive);
    setFeedback(null);
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalSubmitting(true);
    setFeedback(null);

    try {
      const headers = await getAuthHeaders();
      if (modalMode === 'create') {
        const res = await fetch('/api/settings/users-roles', {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fullName: formFullName,
            systemSignature: formSystemSignature,
            username: formUsername || undefined,
            password: formPassword || undefined,
            email: formEmail || undefined,
            phone: formPhone,
            department: formDepartment,
            jobTitle: formJobTitle,
            role: formRole,
            isActive: formIsActive,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'تعذر إنشاء المستخدم');
        }
        const created: ManagedUser = data.user;
        setModalMode(null);
        await fetchData(created.id);
        setFeedback({
          type: 'success',
          text: `تم إنشاء حساب "${created.fullName}" بنجاح، ويمكنك الآن تخصيص صلاحياته التفصيلية أدناه.`,
        });
      } else if (modalMode === 'edit' && editingUserId) {
        const res = await fetch('/api/settings/users-roles', {
          method: 'PATCH',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: editingUserId,
            fullName: formFullName,
            systemSignature: formSystemSignature,
            username: formUsername,
            password: formPassword || undefined,
            email: formEmail,
            phone: formPhone,
            department: formDepartment,
            jobTitle: formJobTitle,
            role: formRole,
            isActive: formIsActive,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تحديث بيانات المستخدم');
        }
        const updated: ManagedUser = data.user;
        setModalMode(null);
        setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
        if (selectedUserId === updated.id) {
          loadDraftFromUser(updated);
        }
        if (updated.id === currentUserId) {
          await refreshDbUser();
        }
        setFeedback({
          type: 'success',
          text: `تم تحديث بيانات "${updated.fullName}" بنجاح.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر حفظ بيانات المستخدم',
      });
    } finally {
      setModalSubmitting(false);
    }
  };

  const enabledCounts = useMemo(() => {
    if (isSuperAdminDraft) {
      return {
        modules: PERMISSION_MODULES.length,
        subModules: TOTAL_SUB_MODULES_COUNT,
      };
    }
    const modules = PERMISSION_MODULES.filter((mod) =>
      mod.children.length > 0
        ? mod.children.some((sub) => Boolean(draftPermissions.subModules?.[sub.key]?.view))
        : Boolean(draftPermissions.modules?.[mod.id]?.view)
    ).length;

    const subModules = Object.values(draftPermissions.subModules || {}).filter(
      (p) => p?.view
    ).length;

    return { modules, subModules };
  }, [draftPermissions, isSuperAdminDraft]);

  if (accessDenied) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-black text-slate-900">صلاحية غير متوفرة</h1>
          <p className="text-xs text-slate-500 leading-relaxed">{accessDenied}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الإعدادات</span>
            <span aria-hidden="true">/</span>
            <span>المستخدمون والصلاحيات</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-[#0284c7]" />
            <span>المستخدمون والصلاحيات التفصيلية</span>
          </h1>
          <p className="text-sm text-slate-500">
            إدارة حسابات الموظفين وتحديد صلاحيات الوصول بدقة على مستوى كل قسم رئيسي وكل قسم فرعي
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={togglingApproval}
            onClick={handleToggleRequireApproval}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 border transition shadow-xs cursor-pointer disabled:opacity-60 ${
              requireNewUserApproval
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span
              className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                requireNewUserApproval
                  ? 'bg-amber-500 justify-start'
                  : 'bg-slate-300 justify-end'
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
            </span>
            <span>طلب الإذن بدخول مستخدم جديد</span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                requireNewUserApproval
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {requireNewUserApproval ? 'مفعّل' : 'غير مفعّل'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => fetchData()}
            disabled={loading}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            إضافة مستخدم جديد
          </button>
        </div>
      </div>

      {/* Login Methods Policy Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0 mt-0.5">
            <KeyRound className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-black text-slate-900">طرق تسجيل الدخول</h2>
            <p className="text-xs text-slate-500">
              {LOGIN_METHOD_OPTIONS.find((opt) => opt.value === loginMethod)?.description}
            </p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="طرق تسجيل الدخول"
          className="inline-grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl shrink-0"
        >
          {LOGIN_METHOD_OPTIONS.map((option) => {
            const isSelected = loginMethod === option.value;
            const Icon =
              option.value === 'GOOGLE_ONLY'
                ? Globe
                : option.value === 'LOCAL_ONLY'
                  ? KeyRound
                  : ShieldCheck;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={updatingLoginMethod || !canEditRoleTemplates}
                onClick={() => handleChangeLoginMethod(option.value)}
                className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap ${
                  isSelected
                    ? 'bg-[#0284c7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pending New-User Access Requests Panel */}
      {pendingRequests.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4.5 h-4.5 text-amber-700" />
              <h2 className="text-sm font-black text-slate-900">
                طلبات الإذن بدخول مستخدمين جدد
              </h2>
              <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-amber-600 text-white">
                {pendingRequests.filter((r) => r.status === 'PENDING').length} بانتظار القرار
              </span>
            </div>
            <span className="text-[11px] font-semibold text-amber-800">
              يمكنك ربط كل طلب بموظف موجود أو قبوله كمستخدم جديد
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {pendingRequests.map((reqItem) => {
              const isBusy = busyId === `req:${reqItem.uid}`;
              const selectedEmpId = requestLinkSelection[reqItem.uid] ?? '';
              const selectedRole = requestRoleSelection[reqItem.uid] || 'RECEPTIONIST';

              return (
                <div key={reqItem.uid} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {reqItem.displayName}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            reqItem.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {reqItem.status === 'REJECTED' ? 'مرفوض' : 'بانتظار الموافقة'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Mail className="w-3.5 h-3.5" />
                          {reqItem.email}
                        </span>
                        <span>
                          تاريخ الطلب:{' '}
                          {new Date(reqItem.requestedAt).toLocaleString('ar-EG', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Smart Employee Link Suggestions */}
                  {reqItem.suggestedEmployees.length > 0 && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-black text-emerald-900 inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                        اقتراح ربط بموظف موجود:
                      </span>
                      {reqItem.suggestedEmployees.map((sug) => {
                        const activeSug = selectedEmpId === sug.id;
                        return (
                          <button
                            key={sug.id}
                            type="button"
                            onClick={() =>
                              setRequestLinkSelection((prev) => ({
                                ...prev,
                                [reqItem.uid]: sug.id,
                              }))
                            }
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                              activeSug
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {sug.fullName}
                            {sug.department ? ` (${sug.department})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Link Employee Selector + Role Fallback + Action Buttons */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
                    <div className="lg:col-span-5">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        ربط الحساب بموظف مسجل في النظام
                      </label>
                      <select
                        value={selectedEmpId}
                        onChange={(e) =>
                          setRequestLinkSelection((prev) => ({
                            ...prev,
                            [reqItem.uid]: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="">
                          — إنشاء كمستخدم جديد (بدون ربط بموظف سابق) —
                        </option>
                        {unlinkedEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName}
                            {emp.department ? ` — ${emp.department}` : ''}
                            {emp.jobTitle ? ` (${emp.jobTitle})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {!selectedEmpId && (
                      <div className="lg:col-span-3">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          الدور الوظيفي للمستخدم الجديد
                        </label>
                        <select
                          value={selectedRole}
                          onChange={(e) =>
                            setRequestRoleSelection((prev) => ({
                              ...prev,
                              [reqItem.uid]: e.target.value,
                            }))
                          }
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                        >
                          {ROLE_DEFINITIONS.map((r) => (
                            <option
                              key={r.id}
                              value={r.id}
                              disabled={
                                r.id === 'SUPER_ADMIN' &&
                                currentUserRole !== 'SUPER_ADMIN'
                              }
                            >
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div
                      className={`${
                        selectedEmpId ? 'lg:col-span-7' : 'lg:col-span-4'
                      } flex flex-wrap items-center gap-2`}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApproveRequest(reqItem)}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        {isBusy
                          ? 'جاري التنفيذ...'
                          : selectedEmpId
                            ? 'موافقة وربط بالموظف'
                            : 'موافقة وإنشاء مستخدم'}
                      </button>

                      {reqItem.status !== 'REJECTED' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRejectRequest(reqItem, false)}
                          className="bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-60"
                        >
                          رفض الطلب
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRejectRequest(reqItem, true)}
                          className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-60"
                        >
                          إزالة من القائمة
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main View Switcher: Individual Users vs Global Job-Role Templates */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200 inline-flex flex-wrap items-center gap-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'users'
              ? 'bg-[#0284c7] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>المستخدمون والصلاحيات الفردية</span>
          <span
            className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
              activeTab === 'users'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {usersList.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'roles'
              ? 'bg-[#0284c7] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>صلاحيات الأدوار الوظيفية (إجمالاً)</span>
          {customizedTemplatesCount > 0 && (
            <span
              className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums ${
                activeTab === 'roles'
                  ? 'bg-amber-400 text-slate-900'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {customizedTemplatesCount} معدّل
            </span>
          )}
        </button>
      </div>

      {activeTab === 'roles' ? (
        <RoleTemplatesEditor
          roleTemplates={roleTemplates}
          safes={safesList}
          canEdit={canEditRoleTemplates}
          onSaved={async ({ roleTemplates: nextTemplates, message }) => {
            setRoleTemplates(nextTemplates);
            setFeedback({ type: 'success', text: message });
            await fetchData(selectedUserId || undefined);
            await refreshDbUser();
          }}
          onError={(msg) => setFeedback({ type: 'error', text: msg })}
        />
      ) : (
        <>
      {/* Main Workspace: Users List + Expandable Sub-Section Permissions Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Users Directory Column */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-slate-900">
                قائمة المستخدمين
              </h2>
              <span className="text-[11px] font-semibold text-slate-400">
                اختر مستخدماً
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم، البريد، القسم..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7] focus:bg-white transition"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-700"
              >
                <option value="ALL">كل الأدوار</option>
                {ROLE_DEFINITIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')
                }
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-700"
              >
                <option value="ALL">كل الحالات</option>
                <option value="ACTIVE">نشط</option>
                <option value="INACTIVE">معطّل</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-xs font-bold text-slate-400">
              جاري تحميل المستخدمين...
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400 space-y-2">
              <Users className="w-8 h-8 mx-auto text-slate-300" />
              <p>لا يوجد مستخدمون مطابقون للبحث.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[760px] overflow-y-auto">
              {filteredUsers.map((u) => {
                const roleMeta = getRoleMeta(u.role);
                const isSelected = u.id === selectedUserId;
                const isMe = u.id === currentUserId;
                return (
                  <div
                    key={u.id}
                    onClick={() => loadDraftFromUser(u)}
                    className={`p-3.5 cursor-pointer transition ${
                      isSelected
                        ? 'bg-sky-50/70 border-r-4 border-r-[#0284c7]'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                            u.isActive
                              ? 'bg-[#0284c7] text-white'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          {(u.fullName || 'م')[0]}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-black text-xs text-slate-900 truncate">
                              {u.fullName}
                            </span>
                            {isMe && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                                أنت
                              </span>
                            )}
                            {!u.isActive && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                معطّل
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 truncate">
                            {u.email || u.department || '—'}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${roleMeta.badgeClass}`}
                            >
                              {roleMeta.label}
                            </span>
                            {u.uid ? (
                              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                مرتبط بـ Google
                              </span>
                            ) : u.hasLoggedIn || isMe ? (
                              <span className="text-[10px] font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                                دخول محلي مفعّل
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                بانتظار أول دخول
                              </span>
                            )}
                            {u.systemSignature && (
                              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                                <PenLine className="w-2.5 h-2.5" />
                                {u.systemSignature}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          title="تعديل البيانات الأساسية"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0284c7] hover:bg-sky-50 transition"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {!isMe && (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => handleQuickToggleStatus(u)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                              u.isActive
                                ? 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {u.isActive ? 'تعطيل' : 'تفعيل'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Granular Permissions Matrix Editor Column */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {!selectedUser ? (
            <div className="p-12 text-center text-sm text-slate-400">
              اختر مستخدماً من القائمة لعرض وتعديل صلاحياته التفصيلية.
            </div>
          ) : (
            <div>
              {/* Selected User Bar */}
              <div className="p-5 border-b border-slate-100 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-slate-900">
                        {selectedUser.fullName}
                      </h2>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${
                          getRoleMeta(draftRole).badgeClass
                        }`}
                      >
                        {getRoleMeta(draftRole).label}
                      </span>
                      {selectedUser.systemSignature && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md border bg-indigo-50 text-indigo-700 border-indigo-200 inline-flex items-center gap-1">
                          <PenLine className="w-3 h-3" />
                          إمضاء النظام: {selectedUser.systemSignature}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      {selectedUser.email && (
                        <span className="flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5" /> {selectedUser.email}
                        </span>
                      )}
                      {selectedUser.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5" /> {selectedUser.phone}
                        </span>
                      )}
                      {selectedUser.department && (
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5" /> {selectedUser.department}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedUser.id !== currentUserId &&
                      (currentUserRole === 'SUPER_ADMIN' ||
                        (selectedUser.role !== 'SUPER_ADMIN' &&
                          dbUser &&
                          canManageUsers(dbUser.role, dbUser.permissions, 'delete'))) && (
                        <>
                          {confirmDeleteId === selectedUser.id ? (
                            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
                              <span className="text-[11px] font-bold text-rose-800">
                                تأكيد الحذف؟
                              </span>
                              <button
                                type="button"
                                disabled={busyId === selectedUser.id}
                                onClick={() => handleDeleteUser(selectedUser)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700"
                              >
                                نعم
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-white text-slate-600 border border-slate-200 text-[11px] font-bold"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(selectedUser.id)}
                              className="px-3 py-2 rounded-xl border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 text-xs font-bold flex items-center gap-1 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          )}
                        </>
                      )}

                    <button
                      type="button"
                      disabled={saving || !isDirty || isTargetSuperAdminLocked}
                      onClick={handleSavePermissions}
                      className="bg-[#0284c7] hover:bg-[#0369a1] disabled:bg-slate-200 disabled:text-slate-400 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-sm"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'جاري الحفظ...' : 'حفظ الصلاحيات'}
                    </button>
                  </div>
                </div>

                {/* Role & Status Controls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      الدور الوظيفي (Role)
                    </label>
                    <select
                      value={draftRole}
                      disabled={isTargetSuperAdminLocked}
                      onChange={(e) => handleRoleChange(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 disabled:opacity-60"
                    >
                      {ROLE_DEFINITIONS.map((r) => (
                        <option
                          key={r.id}
                          value={r.id}
                          disabled={
                            r.id === 'SUPER_ADMIN' && currentUserRole !== 'SUPER_ADMIN'
                          }
                        >
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {getRoleMeta(draftRole).description}
                    </p>
                  </div>

                  <div className="flex flex-col justify-between">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        حالة تفعيل الحساب
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            isTargetSuperAdminLocked ||
                            selectedUser.id === currentUserId
                          }
                          onClick={() => {
                            setDraftIsActive(true);
                            setIsDirty(true);
                          }}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                            draftIsActive
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          } disabled:opacity-60`}
                        >
                          نشط (مسموح بالدخول)
                        </button>
                        <button
                          type="button"
                          disabled={
                            isTargetSuperAdminLocked ||
                            selectedUser.id === currentUserId
                          }
                          onClick={() => {
                            setDraftIsActive(false);
                            setIsDirty(true);
                          }}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                            !draftIsActive
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          } disabled:opacity-60`}
                        >
                          معطّل (موقوف)
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2 flex flex-wrap items-center gap-2">
                      <span>
                        الأقسام الرئيسية:{' '}
                        <strong className="text-slate-800 tabular-nums">
                          {enabledCounts.modules} / {PERMISSION_MODULES.length}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        الأقسام الفرعية:{' '}
                        <strong className="text-[#0284c7] tabular-nums">
                          {enabledCounts.subModules} / {TOTAL_SUB_MODULES_COUNT}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* System Signature (Short Display Name) Selector */}
                  <div className="md:col-span-2 pt-3 border-t border-slate-200/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-black text-slate-700 flex items-center gap-1.5">
                        <PenLine className="w-3.5 h-3.5 text-[#0284c7]" />
                        <span>إمضاء الموظف في النظام (الاسم المختصر)</span>
                      </label>
                      <span className="text-[11px] text-slate-500">
                        الاسم الظاهر في الإيصالات والسجلات:{' '}
                        <strong className="text-indigo-700">
                          {draftSignature.trim() || selectedUser.fullName}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        maxLength={MAX_SYSTEM_SIGNATURE_LENGTH}
                        disabled={isTargetSuperAdminLocked || savingSignature}
                        value={draftSignature}
                        onChange={(e) => {
                          setDraftSignature(e.target.value);
                          setIsDirty(true);
                        }}
                        placeholder="اكتب اسماً مختصراً (مثال: سارة م. أو أ. سارة) أو اختر من الاقتراحات أدناه"
                        className="flex-1 min-w-[200px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0284c7] disabled:opacity-60"
                      />
                      {draftSignature.trim() !== (selectedUser.systemSignature || '').trim() && (
                        <button
                          type="button"
                          disabled={isTargetSuperAdminLocked || savingSignature}
                          onClick={() => handleQuickSaveSignature()}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black inline-flex items-center gap-1.5 transition shadow-xs disabled:opacity-60 cursor-pointer shrink-0"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingSignature ? 'جاري الحفظ...' : 'حفظ الإمضاء'}
                        </button>
                      )}
                      {draftSignature.trim() && (
                        <button
                          type="button"
                          disabled={isTargetSuperAdminLocked || savingSignature}
                          onClick={() => {
                            setDraftSignature('');
                            setIsDirty(true);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold transition disabled:opacity-60 cursor-pointer shrink-0"
                        >
                          الاسم الكامل
                        </button>
                      )}
                    </div>

                    {(() => {
                      const suggestions = generateSignatureSuggestions(selectedUser.fullName);
                      if (suggestions.length === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-500">
                            اختيار سريع:
                          </span>
                          {suggestions.map((sug) => {
                            const active = draftSignature.trim() === sug;
                            return (
                              <button
                                key={sug}
                                type="button"
                                disabled={isTargetSuperAdminLocked || savingSignature}
                                onClick={() => {
                                  setDraftSignature(sug);
                                  setIsDirty(true);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer disabled:opacity-60 ${
                                  active
                                    ? 'bg-[#0284c7] text-white border-[#0284c7]'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7]'
                                }`}
                              >
                                {sug}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Super Admin notice OR Quick Presets */}
                {isSuperAdminDraft ? (
                  <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 text-xs text-sky-900 font-bold flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#0284c7] shrink-0" />
                    <span>
                      حساب «مدير النظام العام» يمتلك صلاحيات كاملة تلقائياً على جميع الأقسام الرئيسية والفرعية ولا يمكن تقييده.
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-700">
                      تخصيص سريع للمصفوفة:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyQuickPreset('role_default')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        القالب الافتراضي للدور
                      </button>
                      <button
                        type="button"
                        onClick={() => applyQuickPreset('all')}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-[11px] font-bold"
                      >
                        منح الكل
                      </button>
                      <button
                        type="button"
                        onClick={() => applyQuickPreset('view_only')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold"
                      >
                        عرض فقط
                      </button>
                      <button
                        type="button"
                        onClick={() => applyQuickPreset('none')}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold"
                      >
                        إلغاء الكل
                      </button>
                    </div>
                  </div>
                )}

                {/* Matrix Search + Expand/Collapse All Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={matrixSearch}
                      onChange={(e) => setMatrixSearch(e.target.value)}
                      placeholder="ابحث في الأقسام الرئيسية والفرعية (مثال: الرواتب، الخزائن، المهام الوظيفية)..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-8 py-2 text-xs focus:outline-none focus:border-[#0284c7] focus:bg-white transition"
                    />
                    {matrixSearch && (
                      <button
                        type="button"
                        onClick={() => setMatrixSearch('')}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition shrink-0"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5 text-[#0284c7]" />
                    {allExpanded ? 'طي جميع الأقسام الفرعية' : 'توسيع جميع الأقسام الفرعية'}
                  </button>
                </div>
              </div>

              {/* Screen / Module + Sub-Module Permissions Matrix Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-black">القسم الرئيسي والأقسام الفرعية</th>
                      <th className="py-3 px-2 text-center font-black w-14">عرض</th>
                      <th className="py-3 px-2 text-center font-black w-14">إضافة</th>
                      <th className="py-3 px-2 text-center font-black w-14">تعديل</th>
                      <th className="py-3 px-2 text-center font-black w-14">حذف</th>
                      <th className="py-3 px-3 text-center font-black w-20">الكل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleMatrixModules.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          لا توجد أقسام رئيسية أو فرعية مطابقة لـ «{matrixSearch}».
                        </td>
                      </tr>
                    ) : (
                      visibleMatrixModules.map(({ mod, matchingChildren, forceExpand }) => {
                        const hasChildren = mod.children.length > 0;
                        const isExpanded =
                          hasChildren && (forceExpand || Boolean(expandedModules[mod.id]));

                        const enabledSubCount = isSuperAdminDraft
                          ? mod.children.length
                          : mod.children.filter(
                              (sub) => Boolean(draftPermissions.subModules?.[sub.key]?.view)
                            ).length;

                        const allParentFlagsOn =
                          getParentFlagState(mod, 'view') === 'all' &&
                          getParentFlagState(mod, 'create') === 'all' &&
                          getParentFlagState(mod, 'edit') === 'all' &&
                          getParentFlagState(mod, 'delete') === 'all';

                        return (
                          <React.Fragment key={mod.id}>
                            {/* Parent Module Row */}
                            <tr
                              className={`transition ${
                                isExpanded ? 'bg-sky-50/40' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-start gap-2">
                                  {hasChildren ? (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpandModule(mod.id)}
                                      className="mt-0.5 p-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-[#0284c7] transition shrink-0"
                                      title={
                                        isExpanded
                                          ? 'إخفاء الأقسام الفرعية'
                                          : 'عرض الأقسام الفرعية'
                                      }
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronLeft className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  ) : (
                                    <span className="w-6 shrink-0" />
                                  )}

                                  <div
                                    onClick={() =>
                                      hasChildren && toggleExpandModule(mod.id)
                                    }
                                    className={hasChildren ? 'cursor-pointer flex-1 min-w-0' : 'flex-1 min-w-0'}
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-black text-slate-900">
                                        {mod.number !== '0' ? `${mod.number}. ` : ''}
                                        {mod.label}
                                      </span>
                                      {hasChildren && (
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                                            enabledSubCount === mod.children.length
                                              ? 'bg-emerald-50 text-emerald-700'
                                              : enabledSubCount > 0
                                              ? 'bg-amber-50 text-amber-800'
                                              : 'bg-slate-100 text-slate-500'
                                          }`}
                                        >
                                          {enabledSubCount} / {mod.children.length} فرعي
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-400 truncate max-w-[300px] mt-0.5">
                                      {mod.description}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {(['view', 'create', 'edit', 'delete'] as const).map((flag) => {
                                const state = getParentFlagState(mod, flag);
                                return (
                                  <td key={flag} className="py-3 px-2 text-center">
                                    <button
                                      type="button"
                                      disabled={matrixLocked}
                                      onClick={() => handleToggleParentFlag(mod, flag)}
                                      aria-label={`${mod.label} - ${flag}`}
                                      className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition ${
                                        state === 'all'
                                          ? 'bg-[#0284c7] border-[#0284c7] text-white'
                                          : state === 'some'
                                          ? 'bg-sky-100 border-[#0284c7] text-[#0284c7]'
                                          : 'bg-white border-slate-300 text-transparent hover:border-[#0284c7]'
                                      } disabled:opacity-60`}
                                    >
                                      {state === 'some' ? (
                                        <Minus className="w-3.5 h-3.5 stroke-[3]" />
                                      ) : (
                                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      )}
                                    </button>
                                  </td>
                                );
                              })}

                              <td className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  disabled={matrixLocked}
                                  onClick={() => handleToggleEntireParent(mod)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                                    allParentFlagsOn
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                                  } disabled:opacity-60`}
                                >
                                  {allParentFlagsOn ? 'كامل' : 'تحديد'}
                                </button>
                              </td>
                            </tr>

                            {/* Expanded Sub-Module Rows */}
                            {isExpanded &&
                              matchingChildren.map((sub) => {
                                const sp = getSubPerm(sub.key);
                                const subAllOn =
                                  sp.view && sp.create && sp.edit && sp.delete;

                                return (
                                  <tr
                                    key={sub.key}
                                    className="bg-slate-50/70 hover:bg-sky-50/30 transition"
                                  >
                                    <td className="py-2.5 pr-11 pl-4">
                                      <div className="flex items-start gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-1.5 shrink-0" />
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-700 text-xs">
                                            {sub.label}
                                          </div>
                                          {sub.description && (
                                            <div className="text-[10px] text-slate-400 truncate max-w-[280px]">
                                              {sub.description}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </td>

                                    {(['view', 'create', 'edit', 'delete'] as const).map(
                                      (flag) => (
                                        <td key={flag} className="py-2.5 px-2 text-center">
                                          <button
                                            type="button"
                                            disabled={matrixLocked}
                                            onClick={() =>
                                              handleToggleSubFlag(mod, sub.key, flag)
                                            }
                                            aria-label={`${sub.label} - ${flag}`}
                                            className={`w-5 h-5 rounded border inline-flex items-center justify-center transition ${
                                              sp[flag]
                                                ? 'bg-[#0284c7] border-[#0284c7] text-white'
                                                : 'bg-white border-slate-300 text-transparent hover:border-[#0284c7]'
                                            } disabled:opacity-60`}
                                          >
                                            <Check className="w-3 h-3 stroke-[3]" />
                                          </button>
                                        </td>
                                      )
                                    )}

                                    <td className="py-2.5 px-3 text-center">
                                      <button
                                        type="button"
                                        disabled={matrixLocked}
                                        onClick={() =>
                                          handleToggleEntireSub(mod, sub.key)
                                        }
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                                          subAllOn
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100'
                                        } disabled:opacity-60`}
                                      >
                                        {subAllOn ? 'كامل' : 'الكل'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Per-Safe Permissions */}
              <SafePermissionsPanel
                safes={safesList}
                permissions={draftPermissions}
                locked={matrixLocked}
                isSuperAdmin={isSuperAdminDraft}
                onChange={(nextPermissions) => {
                  setDraftPermissions(nextPermissions);
                  setIsDirty(true);
                }}
              />

              {/* Critical Security Capabilities */}
              <div className="p-5 border-t border-slate-200 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-[#0284c7]" />
                    الصلاحيات الحساسة والرقابية
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    تُطبق على مستوى الخادم والعمليات المالية
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {CRITICAL_CAPABILITY_META.map((cap) => {
                    const enabled = isSuperAdminDraft
                      ? true
                      : Boolean(draftPermissions.critical[cap.key]);

                    return (
                      <button
                        key={cap.key}
                        type="button"
                        disabled={matrixLocked}
                        onClick={() => handleToggleCritical(cap.key)}
                        className={`text-right p-3 rounded-xl border transition flex items-start justify-between gap-3 ${
                          enabled
                            ? 'bg-white border-sky-300 shadow-xs'
                            : 'bg-white/70 border-slate-200 hover:border-slate-300'
                        } disabled:opacity-70`}
                      >
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-slate-800">
                            {cap.label}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-snug">
                            {cap.description}
                          </div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                            enabled
                              ? 'bg-[#0284c7] border-[#0284c7] text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Save Footer when dirty */}
              {isDirty && !isTargetSuperAdminLocked && (
                <div className="px-5 py-3.5 bg-sky-50 border-t border-sky-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-sky-900">
                    لديك تعديلات غير محفوظة على صلاحيات «{selectedUser.fullName}».
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => loadDraftFromUser(selectedUser)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                    >
                      تراجع
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSavePermissions}
                      className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black flex items-center gap-1.5 shadow-sm"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'جاري الحفظ...' : 'حفظ التغييرات الآن'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* Add / Edit User Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setModalMode(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                {modalMode === 'create' ? (
                  <>
                    <UserPlus className="w-5 h-5 text-[#0284c7]" />
                    إضافة مستخدم جديد للنظام
                  </>
                ) : (
                  <>
                    <Pencil className="w-5 h-5 text-[#0284c7]" />
                    تعديل بيانات المستخدم
                  </>
                )}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleModalSubmit}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="p-5 sm:p-6 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الاسم الكامل *
                  </label>
                  <input
                    type="text"
                    required
                    value={formFullName}
                    onChange={(e) => setFormFullName(e.target.value)}
                    placeholder="مثال: سارة محمود أحمد"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    إمضاء الموظف في النظام (اسم مختصر - اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={MAX_SYSTEM_SIGNATURE_LENGTH}
                    value={formSystemSignature}
                    onChange={(e) => setFormSystemSignature(e.target.value)}
                    placeholder="مثال: سارة م. أو أ. سارة (يظهر في الإيصالات وسجلات النظام)"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                  {(() => {
                    const modalSuggestions = generateSignatureSuggestions(formFullName);
                    if (modalSuggestions.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-bold text-slate-500">
                          اقتراحات:
                        </span>
                        {modalSuggestions.map((sug) => {
                          const active = formSystemSignature.trim() === sug;
                          return (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => setFormSystemSignature(sug)}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                                active
                                  ? 'bg-[#0284c7] text-white border-[#0284c7]'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7]'
                              }`}
                            >
                              {sug}
                            </button>
                          );
                        })}
                        {formSystemSignature.trim() && (
                          <button
                            type="button"
                            onClick={() => setFormSystemSignature('')}
                            className="px-2 py-0.5 rounded-md text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                          >
                            مسح
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    البريد الإلكتروني (لحساب Google أو الدخول المحلي)
                  </label>
                  <input
                    type="email"
                    required={!formUsername.trim()}
                    dir="ltr"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="name@clinic.local"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    اسم المستخدم المحلي (للشبكة الداخلية)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="reception1"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-left font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {modalMode === 'create'
                      ? 'كلمة المرور المحلية (8 أحرف+)'
                      : 'تغيير كلمة المرور المحلية (اختياري)'}
                  </label>
                  <input
                    type="password"
                    minLength={formPassword ? 8 : undefined}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={
                      modalMode === 'edit' ? 'اتركه فارغاً للإبقاء على الحالية' : '••••••••'
                    }
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    رقم الهاتف
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="01xxxxxxxxx"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الدور الوظيفي *
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    {ROLE_DEFINITIONS.map((r) => (
                      <option
                        key={r.id}
                        value={r.id}
                        disabled={
                          r.id === 'SUPER_ADMIN' && currentUserRole !== 'SUPER_ADMIN'
                        }
                      >
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    القسم
                  </label>
                  {departments.length > 0 ? (
                    <select
                      value={formDepartment}
                      onChange={(e) => setFormDepartment(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">بدون قسم محدد</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={formDepartment}
                      onChange={(e) => setFormDepartment(e.target.value)}
                      placeholder="الاستقبال / الحسابات..."
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    المسمى الوظيفي
                  </label>
                  <input
                    type="text"
                    value={formJobTitle}
                    onChange={(e) => setFormJobTitle(e.target.value)}
                    placeholder="مثال: مشرف استقبال"
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600">
                <strong className="text-slate-800">{getRoleMeta(formRole).label}:</strong>{' '}
                {getRoleMeta(formRole).description}
              </div>
              </div>

              <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-white flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black flex items-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {modalSubmitting
                    ? 'جاري الحفظ...'
                    : modalMode === 'create'
                    ? 'إنشاء الحساب'
                    : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
