'use client';

import { useEffect, useState } from "react";
import Link from "next/link";
import { SYSTEM_NAVIGATION, QuickActionItem } from "@/lib/navigation";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { canAccessRoute, hasPermission } from "@/lib/permissions";
import GlobalActionModal, { ModalActionType } from "@/components/GlobalActionModal";
import { resolveQuickActionModal } from "@/lib/quick-action-modal";
import {
  PlusCircle, FileText, CalendarPlus, UserPlus,
  Receipt, Stethoscope, PackagePlus, Wrench,
  Sparkles, SlidersHorizontal, CheckCircle2, X
} from "lucide-react";

const ACTION_ICONS = [
  UserPlus,
  CalendarPlus,
  FileText,
  Receipt,
  Stethoscope,
  PackagePlus,
  Wrench,
  PlusCircle,
];

function canRunQuickActionModal(
  role: string,
  permissions: Parameters<typeof hasPermission>[1],
  modalType: Exclude<ModalActionType, null>
): boolean {
  switch (modalType) {
    case "patient":
      return hasPermission(role, permissions, "patients", "patient-list", "create");
    case "appointment":
      return hasPermission(role, permissions, "appointments", "booking", "create");
    case "invoice":
      return hasPermission(role, permissions, "invoices", "all-invoices", "create");
    case "expense":
      return hasPermission(role, permissions, "invoices", "expenses", "create");
    case "employee":
      return hasPermission(role, permissions, "hr", "employees", "create");
    default:
      return false;
  }
}

export default function QuickActionsGridView({ moduleId }: { moduleId: string }) {
  const { dbUser } = useAuth();
  const mod = SYSTEM_NAVIGATION.find((m) => m.id === moduleId);
  const [customActions, setCustomActions] = useState<QuickActionItem[] | null>(null);
  const [activeModal, setActiveModal] = useState<ModalActionType>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadCustom = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;
        const res = await fetch("/api/settings/quick-actions", { headers });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.quickActions && Array.isArray(data.quickActions[moduleId])) {
          setCustomActions(data.quickActions[moduleId]);
        }
      } catch (err) {
        console.error("Failed to fetch custom quick actions:", err);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadCustom();
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [moduleId]);

  if (!mod) return null;

  const rawActions = customActions !== null ? customActions : (mod.quickActions || []);
  const canCustomizeQuickActions = Boolean(
    dbUser &&
      canAccessRoute(
        dbUser.role,
        dbUser.permissions,
        "/dashboard/settings/quick-actions"
      )
  );

  const actions = dbUser
    ? rawActions.filter((act) => {
        const modalType = resolveQuickActionModal(act.href, act.label);
        if (modalType) {
          return canRunQuickActionModal(dbUser.role, dbUser.permissions, modalType);
        }
        return canAccessRoute(dbUser.role, dbUser.permissions, act.href);
      })
    : [];

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dff0fc] text-[#0284c7] text-xs font-bold mb-2">
            {mod.label}
          </div>
          <h1 className="text-2xl font-black text-slate-900">اختصارات سريعة للمهام اليومية</h1>
          <p className="text-sm text-slate-500 mt-1">{mod.description}</p>
        </div>

        {canCustomizeQuickActions && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/dashboard/settings/quick-actions?module=${encodeURIComponent(moduleId)}`}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
            >
              <SlidersHorizontal className="w-4 h-4" />
              تخصيص وإضافة إجراءات سريعة
            </Link>
          </div>
        )}
      </div>

      {toastText && (
        <div className="max-w-5xl flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastText}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastText(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actions.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl">
          {actions.map((act, idx) => {
            const Icon = ACTION_ICONS[idx % ACTION_ICONS.length];
            const modalType = resolveQuickActionModal(act.href, act.label);

            if (modalType) {
              return (
                <button
                  key={`${act.href}-${idx}`}
                  type="button"
                  onClick={() => {
                    setToastText(null);
                    setActiveModal(modalType);
                  }}
                  className="group hercules-tile p-8 flex flex-col items-center justify-center text-center min-h-[195px] cursor-pointer w-full"
                >
                  <div className="w-16 h-16 rounded-full bg-[#dff0fc] text-[#0284c7] group-hover:bg-[#0284c7] group-hover:text-white transition-colors flex items-center justify-center mb-4">
                    <Icon className="w-7 h-7 stroke-[2]" />
                  </div>
                  <h2 className="text-base font-black text-slate-800 group-hover:text-[#0284c7] transition-colors">
                    {act.label}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1.5 font-medium">
                    فتح نافذة الإضافة الفورية مباشرة
                  </p>
                </button>
              );
            }

            return (
              <Link
                key={`${act.href}-${idx}`}
                href={act.href}
                className="group hercules-tile p-8 flex flex-col items-center justify-center text-center min-h-[195px]"
              >
                <div className="w-16 h-16 rounded-full bg-[#dff0fc] text-[#0284c7] group-hover:bg-[#0284c7] group-hover:text-white transition-colors flex items-center justify-center mb-4">
                  <Icon className="w-7 h-7 stroke-[2]" />
                </div>
                <h2 className="text-base font-black text-slate-800 group-hover:text-[#0284c7] transition-colors">
                  {act.label}
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 font-medium">
                  تنفيذ مباشر وسريع داخل {mod.label}
                </p>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="hercules-tile p-10 text-center space-y-4 max-w-2xl">
          <Sparkles className="w-8 h-8 text-[#0284c7] mx-auto" />
          <p className="font-bold text-slate-700 text-sm">لا توجد اختصارات متاحة لك في هذا القسم حالياً</p>
          {canCustomizeQuickActions && (
            <Link
              href={`/dashboard/settings/quick-actions?module=${encodeURIComponent(moduleId)}`}
              className="inline-flex items-center gap-2 bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-bold transition"
            >
              <PlusCircle className="w-4 h-4" />
              إضافة إجراءات سريعة لهذا القسم
            </Link>
          )}
        </div>
      )}

      <GlobalActionModal
        actionType={activeModal}
        onClose={() => setActiveModal(null)}
        onSuccess={() => setToastText("تم تنفيذ العملية وحفظ البيانات بنجاح!")}
      />
    </div>
  );
}
