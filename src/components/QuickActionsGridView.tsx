'use client';

import Link from "next/link";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import {
  Zap, PlusCircle, FileText, CalendarPlus, UserPlus,
  Receipt, Stethoscope, PackagePlus, Wrench, ArrowRight, Sparkles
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

export default function QuickActionsGridView({ moduleId }: { moduleId: string }) {
  const mod = SYSTEM_NAVIGATION.find((m) => m.id === moduleId);
  const actions = mod?.quickActions || [];

  if (!mod) return null;

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dff0fc] text-[#0284c7] text-xs font-bold mb-2">
            <Zap className="w-3.5 h-3.5" /> {mod.label}
          </div>
          <h1 className="text-2xl font-black text-slate-900">اختصارات سريعة للمهام اليومية</h1>
          <p className="text-sm text-slate-500 mt-1">{mod.description}</p>
        </div>

        <Link
          href={mod.href}
          className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
        >
          <ArrowRight className="w-4 h-4" />
          العودة إلى {mod.label}
        </Link>
      </div>

      {actions.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-5xl">
          {actions.map((act, idx) => {
            const Icon = ACTION_ICONS[idx % ACTION_ICONS.length];
            return (
              <Link
                key={idx}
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
        <div className="hercules-tile p-10 text-center space-y-2 max-w-2xl">
          <Sparkles className="w-8 h-8 text-[#0284c7] mx-auto" />
          <p className="font-bold text-slate-700 text-sm">لا توجد اختصارات مضافة لهذا القسم حالياً</p>
        </div>
      )}
    </div>
  );
}
