'use client';

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import {
  LayoutDashboard, Briefcase, CalendarCheck, Users, Stethoscope,
  Building2, Megaphone, Calculator, Landmark, Package, Wrench,
  ShieldCheck, UserCog, Bot, Crown, BarChart3, Settings,
  ChevronDown, ChevronLeft, Menu, X
} from "lucide-react";

const ICON_MAP: Record<string, any> = {
  LayoutDashboard, Briefcase, CalendarCheck, Users, Stethoscope,
  Building2, Megaphone, Calculator, Landmark, Package, Wrench,
  ShieldCheck, UserCog, Bot, Crown, BarChart3, Settings,
};

export default function Navbar() {
  const pathname = usePathname();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const [mobileOpen, setMobileOpen] = useState(false);

  // فتح القائمة المنسدلة تلقائياً للقسم النشط حالياً
  useEffect(() => {
    const activeParent = SYSTEM_NAVIGATION.find(
      (item) =>
        item.href !== "/dashboard" &&
        (pathname === item.href ||
          pathname.startsWith(item.href + "/") ||
          item.children.some((c) => pathname === c.href || pathname.startsWith(c.href + "/")))
    );
    if (activeParent) {
      setOpenMenus((prev) => ({ ...prev, [activeParent.id]: true }));
    }
  }, [pathname]);

  const toggleMenu = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNavItems = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {SYSTEM_NAVIGATION.map((item) => {
        const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
        const hasChildren = item.children.length > 0;
        const isMainActive =
          pathname === item.href ||
          (item.href !== "/dashboard" && pathname.startsWith(item.href + "/")) ||
          item.children.some((c) => pathname === c.href);
        const isOpen = !!openMenus[item.id];

        return (
          <div key={item.id} className="space-y-0.5">
            <div
              className={`flex items-center justify-between rounded-xl transition ${
                isMainActive
                  ? "bg-teal-600 text-white shadow-sm"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {/* النقر على القسم الرئيسي يفتح شاشته التجميعية */}
              <Link
                href={item.href}
                onClick={() => {
                  if (hasChildren) {
                    setOpenMenus((prev) => ({ ...prev, [item.id]: true }));
                  }
                  setMobileOpen(false);
                }}
                className="flex-1 flex items-center gap-2.5 px-3 py-2.5 text-xs font-bold"
              >
                <Icon className={`w-4 h-4 shrink-0 ${isMainActive ? "text-white" : "text-[#0284c7]"}`} />
                <span className="truncate">
                  {item.number !== "0" ? `${item.number}. ` : ""}
                  {item.label}
                </span>
              </Link>

              {/* زر فتح/غلق القائمة المنسدلة */}
              {hasChildren && (
                <button
                  onClick={(e) => toggleMenu(item.id, e)}
                  className={`p-2 rounded-lg transition ${
                    isMainActive ? "hover:bg-teal-700 text-white" : "hover:bg-slate-200 text-slate-400"
                  }`}
                  title="عرض الأقسام الفرعية"
                >
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronLeft className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {/* القائمة الفرعية المنسدلة */}
            {hasChildren && isOpen && (
              <div className="mr-4 pr-3 border-r-2 border-teal-100 space-y-0.5 py-1">
                {item.children.map((sub) => {
                  const isSubActive = pathname === sub.href;
                  return (
                    <Link
                      key={`${sub.id}-${sub.href}`}
                      href={sub.href}
                      onClick={() => setMobileOpen(false)}
                      className={`block px-2.5 py-1.5 rounded-lg text-[11px] transition ${
                        isSubActive
                          ? "bg-teal-50 text-teal-800 font-bold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-teal-700"
                      }`}
                    >
                      • {sub.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* شريط الموبايل العلوي */}
      <div className="lg:hidden flex items-center justify-between bg-white border-b border-slate-200 px-4 py-3 sticky top-0 z-40">
        <span className="font-bold text-slate-800 text-sm">نظام إدارة المركز الطبي ERP</span>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg bg-slate-100 text-slate-700"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* القائمة الجانبية للديسكتوب */}
      <aside className="hidden lg:flex lg:flex-col w-72 bg-white border-l border-slate-200 h-screen sticky top-0 shrink-0">
        <div className="p-4 border-b border-slate-100">
          <div className="font-black text-base text-teal-700">المركز الطبي المتكامل</div>
          <div className="text-[11px] text-slate-400 mt-0.5">نظام ERP الطبي والإداري</div>
        </div>
        {renderNavItems()}
      </aside>

      {/* القائمة الجانبية للموبايل */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40 flex">
          <aside className="w-72 bg-white h-full flex flex-col shadow-xl">
            <div className="p-4 border-b flex justify-between items-center">
              <span className="font-bold text-teal-700 text-sm">القائمة الرئيسية</span>
              <button onClick={() => setMobileOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {renderNavItems()}
          </aside>
        </div>
      )}
    </>
  );
}
