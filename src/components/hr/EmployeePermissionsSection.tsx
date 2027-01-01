'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  CRITICAL_CAPABILITY_META,
  PERMISSION_MODULES,
  TOTAL_SUB_MODULES_COUNT,
  type CriticalCapabilities,
  type ModulePermission,
  type UserPermissions,
} from '@/lib/permissions';

interface EmployeePermissionsSectionProps {
  role: string;
  permissions: UserPermissions;
  onChangePermissions: (next: UserPermissions) => void;
  onResetToRoleDefaults: () => void;
  canEditPermissions: boolean;
  isSuperAdminTarget: boolean;
}

const ACTION_LABELS: { key: keyof ModulePermission; label: string }[] = [
  { key: 'view', label: 'عرض' },
  { key: 'create', label: 'إضافة' },
  { key: 'edit', label: 'تعديل' },
  { key: 'delete', label: 'حذف' },
];

export default function EmployeePermissionsSection({
  role,
  permissions,
  onChangePermissions,
  onResetToRoleDefaults,
  canEditPermissions,
  isSuperAdminTarget,
}: EmployeePermissionsSectionProps) {
  const [expandedPanel, setExpandedPanel] = useState(false);
  const [openModules, setOpenModules] = useState<Record<string, boolean>>({});

  const enabledScreensCount = useMemo(() => {
    if (isSuperAdminTarget || role === 'SUPER_ADMIN') return TOTAL_SUB_MODULES_COUNT;
    let count = 0;
    for (const mod of PERMISSION_MODULES) {
      for (const sub of mod.children) {
        if (permissions.subModules?.[sub.key]?.view) {
          count += 1;
        }
      }
    }
    return count;
  }, [permissions, isSuperAdminTarget, role]);

  const toggleModuleAll = (moduleId: string, enable: boolean) => {
    if (!canEditPermissions || isSuperAdminTarget || role === 'SUPER_ADMIN') return;
    const mod = PERMISSION_MODULES.find((m) => m.id === moduleId);
    if (!mod) return;

    const nextPerm: ModulePermission = enable
      ? { view: true, create: true, edit: true, delete: false }
      : { view: false, create: false, edit: false, delete: false };

    const nextModules = { ...permissions.modules, [moduleId]: nextPerm };
    const nextSubModules = { ...permissions.subModules };
    for (const sub of mod.children) {
      nextSubModules[sub.key] = { ...nextPerm };
    }

    const nextCritical = { ...permissions.critical };
    if (moduleId === 'settings' && !enable) {
      nextCritical.manageUsers = false;
    }

    onChangePermissions({
      modules: nextModules,
      subModules: nextSubModules,
      critical: nextCritical,
      safes: permissions.safes,
    });
  };

  const toggleSubAction = (
    moduleId: string,
    subKey: string,
    action: keyof ModulePermission,
    checked: boolean
  ) => {
    if (!canEditPermissions || isSuperAdminTarget || role === 'SUPER_ADMIN') return;
    const mod = PERMISSION_MODULES.find((m) => m.id === moduleId);
    if (!mod) return;

    const current = permissions.subModules?.[subKey] || {
      view: false,
      create: false,
      edit: false,
      delete: false,
    };

    const updatedSub: ModulePermission = { ...current, [action]: checked };
    if (action === 'view' && !checked) {
      updatedSub.create = false;
      updatedSub.edit = false;
      updatedSub.delete = false;
    } else if (action !== 'view' && checked) {
      updatedSub.view = true;
    }

    const nextSubModules = {
      ...permissions.subModules,
      [subKey]: updatedSub,
    };

    // Recompute parent module coherence
    let anyView = false;
    let anyCreate = false;
    let anyEdit = false;
    let anyDelete = false;
    for (const sub of mod.children) {
      const sp = nextSubModules[sub.key];
      if (sp?.view) anyView = true;
      if (sp?.create) anyCreate = true;
      if (sp?.edit) anyEdit = true;
      if (sp?.delete) anyDelete = true;
    }

    const nextModules = {
      ...permissions.modules,
      [moduleId]: {
        view: anyView,
        create: anyCreate,
        edit: anyEdit,
        delete: anyDelete,
      },
    };

    const nextCritical = { ...permissions.critical };
    if (subKey === 'settings:users-roles' && !updatedSub.view) {
      nextCritical.manageUsers = false;
    }

    onChangePermissions({
      modules: nextModules,
      subModules: nextSubModules,
      critical: nextCritical,
      safes: permissions.safes,
    });
  };

  const toggleCritical = (key: keyof CriticalCapabilities, checked: boolean) => {
    if (!canEditPermissions || isSuperAdminTarget || role === 'SUPER_ADMIN') return;
    const nextSubModules = { ...permissions.subModules };
    const nextModules = { ...permissions.modules };

    // Enabling manageUsers requires settings:users-roles view access
    if (key === 'manageUsers' && checked) {
      const cur = nextSubModules['settings:users-roles'] || {
        view: false,
        create: false,
        edit: false,
        delete: false,
      };
      nextSubModules['settings:users-roles'] = {
        ...cur,
        view: true,
        create: true,
        edit: true,
      };
      nextModules.settings = {
        ...(nextModules.settings || { view: false, create: false, edit: false, delete: false }),
        view: true,
        create: true,
        edit: true,
      };
    }

    onChangePermissions({
      modules: nextModules,
      subModules: nextSubModules,
      critical: {
        ...permissions.critical,
        [key]: checked,
      },
      safes: permissions.safes,
    });
  };

  const effectiveLocked = !canEditPermissions || isSuperAdminTarget || role === 'SUPER_ADMIN';

  return (
    <div className="sm:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-sky-100 text-[#0284c7] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-slate-800">
              صلاحيات الوصول للشاشات
            </p>
            <p className="text-[11px] text-slate-500">
              مربوطة مباشرة مع إدارة المستخدمين والصلاحيات ({enabledScreensCount} من{' '}
              {TOTAL_SUB_MODULES_COUNT} شاشة مفعّلة)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!effectiveLocked && (
            <button
              type="button"
              onClick={onResetToRoleDefaults}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 flex items-center gap-1 transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              افتراضي الدور
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpandedPanel((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[11px] font-bold text-[#0284c7] flex items-center gap-1 transition cursor-pointer"
          >
            {expandedPanel ? 'إخفاء التفصيل' : 'تخصيص الصلاحيات'}
            {expandedPanel ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {!canEditPermissions && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          تعديل الدور والصلاحيات متاح فقط لمدير النظام أو من لديه صلاحية إدارة المستخدمين والصلاحيات.
        </p>
      )}

      {(isSuperAdminTarget || role === 'SUPER_ADMIN') && canEditPermissions && (
        <p className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
          دور «مدير النظام العام» يمنح جميع الصلاحيات على كافة الشاشات تلقائياً.
        </p>
      )}

      {expandedPanel && !isSuperAdminTarget && role !== 'SUPER_ADMIN' && (
        <div className="space-y-3 pt-1">
          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {PERMISSION_MODULES.map((mod) => {
              const modEnabledSubs = mod.children.filter(
                (sub) => permissions.subModules?.[sub.key]?.view
              ).length;
              const allSubsEnabled =
                mod.children.length > 0 && modEnabledSubs === mod.children.length;
              const isModOpen = Boolean(openModules[mod.id]);

              return (
                <div key={mod.id} className="text-right">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50">
                    <label className="flex items-center gap-2 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        disabled={!canEditPermissions}
                        checked={
                          mod.children.length > 0
                            ? allSubsEnabled
                            : Boolean(permissions.modules?.[mod.id]?.view)
                        }
                        onChange={(e) => toggleModuleAll(mod.id, e.target.checked)}
                        className="w-4 h-4 rounded accent-[#0284c7] cursor-pointer disabled:opacity-50"
                      />
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {mod.label}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">
                        ({modEnabledSubs}/{mod.children.length})
                      </span>
                    </label>

                    {mod.children.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOpenModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                        }
                        className="text-[11px] font-bold text-slate-500 hover:text-[#0284c7] flex items-center gap-0.5 px-1.5 py-0.5 rounded cursor-pointer"
                      >
                        الشاشات
                        {isModOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {isModOpen && mod.children.length > 0 && (
                    <div className="bg-slate-50/80 border-t border-slate-100 divide-y divide-slate-100 px-3 py-1">
                      {mod.children.map((sub) => {
                        const subPerm = permissions.subModules?.[sub.key] || {
                          view: false,
                          create: false,
                          edit: false,
                          delete: false,
                        };
                        return (
                          <div
                            key={sub.key}
                            className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-[11px] font-medium text-slate-700">
                              {sub.label}
                            </span>
                            <div className="flex items-center gap-3">
                              {ACTION_LABELS.map((act) => (
                                <label
                                  key={act.key}
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canEditPermissions}
                                    checked={Boolean(subPerm[act.key])}
                                    onChange={(e) =>
                                      toggleSubAction(
                                        mod.id,
                                        sub.key,
                                        act.key,
                                        e.target.checked
                                      )
                                    }
                                    className="w-3.5 h-3.5 rounded accent-[#0284c7] cursor-pointer disabled:opacity-50"
                                  />
                                  <span>{act.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
            <p className="text-[11px] font-black text-slate-700">الصلاحيات الحساسة</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CRITICAL_CAPABILITY_META.map((cap) => (
                <label
                  key={cap.key}
                  className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    disabled={!canEditPermissions}
                    checked={Boolean(permissions.critical?.[cap.key])}
                    onChange={(e) => toggleCritical(cap.key, e.target.checked)}
                    className="w-3.5 h-3.5 mt-0.5 rounded accent-[#0284c7] cursor-pointer disabled:opacity-50"
                  />
                  <span className="font-medium leading-snug">{cap.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end">
            <Link
              href="/dashboard/settings/users-roles"
              className="text-[11px] font-bold text-[#0284c7] hover:underline inline-flex items-center gap-1"
            >
              فتح شاشة المستخدمين والصلاحيات الكاملة
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
