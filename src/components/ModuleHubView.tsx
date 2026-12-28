'use client';

import { usePathname } from "next/navigation";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import QuickActionsGridView from "@/components/QuickActionsGridView";

export default function ModuleHubView({ moduleId }: { moduleId?: string }) {
  const pathname = usePathname() || "";
  const mod =
    SYSTEM_NAVIGATION.find((m) => m.href === pathname) ||
    SYSTEM_NAVIGATION.find((m) => m.id === moduleId) ||
    SYSTEM_NAVIGATION.find(
      (m) => pathname.startsWith(m.href + "/") && m.href !== "/dashboard"
    );

  if (!mod) {
    return (
      <div className="p-6 text-center text-slate-500 text-sm">
        القسم المطلوب غير متوفر.
      </div>
    );
  }

  return <QuickActionsGridView moduleId={mod.id} />;
}
