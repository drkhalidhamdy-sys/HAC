'use client';

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import { canAccessSubModule } from "@/lib/permissions";
import { useAuth } from "@/components/AuthProvider";
import {
  LayoutGrid, ArrowLeft, Sparkles, FolderOpen,
  FileText, Users, Calendar, Calculator, Settings
} from "lucide-react";

const SUB_ICONS = [
  LayoutGrid,
  FileText,
  Users,
  Calendar,
  Calculator,
  FolderOpen,
  Settings,
];

export default function ModuleHubView({ moduleId }: { moduleId?: string }) {
  const pathname = usePathname() || "";
  const { dbUser } = useAuth();
  const mod =
    SYSTEM_NAVIGATION.find((m) => m.href === pathname) ||
    SYSTEM_NAVIGATION.find((m) => pathname.startsWith(m.href + "/") && m.href !== "/dashboard") ||
    SYSTEM_NAVIGATION.find((m) => m.id === moduleId);

  if (!mod) {
    return (
      <div className="p-6 text-center text-slate-500 text-sm">
        القسم المطلوب غير متوفر.
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 w-full space-y-8">
      <div className="bg-white p-6 md:p-7 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#dff0fc] text-[#0284c7] text-xs font-black">
            <Sparkles className="w-3.5 h-3.5" />
            {mod.number !== "0" ? `القسم الرئيسي ${mod.number}` : "الرئيسية"}
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-slate-800">{mod.label}</h1>
          <p className="text-xs md:text-sm text-slate-500">{mod.description}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {(dbUser
          ? mod.children.filter((sub) =>
              canAccessSubModule(dbUser.role, dbUser.permissions, mod.id, sub.id)
            )
          : []
        ).map((sub, idx) => {
          const Icon = SUB_ICONS[idx % SUB_ICONS.length];
          const isQuick = sub.id === "quick-actions" || sub.isQuickAction;

          return (
            <Link
              key={`${sub.id}-${sub.href}-${idx}`}
              href={sub.href}
              className="group bg-[#f4f7f9] hover:bg-white border border-slate-200/60 hover:border-[#0284c7]/40 rounded-[28px] p-7 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col items-center justify-center text-center min-h-[220px] space-y-4"
            >
              <div
                className={`w-20 h-20 rounded-full flex items-center justify-center transition-all duration-200 group-hover:scale-105 shadow-xs ${
                  isQuick
                    ? "bg-amber-100 text-amber-600 group-hover:bg-amber-500 group-hover:text-white"
                    : "bg-[#dff0fc] text-[#0284c7] group-hover:bg-[#0284c7] group-hover:text-white"
                }`}
              >
                <Icon className="w-10 h-10 stroke-[2]" />
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-800 group-hover:text-[#0284c7] transition">
                  {sub.label}
                </h3>
                {sub.description && (
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                    {sub.description}
                  </p>
                )}
              </div>

              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0284c7] opacity-80 group-hover:opacity-100">
                دخول القسم <ArrowLeft className="w-3.5 h-3.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
