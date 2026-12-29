'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  CRITICAL_CAPABILITY_META,
  PERMISSION_MODULES,
  ROLE_DEFINITIONS,
  TOTAL_SUB_MODULES_COUNT,
  type CriticalCapabilities,
  type ModulePermission,
  type PermissionModule,
  type UserPermissions,
  getDefaultPermissionsForRole,
  getRoleMeta,
} from '@/lib/permissions';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronsUpDown,
  Layers,
  Lock,
  Minus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Users,
  X,
} from 'lucide-react';

import SafePermissionsPanel, {
  type SafePermissionOption,
} from '@/components/settings/SafePermissionsPanel';

export interface RoleTemplateDto {
  role: string;
  permissions: UserPermissions;
  isCustomized: boolean;
  updatedAt: string | null;
  userCount: number;
}

interface RoleTemplatesEditorProps {
  roleTemplates: Record<string, RoleTemplateDto>;
  safes?: SafePermissionOption[];
  canEdit: boolean;
  onSaved: (payload: {
    roleTemplates: Record<string, RoleTemplateDto>;
    message: string;
  }) => Promise<void> | void;
  onError: (message: string) => void;
}

type ApplyMode = 'all' | 'non_custom' | 'new_only';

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

const EDITABLE_ROLES = ROLE_DEFINITIONS.filter((r) => r.id !== 'SUPER_ADMIN');

function clonePermissions(perms: UserPermissions): UserPermissions {
  return JSON.parse(JSON.stringify(perms));
}

function syncParentFromChildren(
  mod: PermissionModule,
  subModules: Record<string, ModulePermission>,
  modules: Record<string, ModulePermission>
) {
  if (mod.children.length === 0) return;
  let anyView = false;
  let anyCreate = false;
  let anyEdit = false;
  let anyDelete = false;
  for (const sub of mod.children) {
    const p = subModules[sub.key];
    if (p?.view) anyView = true;
    if (p?.create) anyCreate = true;
    if (p?.edit) anyEdit = true;
    if (p?.delete) anyDelete = true;
  }
  modules[mod.id] = {
    view: anyView,
    create: anyCreate,
    edit: anyEdit,
    delete: anyDelete,
  };
}

export default function RoleTemplatesEditor({
  roleTemplates,
  safes = [],
  canEdit,
  onSaved,
  onError,
}: RoleTemplatesEditorProps) {
  const [selectedRole, setSelectedRole] = useState<string>(EDITABLE_ROLES[0]?.id || 'MANAGER');
  const [draft, setDraft] = useState<UserPermissions>(() =>
    clonePermissions(
      roleTemplates[EDITABLE_ROLES[0]?.id || 'MANAGER']?.permissions ||
        getDefaultPermissionsForRole(EDITABLE_ROLES[0]?.id || 'MANAGER')
    )
  );
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [applyMode, setApplyMode] = useState<ApplyMode>('all');
  const [saving, setSaving] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [matrixSearch, setMatrixSearch] = useState<string>('');

  const activeTemplate = roleTemplates[selectedRole];
  const activeRoleMeta = useMemo(() => getRoleMeta(selectedRole), [selectedRole]);

  // Keep draft synced when switching roles or when server templates refresh (if not dirty)
  useEffect(() => {
    const source =
      roleTemplates[selectedRole]?.permissions || getDefaultPermissionsForRole(selectedRole);
    setDraft(clonePermissions(source));
    setIsDirty(false);
    setConfirmReset(false);
  }, [selectedRole, roleTemplates]);

  const handleSelectRole = (roleId: string) => {
    if (roleId === selectedRole) return;
    setSelectedRole(roleId);
  };

  const getModuleActionState = (
    mod: PermissionModule,
    action: keyof ModulePermission
  ): 'all' | 'some' | 'none' => {
    if (mod.children.length === 0) {
      return draft.modules[mod.id]?.[action] ? 'all' : 'none';
    }
    let count = 0;
    for (const sub of mod.children) {
      if (draft.subModules[sub.key]?.[action]) count++;
    }
    if (count === 0) return 'none';
    if (count === mod.children.length) return 'all';
    return 'some';
  };

  const handleToggleModuleAction = (mod: PermissionModule, action: keyof ModulePermission) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };

      const currentState = getModuleActionState(mod, action);
      const targetVal = currentState !== 'all';

      if (mod.children.length === 0) {
        const cur = nextModules[mod.id] || EMPTY_PERM;
        const next: ModulePermission = { ...cur, [action]: targetVal };
        if (action === 'view' && !targetVal) {
          next.create = false;
          next.edit = false;
          next.delete = false;
        } else if (action !== 'view' && targetVal) {
          next.view = true;
        }
        nextModules[mod.id] = next;
      } else {
        for (const sub of mod.children) {
          const cur = nextSubModules[sub.key] || EMPTY_PERM;
          const next: ModulePermission = { ...cur, [action]: targetVal };
          if (action === 'view' && !targetVal) {
            next.create = false;
            next.edit = false;
            next.delete = false;
          } else if (action !== 'view' && targetVal) {
            next.view = true;
          }
          nextSubModules[sub.key] = next;
        }
        syncParentFromChildren(mod, nextSubModules, nextModules);
      }

      const nextCritical = !nextSubModules['settings:users-roles']?.view
        ? { ...prev.critical, manageUsers: false }
        : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  const handleToggleModuleAll = (mod: PermissionModule) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };

      const allEnabled =
        mod.children.length > 0
          ? mod.children.every((sub) => {
              const p = prev.subModules[sub.key];
              return Boolean(p?.view && p?.create && p?.edit && p?.delete);
            })
          : Boolean(
              prev.modules[mod.id]?.view &&
                prev.modules[mod.id]?.create &&
                prev.modules[mod.id]?.edit &&
                prev.modules[mod.id]?.delete
            );

      const target = allEnabled ? { ...EMPTY_PERM } : { ...FULL_PERM };
      nextModules[mod.id] = { ...target };
      for (const sub of mod.children) {
        nextSubModules[sub.key] = { ...target };
      }

      const nextCritical = !nextSubModules['settings:users-roles']?.view
        ? { ...prev.critical, manageUsers: false }
        : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  const handleToggleSubAction = (
    mod: PermissionModule,
    subKey: string,
    action: keyof ModulePermission
  ) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };
      const cur = nextSubModules[subKey] || EMPTY_PERM;
      const nextVal = !cur[action];
      const next: ModulePermission = { ...cur, [action]: nextVal };

      if (action === 'view' && !nextVal) {
        next.create = false;
        next.edit = false;
        next.delete = false;
      } else if (action !== 'view' && nextVal) {
        next.view = true;
      }

      nextSubModules[subKey] = next;
      syncParentFromChildren(mod, nextSubModules, nextModules);

      const nextCritical = !nextSubModules['settings:users-roles']?.view
        ? { ...prev.critical, manageUsers: false }
        : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  const handleToggleSubAll = (mod: PermissionModule, subKey: string) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextModules = { ...prev.modules };
      const nextSubModules = { ...prev.subModules };
      const cur = nextSubModules[subKey] || EMPTY_PERM;
      const allOn = cur.view && cur.create && cur.edit && cur.delete;
      nextSubModules[subKey] = allOn ? { ...EMPTY_PERM } : { ...FULL_PERM };
      syncParentFromChildren(mod, nextSubModules, nextModules);

      const nextCritical = !nextSubModules['settings:users-roles']?.view
        ? { ...prev.critical, manageUsers: false }
        : prev.critical;

      return { ...prev, modules: nextModules, subModules: nextSubModules, critical: nextCritical };
    });
    setIsDirty(true);
  };

  const handleToggleCritical = (key: keyof CriticalCapabilities) => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      critical: {
        ...prev.critical,
        [key]: !prev.critical[key],
      },
    }));
    setIsDirty(true);
  };

  const applyQuickPreset = (preset: 'all' | 'view_only' | 'workspace_only' | 'system_default') => {
    if (!canEdit) return;
    if (preset === 'system_default') {
      setDraft(getDefaultPermissionsForRole(selectedRole));
      setIsDirty(true);
      return;
    }
    if (preset === 'workspace_only') {
      setDraft(getDefaultPermissionsForRole('EMPLOYEE'));
      setIsDirty(true);
      return;
    }

    const modules: Record<string, ModulePermission> = {};
    const subModules: Record<string, ModulePermission> = {};
    const target: ModulePermission =
      preset === 'all'
        ? { ...FULL_PERM }
        : { view: true, create: false, edit: false, delete: false };

    for (const mod of PERMISSION_MODULES) {
      modules[mod.id] = { ...target };
      for (const sub of mod.children) {
        subModules[sub.key] = { ...target };
      }
    }

    setDraft((prev) => ({
      modules,
      subModules,
      critical: prev.critical,
    }));
    setIsDirty(true);
  };

  const filteredMatrixModules = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) {
      return PERMISSION_MODULES.map((mod) => ({ mod, matchingChildren: mod.children }));
    }
    const list: { mod: PermissionModule; matchingChildren: PermissionModule['children'] }[] = [];
    for (const mod of PERMISSION_MODULES) {
      const modMatches =
        mod.label.toLowerCase().includes(q) || mod.description.toLowerCase().includes(q);
      const matchingChildren = modMatches
        ? mod.children
        : mod.children.filter(
            (sub) =>
              sub.label.toLowerCase().includes(q) ||
              (sub.description || '').toLowerCase().includes(q)
          );
      if (modMatches || matchingChildren.length > 0) {
        list.push({ mod, matchingChildren });
      }
    }
    return list;
  }, [matrixSearch]);

  const allExpanded = useMemo(
    () => PERMISSION_MODULES.every((m) => m.children.length === 0 || expandedModules[m.id]),
    [expandedModules]
  );

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedModules({});
    } else {
      const next: Record<string, boolean> = {};
      for (const m of PERMISSION_MODULES) {
        next[m.id] = true;
      }
      setExpandedModules(next);
    }
  };

  const enabledCounts = useMemo(() => {
    const modules = PERMISSION_MODULES.filter((mod) =>
      mod.children.length > 0
        ? mod.children.some((sub) => Boolean(draft.subModules?.[sub.key]?.view))
        : Boolean(draft.modules?.[mod.id]?.view)
    ).length;

    const subModules = Object.values(draft.subModules || {}).filter((p) => p?.view).length;
    return { modules, subModules };
  }, [draft]);

  const handleSaveTemplate = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'save_role_template',
          role: selectedRole,
          permissions: draft,
          applyMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ صلاحيات الدور الوظيفي');
      }

      const affected = Number(data.affectedUsersCount || 0);
      const skippedSelfNote = data.skippedSelf
        ? ' (تم استثناء حسابك الشخصي لحمايتك من فقدان صلاحية الإدارة)'
        : '';
      const scopeText =
        applyMode === 'new_only'
          ? 'وسيتم تطبيقه تلقائياً على المستخدمين الجدد بهذا الدور.'
          : affected > 0
            ? `وتم تحديث صلاحيات ${affected} موظف بهذا الدور فوراً${skippedSelfNote}.`
            : `ولم يتم تعديل حسابات حالية${skippedSelfNote}.`;

      setIsDirty(false);
      await onSaved({
        roleTemplates: data.roleTemplates || roleTemplates,
        message: `تم حفظ قالب صلاحيات دور «${activeRoleMeta.label}» بنجاح ${scopeText}`,
      });
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'تعذر حفظ صلاحيات الدور الوظيفي');
    } finally {
      setSaving(false);
    }
  };

  const handleResetTemplate = async () => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/users-roles', {
        method: 'PATCH',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'reset_role_template',
          role: selectedRole,
          applyMode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر استعادة القالب الأصلي للدور');
      }

      const affected = Number(data.affectedUsersCount || 0);
      setConfirmReset(false);
      setIsDirty(false);
      await onSaved({
        roleTemplates: data.roleTemplates || roleTemplates,
        message:
          affected > 0
            ? `تمت استعادة القالب الأصلي لدور «${activeRoleMeta.label}» وتحديث ${affected} موظف.`
            : `تمت استعادة القالب الأصلي لدور «${activeRoleMeta.label}» بنجاح.`,
      });
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'تعذر استعادة القالب الأصلي للدور');
    } finally {
      setSaving(false);
    }
  };

  const roleUserCount = activeTemplate?.userCount ?? 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Roles List Column */}
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-1">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0284c7]" />
              الأدوار الوظيفية
            </h2>
            <span className="text-[11px] font-semibold text-slate-400">اختر دوراً للتعديل</span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            عدّل صلاحيات أي دور وظيفي إجمالاً وطبّقها دفعة واحدة على الموظفين المنتمين له.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {EDITABLE_ROLES.map((roleDef) => {
            const tpl = roleTemplates[roleDef.id];
            const isSelected = selectedRole === roleDef.id;
            const subCount = tpl
              ? Object.values(tpl.permissions.subModules || {}).filter((p) => p?.view).length
              : Object.values(
                  getDefaultPermissionsForRole(roleDef.id).subModules || {}
                ).filter((p) => p?.view).length;

            return (
              <button
                key={roleDef.id}
                type="button"
                onClick={() => handleSelectRole(roleDef.id)}
                className={`w-full text-right p-4 transition flex flex-col gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-sky-50/75 border-r-4 border-[#0284c7]'
                    : 'hover:bg-slate-50/80 border-r-4 border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center text-xs font-black px-2.5 py-1 rounded-lg border ${roleDef.badgeClass}`}
                  >
                    {roleDef.label}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {tpl?.isCustomized ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                        مخصّص
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-500">
                        افتراضي
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
                      <Users className="w-3 h-3 text-slate-400" />
                      {tpl?.userCount ?? 0}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed line-clamp-2">
                  {roleDef.description}
                </p>

                <div className="text-[10px] font-bold text-slate-400 tabular-nums">
                  {subCount} / {TOTAL_SUB_MODULES_COUNT} قسم فرعي مفعّل
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 bg-slate-50 border-t border-slate-100 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-slate-500 leading-relaxed">
            دور <strong className="text-slate-700">مدير النظام العام</strong> محمي ولا يمكن تقييد
            صلاحياته لضمان عدم فقدان التحكم بالنظام.
          </p>
        </div>
      </div>

      {/* Role Template Matrix Column */}
      <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Top Role Header */}
        <div className="p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  صلاحيات دور: {activeRoleMeta.label}
                </h2>
                <span
                  className={`text-[11px] font-black px-2 py-0.5 rounded-md border ${activeRoleMeta.badgeClass}`}
                >
                  {roleUserCount} موظف حالياً
                </span>
                {activeTemplate?.isCustomized && (
                  <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                    قالب معدّل
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{activeRoleMeta.description}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {confirmReset ? (
                <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
                  <span className="text-[11px] font-bold text-rose-800">
                    تأكيد استعادة الافتراضي؟
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleResetTemplate}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black cursor-pointer disabled:opacity-60"
                  >
                    نعم، استعادة
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmReset(false)}
                    className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canEdit || saving || !activeTemplate?.isCustomized}
                  onClick={() => setConfirmReset(true)}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  استعادة القالب الأصلي
                </button>
              )}

              <button
                type="button"
                disabled={!canEdit || saving}
                onClick={handleSaveTemplate}
                className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black flex items-center gap-1.5 transition shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'جاري الحفظ...' : 'حفظ صلاحيات الدور'}
              </button>
            </div>
          </div>

          {/* Bulk Apply Scope Selector */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#0284c7]" />
                نطاق تطبيق التعديلات عند الحفظ:
              </span>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                {enabledCounts.modules} قسم رئيسي • {enabledCounts.subModules} /{' '}
                {TOTAL_SUB_MODULES_COUNT} قسم فرعي
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {[
                {
                  id: 'all' as ApplyMode,
                  title: `جميع موظفي الدور (${roleUserCount}) + الجدد`,
                  desc: 'توحيد الصلاحيات فوراً لكل الموظفين بهذا الدور',
                },
                {
                  id: 'non_custom' as ApplyMode,
                  title: 'غير المخصصين فقط + الجدد',
                  desc: 'يحافظ على الصلاحيات الفردية المعدّلة يدوياً',
                },
                {
                  id: 'new_only' as ApplyMode,
                  title: 'المستخدمون الجدد فقط',
                  desc: 'حفظ القالب للموظفين الجدد دون تعديل الحاليين',
                },
              ].map((opt) => {
                const selected = applyMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setApplyMode(opt.id)}
                    className={`text-right p-2.5 rounded-xl border transition cursor-pointer ${
                      selected
                        ? 'bg-sky-50/90 border-[#0284c7] ring-1 ring-[#0284c7]/25'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-[11px] font-black ${
                          selected ? 'text-[#0284c7]' : 'text-slate-800'
                        }`}
                      >
                        {opt.title}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'border-[#0284c7] bg-[#0284c7] text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Matrix Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="بحث داخل الأقسام والشاشات..."
                className="w-full pr-8 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0284c7]/20 focus:border-[#0284c7]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={toggleExpandAll}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                {allExpanded ? 'طي الكل' : 'توسيع الكل'}
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => applyQuickPreset('all')}
                className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                تفعيل الكل
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => applyQuickPreset('view_only')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                عرض فقط
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => applyQuickPreset('workspace_only')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                مساحتي فقط
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => applyQuickPreset('system_default')}
                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                الافتراضي الأصلي
              </button>
            </div>
          </div>
        </div>

        {/* Hierarchical Permissions Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-600">
                <th className="py-3 px-4">القسم الرئيسي / الشاشة الفرعية</th>
                <th className="py-3 px-2 text-center w-16">عرض</th>
                <th className="py-3 px-2 text-center w-16">إضافة</th>
                <th className="py-3 px-2 text-center w-16">تعديل</th>
                <th className="py-3 px-2 text-center w-16">حذف</th>
                <th className="py-3 px-3 text-center w-20">الكل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredMatrixModules.map(({ mod, matchingChildren }) => {
                const isExpanded =
                  matrixSearch.trim().length > 0 || Boolean(expandedModules[mod.id]);
                const activeSubCount = mod.children.filter((sub) =>
                  Boolean(draft.subModules[sub.key]?.view)
                ).length;

                const actions: (keyof ModulePermission)[] = ['view', 'create', 'edit', 'delete'];
                const allOn =
                  mod.children.length > 0
                    ? mod.children.every((sub) => {
                        const p = draft.subModules[sub.key];
                        return Boolean(p?.view && p?.create && p?.edit && p?.delete);
                      })
                    : Boolean(
                        draft.modules[mod.id]?.view &&
                          draft.modules[mod.id]?.create &&
                          draft.modules[mod.id]?.edit &&
                          draft.modules[mod.id]?.delete
                      );

                return (
                  <React.Fragment key={mod.id}>
                    <tr className="bg-white hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {mod.children.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedModules((prev) => ({
                                  ...prev,
                                  [mod.id]: !prev[mod.id],
                                }))
                              }
                              className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronLeft className="w-3.5 h-3.5" />
                              )}
                            </button>
                          ) : (
                            <span className="w-6 h-6 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 flex items-center gap-2">
                              <span>{mod.label}</span>
                              {mod.children.length > 0 && (
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                                    activeSubCount > 0
                                      ? 'bg-sky-50 text-[#0284c7]'
                                      : 'bg-slate-100 text-slate-400'
                                  }`}
                                >
                                  {activeSubCount}/{mod.children.length}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-md">
                              {mod.description}
                            </div>
                          </div>
                        </div>
                      </td>

                      {actions.map((action) => {
                        const state = getModuleActionState(mod, action);
                        return (
                          <td key={action} className="py-3 px-2 text-center">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleToggleModuleAction(mod, action)}
                              className={`w-6 h-6 rounded-md border inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                                state === 'all'
                                  ? 'bg-[#0284c7] border-[#0284c7] text-white'
                                  : state === 'some'
                                    ? 'bg-sky-100 border-sky-400 text-[#0284c7]'
                                    : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                              }`}
                            >
                              {state === 'all' ? (
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              ) : state === 'some' ? (
                                <Minus className="w-3.5 h-3.5 stroke-[3]" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        );
                      })}

                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleToggleModuleAll(mod)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-black border transition cursor-pointer disabled:opacity-50 ${
                            allOn
                              ? 'bg-sky-50 border-sky-200 text-[#0284c7]'
                              : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                          }`}
                        >
                          {allOn ? 'إلغاء' : 'الكل'}
                        </button>
                      </td>
                    </tr>

                    {isExpanded &&
                      matchingChildren.map((sub) => {
                        const p = draft.subModules[sub.key] || EMPTY_PERM;
                        const subAllOn = p.view && p.create && p.edit && p.delete;
                        return (
                          <tr
                            key={sub.key}
                            className="bg-slate-50/45 hover:bg-sky-50/35 transition"
                          >
                            <td className="py-2.5 pr-11 pl-4">
                              <div className="font-bold text-slate-700">{sub.label}</div>
                              {sub.description && (
                                <div className="text-[10px] text-slate-400 truncate max-w-md">
                                  {sub.description}
                                </div>
                              )}
                            </td>

                            {actions.map((action) => {
                              const checked = Boolean(p[action]);
                              return (
                                <td key={action} className="py-2.5 px-2 text-center">
                                  <button
                                    type="button"
                                    disabled={!canEdit}
                                    onClick={() => handleToggleSubAction(mod, sub.key, action)}
                                    className={`w-5 h-5 rounded-md border inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50 ${
                                      checked
                                        ? 'bg-[#0284c7] border-[#0284c7] text-white'
                                        : 'bg-white border-slate-300 text-transparent hover:border-slate-400'
                                    }`}
                                  >
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  </button>
                                </td>
                              );
                            })}

                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => handleToggleSubAll(mod, sub.key)}
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                  subAllOn
                                    ? 'bg-sky-50 border-sky-200 text-[#0284c7]'
                                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                                }`}
                              >
                                {subAllOn ? 'إلغاء' : 'الكل'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Per-Safe Permissions for Role */}
        <SafePermissionsPanel
          safes={safes}
          permissions={draft}
          locked={!canEdit}
          title="صلاحيات الخزائن للدور (لكل خزنة على حدة)"
          onChange={(nextPermissions) => {
            setDraft(nextPermissions);
            setIsDirty(true);
          }}
        />

        {/* Critical Capabilities */}
        <div className="p-5 bg-slate-50/70 border-t border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0284c7]" />
              الصلاحيات الحساسة والرقابية للدور
            </h3>
            <span className="text-[11px] text-slate-400">
              تُطبق على مستوى الخادم والعمليات المالية
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {CRITICAL_CAPABILITY_META.map((cap) => {
              const enabled = Boolean(draft.critical?.[cap.key]);
              const disabledManageUsers =
                cap.key === 'manageUsers' && !draft.subModules['settings:users-roles']?.view;

              return (
                <button
                  key={cap.key}
                  type="button"
                  disabled={!canEdit || disabledManageUsers}
                  onClick={() => handleToggleCritical(cap.key)}
                  className={`text-right p-3 rounded-xl border transition flex items-start justify-between gap-3 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                    enabled
                      ? 'bg-white border-sky-300 shadow-xs'
                      : 'bg-white/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-800">{cap.label}</div>
                    <div className="text-[11px] text-slate-500 leading-snug">
                      {disabledManageUsers
                        ? 'يتطلب تفعيل عرض شاشة المستخدمين والصلاحيات أولاً'
                        : cap.description}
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

        {/* Bottom Unsaved Changes Bar */}
        {isDirty && canEdit && (
          <div className="px-5 py-3.5 bg-sky-50 border-t border-sky-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-sky-900">
              لديك تعديلات غير محفوظة على قالب دور «{activeRoleMeta.label}».
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const source =
                    roleTemplates[selectedRole]?.permissions ||
                    getDefaultPermissionsForRole(selectedRole);
                  setDraft(clonePermissions(source));
                  setIsDirty(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveTemplate}
                className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'جاري الحفظ...' : 'حفظ وتطبيق الآن'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
