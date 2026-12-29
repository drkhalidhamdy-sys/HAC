'use client';

import React, { useMemo } from 'react';
import { Check, Vault } from 'lucide-react';
import {
  PERMISSION_MODULES,
  type ModulePermission,
  type UserPermissions,
} from '@/lib/permissions';
import { getSafeTypeLabel } from '@/lib/safes';

export interface SafePermissionOption {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  isLinkedToAccounts?: boolean;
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

function clonePerm(p: ModulePermission): ModulePermission {
  return { view: Boolean(p.view), create: Boolean(p.create), edit: Boolean(p.edit), delete: Boolean(p.delete) };
}

function syncInvoicesParent(
  nextSubModules: Record<string, ModulePermission>,
  nextModules: Record<string, ModulePermission>
) {
  const invoicesMod = PERMISSION_MODULES.find((m) => m.id === 'invoices');
  if (!invoicesMod) return;
  let anyView = false;
  let anyCreate = false;
  let anyEdit = false;
  let anyDelete = false;
  for (const sub of invoicesMod.children) {
    const p = nextSubModules[sub.key];
    if (p?.view) anyView = true;
    if (p?.create) anyCreate = true;
    if (p?.edit) anyEdit = true;
    if (p?.delete) anyDelete = true;
  }
  nextModules['invoices'] = {
    view: anyView,
    create: anyCreate,
    edit: anyEdit,
    delete: anyDelete,
  };
}

interface SafePermissionsPanelProps {
  safes: SafePermissionOption[];
  permissions: UserPermissions;
  locked: boolean;
  isSuperAdmin?: boolean;
  title?: string;
  onChange: (nextPermissions: UserPermissions) => void;
}

export default function SafePermissionsPanel({
  safes,
  permissions,
  locked,
  isSuperAdmin = false,
  title = 'صلاحيات الخزائن (لكل خزنة على حدة)',
  onChange,
}: SafePermissionsPanelProps) {
  const explicitSafes = permissions.safes || {};
  const hasExplicit = Object.keys(explicitSafes).length > 0;
  const fallbackSafePerm = permissions.subModules['invoices:safes'] || EMPTY_PERM;

  const getPermForSafe = (safeId: string): ModulePermission => {
    if (isSuperAdmin) return FULL_PERM;
    if (hasExplicit) {
      return explicitSafes[safeId] ? clonePerm(explicitSafes[safeId]) : clonePerm(EMPTY_PERM);
    }
    return clonePerm(fallbackSafePerm);
  };

  const enabledSafesCount = useMemo(
    () => safes.filter((s) => getPermForSafe(s.id).view).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [safes, permissions.safes, permissions.subModules, isSuperAdmin]
  );

  const materializeSafesMap = (): Record<string, ModulePermission> => {
    const map: Record<string, ModulePermission> = {};
    for (const s of safes) {
      map[s.id] = getPermForSafe(s.id);
    }
    return map;
  };

  const applySafesUpdate = (nextSafes: Record<string, ModulePermission>) => {
    const nextModules = { ...permissions.modules };
    const nextSubModules = { ...permissions.subModules };

    const anySafeView = Object.values(nextSafes).some((p) => p.view);
    const currentSafesSub = nextSubModules['invoices:safes'] || EMPTY_PERM;
    if (anySafeView && !currentSafesSub.view) {
      nextSubModules['invoices:safes'] = {
        ...currentSafesSub,
        view: true,
      };
      syncInvoicesParent(nextSubModules, nextModules);
    }

    onChange({
      ...permissions,
      modules: nextModules,
      subModules: nextSubModules,
      safes: nextSafes,
    });
  };

  const handleToggleSafeFlag = (
    safeId: string,
    flag: keyof ModulePermission
  ) => {
    if (locked) return;
    const nextSafes = materializeSafesMap();
    const cur = nextSafes[safeId] || clonePerm(EMPTY_PERM);
    const nextVal = !cur[flag];
    let updated: ModulePermission = { ...cur, [flag]: nextVal };

    if (flag === 'view' && !nextVal) {
      updated = clonePerm(EMPTY_PERM);
    } else if (flag !== 'view' && nextVal) {
      updated.view = true;
    }

    nextSafes[safeId] = updated;
    applySafesUpdate(nextSafes);
  };

  const handleToggleEntireSafe = (safeId: string) => {
    if (locked) return;
    const nextSafes = materializeSafesMap();
    const cur = nextSafes[safeId] || clonePerm(EMPTY_PERM);
    const allOn = cur.view && cur.create && cur.edit && cur.delete;
    nextSafes[safeId] = allOn ? clonePerm(EMPTY_PERM) : clonePerm(FULL_PERM);
    applySafesUpdate(nextSafes);
  };

  const handleSetAllSafes = (grantAll: boolean) => {
    if (locked || safes.length === 0) return;
    const nextSafes: Record<string, ModulePermission> = {};
    for (const s of safes) {
      nextSafes[s.id] = grantAll ? clonePerm(FULL_PERM) : clonePerm(EMPTY_PERM);
    }
    applySafesUpdate(nextSafes);
  };

  return (
    <div className="p-5 border-t border-slate-200 bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
            <Vault className="w-4 h-4 text-[#0284c7]" />
            {title}
          </h3>
          {safes.length > 0 && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                enabledSafesCount === safes.length
                  ? 'bg-emerald-50 text-emerald-700'
                  : enabledSafesCount > 0
                    ? 'bg-sky-50 text-[#0284c7]'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {enabledSafesCount} / {safes.length} خزنة متاحة
            </span>
          )}
        </div>

        {!locked && safes.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSetAllSafes(true)}
              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition cursor-pointer"
            >
              تحديد كل الخزائن
            </button>
            <button
              type="button"
              onClick={() => handleSetAllSafes(false)}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition cursor-pointer"
            >
              إلغاء الكل
            </button>
          </div>
        )}
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        تظهر هنا كل خزنة تتم إضافتها في النظام تلقائياً. عند تخصيص خزائن محددة، لن يتمكن المستخدم من رؤية أو تنفيذ عمليات على أي خزنة غير مفعّلة له.
      </p>

      {safes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs font-semibold text-slate-500">
          لا توجد خزائن مسجلة حالياً. عند إضافة أي خزنة من قسم الخزائن ستظهر صلاحياتها هنا تلقائياً.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                <th className="py-2.5 px-4 min-w-[200px]">الخزنة</th>
                <th className="py-2.5 px-2 text-center w-16">عرض</th>
                <th className="py-2.5 px-2 text-center w-16">إضافة</th>
                <th className="py-2.5 px-2 text-center w-16">تعديل</th>
                <th className="py-2.5 px-2 text-center w-16">حذف</th>
                <th className="py-2.5 px-3 text-center w-20">الكل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {safes.map((safe) => {
                const sp = getPermForSafe(safe.id);
                const allOn = sp.view && sp.create && sp.edit && sp.delete;
                const typeLabel = getSafeTypeLabel(safe.type);

                return (
                  <tr
                    key={safe.id}
                    className="hover:bg-sky-50/30 transition bg-white"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-slate-800 truncate">
                          {safe.name}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                          {typeLabel}
                        </span>
                        {!safe.isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 shrink-0">
                            معطّلة
                          </span>
                        )}
                      </div>
                    </td>

                    {(['view', 'create', 'edit', 'delete'] as const).map((flag) => (
                      <td key={flag} className="py-2.5 px-2 text-center">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => handleToggleSafeFlag(safe.id, flag)}
                          aria-label={`${safe.name} - ${flag}`}
                          className={`w-5 h-5 rounded border inline-flex items-center justify-center transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                            sp[flag]
                              ? 'bg-[#0284c7] border-[#0284c7] text-white'
                              : 'bg-white border-slate-300 text-transparent hover:border-[#0284c7]'
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </button>
                      </td>
                    ))}

                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => handleToggleEntireSafe(safe.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          allOn
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        {allOn ? 'كامل' : 'الكل'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
