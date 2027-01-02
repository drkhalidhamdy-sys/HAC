'use client';

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SYSTEM_NAVIGATION } from "@/lib/navigation";
import { canAccessModule, canAccessSubModule, getRoleMeta } from "@/lib/permissions";
import { useAuth } from "@/components/AuthProvider";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import {
  LayoutDashboard, Briefcase, CalendarCheck, Users, Stethoscope,
  Building2, Megaphone, Calculator, Landmark, Package, Wrench,
  ShieldCheck, UserCog, Bot, Crown, BarChart3, Settings,
  ChevronDown, ChevronLeft, Menu, X, LogOut, Sparkles
} from "lucide-react";

const ICON_MAP: Record<string, any> = {
  LayoutDashboard, Briefcase, CalendarCheck, Users, Stethoscope,
  Building2, Megaphone, Calculator, Landmark, Package, Wrench,
  ShieldCheck, UserCog, Bot, Crown, BarChart3, Settings,
};

export default function Navbar({
  centerName = "المركز الطبي المتكامل",
  logoUrl = "",
  onSwitchToClean,
  mobileOpen: externalMobileOpen,
  onMobileOpenChange,
}: {
  centerName?: string;
  logoUrl?: string;
  onSwitchToClean?: () => void;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
} = {}) {
  const pathname = usePathname();
  const { user, dbUser, signOutUser } = useAuth();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const [internalMobileOpen, setInternalMobileOpen] = useState(false);

  const mobileOpen =
    externalMobileOpen !== undefined ? externalMobileOpen : internalMobileOpen;
  const setMobileOpen = (open: boolean) => {
    if (onMobileOpenChange) {
      onMobileOpenChange(open);
    } else {
      setInternalMobileOpen(open);
    }
  };

  const visibleNavigation = dbUser
    ? SYSTEM_NAVIGATION.filter((item) =>
        canAccessModule(dbUser.role, dbUser.permissions, item.id)
      ).map((item) => ({
        ...item,
        children: item.children.filter((sub) =>
          canAccessSubModule(dbUser.role, dbUser.permissions, item.id, sub.id)
        ),
      }))
    : [];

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
      {visibleNavigation.map((item) => {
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
                className="flex-1 flex items-center gap-2.5 px-3 py-2.5 nav-main-link font-bold min-w-0"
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
                      className={`block px-2.5 py-1.5 rounded-lg nav-submenu-link transition ${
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

  const renderUserFooter = () =>
    user ? (
      <div className="p-3 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <Link
          href="/dashboard/workspace/profile"
          onClick={() => setMobileOpen(false)}
          title="الملف الشخصي"
          className="flex items-center gap-2.5 min-w-0 flex-1 group"
        >
          <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 text-xs font-black">
            {dbUser?.avatarUrl ? (
              <img
                src={dbUser.avatarUrl}
                alt={dbUser.fullName || "المستخدم"}
                className="w-full h-full object-cover"
              />
            ) : (
              (dbUser?.fullName || user.displayName || user.email || "م")
                .trim()
                .charAt(0)
            )}
          </div>
          <div className="min-w-0">
            <div
              className="text-xs font-bold text-slate-800 group-hover:text-teal-700 truncate transition-colors"
              title={dbUser?.fullName || user.displayName || user.email || undefined}
            >
              {dbUser?.systemSignature?.trim() || dbUser?.fullName || user.displayName || user.email}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {dbUser ? getRoleMeta(dbUser.role).label : user.email}
            </div>
          </div>
        </Link>
        <button
          onClick={signOutUser}
          title="تسجيل الخروج"
          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    ) : null;

  const renderCleanSwitch = () =>
    onSwitchToClean ? (
      <div className="px-3 py-2.5 border-t border-slate-100 bg-sky-50/50">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onSwitchToClean();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white hover:bg-sky-50 border border-sky-200 text-[#0284c7] text-xs font-bold transition cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>تفعيل الواجهة المبسطة النظيفة</span>
        </button>
      </div>
    ) : null;

  return (
    <>
      {/* شريط الموبايل العلوي */}
      <div className="mobile-chrome-top md:hidden print:hidden flex items-center justify-between gap-2 border-b px-3.5 py-2.5 sticky top-0 z-40">
        <div className="flex items-center gap-2 min-w-0">
          {logoUrl && (
            <img
              src={logoUrl}
              alt={centerName}
              className="w-7 h-7 rounded-lg object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
            />
          )}
          <span className="font-bold text-slate-800 text-sm truncate">{centerName}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="فتح القائمة"
            className="p-2 rounded-lg bg-white/80 border border-slate-200/80 text-slate-700"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* القائمة الجانبية للديسكتوب والشاشات المتوسطة */}
      <aside className="hidden md:flex md:flex-col w-64 lg:w-72 bg-white border-l border-slate-200 h-screen sticky top-0 shrink-0 print:hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={centerName}
                className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="font-black text-base text-teal-700 truncate" title={centerName}>
                {centerName}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">نظام ERP الطبي والإداري</div>
            </div>
          </div>
          <Link
            href="/"
            title="عرض الموقع الإلكتروني للمركز"
            className="text-[11px] font-bold text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 px-2.5 py-1.5 rounded-lg transition shrink-0 whitespace-nowrap"
          >
            الموقع
          </Link>
        </div>
        {renderNavItems()}
        {renderCleanSwitch()}
        {renderUserFooter()}
      </aside>

      {/* القائمة الجانبية للموبايل */}
      {mobileOpen && (
        <div
          className="md:hidden print:hidden fixed inset-0 z-50 bg-black/40 flex"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="mobile-chrome-surface w-72 h-full flex flex-col shadow-xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200/80 flex justify-between items-center">
              <span className="font-bold text-teal-700 text-sm">القائمة الرئيسية</span>
              <button onClick={() => setMobileOpen(false)} aria-label="إغلاق القائمة">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {renderNavItems()}
            {renderCleanSwitch()}
            <div className="px-3 py-2 border-t border-slate-200/70">
              <PWAInstallButton variant="sidebar" />
            </div>
            {renderUserFooter()}
          </aside>
        </div>
      )}
    </>
  );
}
