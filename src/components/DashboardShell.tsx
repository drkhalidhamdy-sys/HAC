'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bot,
  Briefcase,
  Building2,
  Calculator,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  CornerDownLeft,
  Crown,
  Globe,
  Landmark,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Package,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCog,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import MobileBottomNav from '@/components/MobileBottomNav';
import { MobileInstallBanner, PWAInstallButton } from '@/components/PWAInstallButton';
import { useAuth } from '@/components/AuthProvider';
import {
  AppearancePreferences,
  DEFAULT_APPEARANCE,
  UiLayoutId,
  applyAppearanceToDocument,
  readLocalAppearance,
  sanitizeAppearance,
} from '@/lib/appearance';
import { getAuthHeaders } from '@/lib/firebase';
import { MainModuleItem, SYSTEM_NAVIGATION, SubModuleItem } from '@/lib/navigation';
import {
  canAccessModule,
  canAccessRoute,
  canAccessSubModule,
  getFirstAllowedRoute,
  getRoleMeta,
} from '@/lib/permissions';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ICON_MAP: Record<string, any> = {
  LayoutDashboard,
  Briefcase,
  CalendarCheck,
  Users,
  Stethoscope,
  Building2,
  Megaphone,
  Calculator,
  Landmark,
  Package,
  Wrench,
  ShieldCheck,
  UserCog,
  Bot,
  Crown,
  BarChart3,
  Settings,
};

const CLEAN_NAV_GROUPS: { id: string; label: string; moduleIds: string[] }[] = [
  {
    id: 'daily',
    label: 'العمل اليومي',
    moduleIds: ['dashboard', 'workspace', 'appointments', 'patients', 'doctors'],
  },
  {
    id: 'clinics',
    label: 'العيادات والتسويق',
    moduleIds: ['specialties', 'crm'],
  },
  {
    id: 'operations',
    label: 'المالية والتشغيل',
    moduleIds: ['invoices', 'finance', 'inventory', 'equipment'],
  },
  {
    id: 'admin',
    label: 'الإدارة والنظام',
    moduleIds: ['hr', 'government', 'management', 'reports', 'ai', 'settings'],
  },
];

interface CommandEntry {
  id: string;
  label: string;
  parentLabel: string;
  description: string;
  href: string;
  iconName: string;
}

export default function DashboardShell({
  children,
  initialCenterName,
  initialLogoUrl,
}: {
  children: React.ReactNode;
  initialCenterName?: string;
  initialLogoUrl?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, dbUser, signOutUser } = useAuth();

  const [centerName, setCenterName] = useState<string>(
    initialCenterName?.trim() || 'المركز الطبي المتكامل'
  );
  const [logoUrl, setLogoUrl] = useState<string>(initialLogoUrl?.trim() || '');
  const [uiLayout, setUiLayout] = useState<UiLayoutId>('clean');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [sidebarSearch, setSidebarSearch] = useState('');

  useEffect(() => {
    if (initialCenterName?.trim()) {
      setCenterName(initialCenterName.trim());
    }
  }, [initialCenterName]);

  useEffect(() => {
    setLogoUrl(initialLogoUrl?.trim() || '');
  }, [initialLogoUrl]);

  useEffect(() => {
    const onCenterProfileUpdated = (e: Event) => {
      const detail = (
        e as CustomEvent<{ centerName?: string; logoUrl?: string }>
      ).detail;
      if (detail?.centerName && detail.centerName.trim()) {
        setCenterName(detail.centerName.trim());
      }
      if (typeof detail?.logoUrl === 'string') {
        setLogoUrl(detail.logoUrl.trim());
      }
    };
    window.addEventListener('center-profile-updated', onCenterProfileUpdated);
    return () =>
      window.removeEventListener('center-profile-updated', onCenterProfileUpdated);
  }, []);

  // Global Command Palette (Ctrl + K)
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandCursor, setCommandCursor] = useState(0);
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  // Sync uiLayout with localStorage & AppearanceProvider events
  useEffect(() => {
    const local = readLocalAppearance();
    if (local?.uiLayout) {
      setUiLayout(local.uiLayout);
      document.documentElement.dataset.uiLayout = local.uiLayout;
    } else {
      document.documentElement.dataset.uiLayout = DEFAULT_APPEARANCE.uiLayout;
    }

    try {
      const savedCollapsed = window.localStorage.getItem(
        'medical_erp_clean_sidebar_collapsed'
      );
      if (savedCollapsed === '1') setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }

    const onAppearanceChange = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePreferences>).detail;
      if (detail?.uiLayout) {
        setUiLayout(detail.uiLayout);
      }
    };

    window.addEventListener('appearance-change', onAppearanceChange);
    return () =>
      window.removeEventListener('appearance-change', onAppearanceChange);
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K for quick screen search in Clean Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        setCommandQuery('');
        setCommandCursor(0);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (commandOpen) {
      setTimeout(() => commandInputRef.current?.focus(), 30);
    }
  }, [commandOpen]);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          'medical_erp_clean_sidebar_collapsed',
          next ? '1' : '0'
        );
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSwitchLayout = useCallback(async (nextLayout: UiLayoutId) => {
    setUiLayout(nextLayout);
    const current = readLocalAppearance() || DEFAULT_APPEARANCE;
    const updated = sanitizeAppearance({ ...current, uiLayout: nextLayout });
    applyAppearanceToDocument(updated, true);

    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      await fetch('/api/settings/appearance', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ appearance: updated }),
      });
    } catch {
      // local preference already applied immediately
    }
  }, []);

  // Permission-filtered navigation (fail-closed until dbUser permissions are loaded)
  const visibleNavigation = useMemo<MainModuleItem[]>(() => {
    if (!dbUser) return [];
    return SYSTEM_NAVIGATION.filter((item) =>
      canAccessModule(dbUser.role, dbUser.permissions, item.id)
    ).map((item) => ({
      ...item,
      children: item.children.filter((sub) =>
        canAccessSubModule(dbUser.role, dbUser.permissions, item.id, sub.id)
      ),
    }));
  }, [dbUser]);

  // Strict route-level access check for the current pathname
  const isRouteAllowed = useMemo(() => {
    if (!dbUser) return false;
    return canAccessRoute(dbUser.role, dbUser.permissions, pathname || '/dashboard');
  }, [dbUser, pathname]);

  const fallbackAllowedRoute = useMemo(() => {
    if (!dbUser) return '/dashboard';
    return getFirstAllowedRoute(dbUser.role, dbUser.permissions);
  }, [dbUser]);

  const shouldAutoRedirectDashboardHome =
    Boolean(dbUser) &&
    !isRouteAllowed &&
    pathname === '/dashboard' &&
    fallbackAllowedRoute !== pathname;

  useEffect(() => {
    if (shouldAutoRedirectDashboardHome) {
      router.replace(fallbackAllowedRoute);
    }
  }, [shouldAutoRedirectDashboardHome, fallbackAllowedRoute, router]);

  const renderProtectedContent = () => {
    if (!dbUser || shouldAutoRedirectDashboardHome) {
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#0284c7]" />
          <p className="text-xs font-bold">
            {shouldAutoRedirectDashboardHome
              ? 'جاري توجيهك إلى مساحتك الخاصة...'
              : 'جاري التحقق من صلاحيات الوصول...'}
          </p>
        </div>
      );
    }

    if (!isRouteAllowed) {
      return (
        <div className="min-h-[70vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-black text-slate-900">
                ليس لديك صلاحية الوصول إلى هذه الشاشة
              </h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                تم تقييد صلاحيات حسابك من قبل إدارة النظام بحيث لا يمكنك فتح هذا القسم أو تنفيذ عمليات بداخله.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              {fallbackAllowedRoute !== pathname && (
                <Link
                  href={fallbackAllowedRoute}
                  className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black transition shadow-sm"
                >
                  العودة إلى الشاشة المتاحة لك
                </Link>
              )}
              <button
                type="button"
                onClick={() => router.back()}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                رجوع للخلف
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  };

  // Identify currently active main module & sub-module
  const activeContext = useMemo<{
    main: MainModuleItem | null;
    sub: SubModuleItem | null;
  }>(() => {
    for (const item of visibleNavigation) {
      const exactSub = item.children.find(
        (c) => pathname === c.href || pathname.startsWith(c.href + '/')
      );
      if (exactSub) return { main: item, sub: exactSub };
    }
    for (const item of visibleNavigation) {
      if (
        pathname === item.href ||
        (item.href !== '/dashboard' && pathname.startsWith(item.href + '/'))
      ) {
        return { main: item, sub: null };
      }
    }
    return { main: visibleNavigation[0] || null, sub: null };
  }, [visibleNavigation, pathname]);

  // Auto-expand active module in clean sidebar
  useEffect(() => {
    if (activeContext.main && activeContext.main.children.length > 0) {
      setOpenGroups((prev) => ({ ...prev, [activeContext.main!.id]: true }));
    }
  }, [activeContext.main]);

  // Build grouped sidebar items
  const groupedModules = useMemo(() => {
    const map = new Map(visibleNavigation.map((m) => [m.id, m]));
    const assigned = new Set<string>();
    const q = sidebarSearch.trim().toLowerCase();

    const groups = CLEAN_NAV_GROUPS.map((grp) => {
      const items = grp.moduleIds
        .map((id) => map.get(id))
        .filter((m): m is MainModuleItem => {
          if (!m) return false;
          assigned.add(m.id);
          if (!q) return true;
          const mainHit =
            m.label.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q);
          const childHit = m.children.some((c) =>
            c.label.toLowerCase().includes(q)
          );
          return mainHit || childHit;
        });
      return { ...grp, items };
    }).filter((g) => g.items.length > 0);

    // Preserve any future/uncategorized modules automatically
    const leftovers = visibleNavigation.filter((m) => {
      if (assigned.has(m.id)) return false;
      if (!q) return true;
      return (
        m.label.toLowerCase().includes(q) ||
        m.children.some((c) => c.label.toLowerCase().includes(q))
      );
    });
    if (leftovers.length > 0) {
      groups.push({
        id: 'other',
        label: 'أقسام أخرى',
        moduleIds: leftovers.map((m) => m.id),
        items: leftovers,
      });
    }

    return groups;
  }, [visibleNavigation, sidebarSearch]);

  // Build flat searchable Command Palette entries across ALL main & sub modules
  const commandEntries = useMemo<CommandEntry[]>(() => {
    const list: CommandEntry[] = [];
    for (const mod of visibleNavigation) {
      list.push({
        id: `mod:${mod.id}`,
        label: mod.label,
        parentLabel: 'قسم رئيسي',
        description: mod.description,
        href: mod.href,
        iconName: mod.iconName,
      });
      for (const sub of mod.children) {
        if (sub.isQuickAction) continue;
        list.push({
          id: `sub:${mod.id}:${sub.id}:${sub.href}`,
          label: sub.label,
          parentLabel: mod.label,
          description: sub.description || mod.label,
          href: sub.href,
          iconName: mod.iconName,
        });
      }
    }
    return list;
  }, [visibleNavigation]);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return commandEntries.slice(0, 14);
    return commandEntries
      .filter((entry) => {
        const hay = `${entry.label} ${entry.parentLabel} ${entry.description}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 20);
  }, [commandEntries, commandQuery]);

  const navigateFromCommand = (entry: CommandEntry) => {
    setCommandOpen(false);
    setCommandQuery('');
    router.push(entry.href);
  };

  // Contextual sub-module tabs for active main section (excluding quick-action duplicate link)
  const contextualSubModules = useMemo(() => {
    if (!activeContext.main) return [];
    return activeContext.main.children.filter((c) => !c.isQuickAction);
  }, [activeContext.main]);

  // ==========================================================================
  // CLASSIC MODE (Original Layout 100% Preserved + 1-Click Switch Back)
  // ==========================================================================
  if (uiLayout === 'classic') {
    return (
      <div
        className="min-h-screen bg-[#f8fafc] flex flex-col md:flex-row"
        dir="rtl"
      >
        <Navbar
          centerName={centerName}
          logoUrl={logoUrl}
          onSwitchToClean={() => handleSwitchLayout('clean')}
          mobileOpen={mobileOpen}
          onMobileOpenChange={setMobileOpen}
        />
        <main className="mobile-safe-edges flex-1 min-h-screen w-full min-w-0 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-0">
          <MobileInstallBanner />
          {renderProtectedContent()}
        </main>
        <MobileBottomNav onOpenMenu={() => setMobileOpen(true)} />
      </div>
    );
  }

  // ==========================================================================
  // CLEAN MINIMALIST MODE
  // ==========================================================================
  const renderCleanSidebarBody = (isMobileDrawer = false) => {
    const isNarrow = sidebarCollapsed && !isMobileDrawer;
    const q = sidebarSearch.trim().toLowerCase();

    return (
      <>
        {/* Brand Header */}
        <div
          className={`h-14 border-b border-slate-200/80 flex items-center justify-between shrink-0 ${
            isNarrow ? 'px-2 justify-center' : 'px-4'
          }`}
        >
          {isNarrow ? (
            <Link
              href="/dashboard"
              title={centerName}
              className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center font-black text-sm overflow-hidden border border-slate-200/70"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={centerName}
                  className="w-full h-full object-contain p-0.5 bg-white"
                />
              ) : (
                centerName.trim().charAt(0) || 'م'
              )}
            </Link>
          ) : (
            <Link
              href="/dashboard"
              onClick={() => setMobileOpen(false)}
              title={centerName}
              className="flex items-center gap-2.5 min-w-0"
            >
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={centerName}
                  className="w-8 h-8 rounded-lg object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
                />
              )}
              <span className="font-bold text-sm text-slate-900 tracking-tight truncate">
                {centerName}
              </span>
            </Link>
          )}

          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Inline Sidebar Filter (when expanded) */}
        {!isNarrow && (
          <div className="px-3 pt-3 pb-1 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="تصفية الأقسام..."
                className="w-full pr-8 pl-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:border-[#0284c7] transition-colors"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
          {groupedModules.map((group) => (
            <div key={group.id} className="space-y-1">
              {!isNarrow && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
                  {group.label}
                </div>
              )}

              {group.items.map((item) => {
                const Icon = ICON_MAP[item.iconName] || LayoutDashboard;
                const nonQuickChildren = item.children.filter(
                  (c) => !c.isQuickAction
                );
                const hasChildren = nonQuickChildren.length > 0;
                const isMainActive = activeContext.main?.id === item.id;
                const isExpanded = Boolean(q) || Boolean(openGroups[item.id]);

                const visibleChildren = q
                  ? nonQuickChildren.filter(
                      (c) =>
                        c.label.toLowerCase().includes(q) ||
                        item.label.toLowerCase().includes(q)
                    )
                  : nonQuickChildren;

                return (
                  <div key={item.id} className="space-y-0.5">
                    <div
                      className={`group flex items-center rounded-xl transition-colors ${
                        isMainActive
                          ? 'bg-sky-50/90 text-[#0284c7]'
                          : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                      }`}
                    >
                      <Link
                        href={item.href}
                        title={item.label}
                        onClick={() => {
                          if (hasChildren) {
                            setOpenGroups((prev) => ({
                              ...prev,
                              [item.id]: true,
                            }));
                          }
                          setMobileOpen(false);
                        }}
                        className={`flex-1 flex items-center gap-2.5 nav-main-link min-w-0 ${
                          isNarrow
                            ? 'justify-center py-2.5 px-2'
                            : 'px-2.5 py-2'
                        } ${isMainActive ? 'font-bold' : 'font-medium'}`}
                      >
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 ${
                            isMainActive
                              ? 'text-[#0284c7]'
                              : 'text-slate-400 group-hover:text-slate-600'
                          }`}
                        />
                        {!isNarrow && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </Link>

                      {!isNarrow && hasChildren && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpenGroups((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }));
                          }}
                          className="p-1.5 ml-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                          aria-label={`توسيع ${item.label}`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronLeft className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {!isNarrow && hasChildren && isExpanded && (
                      <div className="mr-5 pr-2.5 border-r border-slate-200 space-y-0.5 py-0.5">
                        {visibleChildren.map((sub) => {
                          const isSubActive =
                            pathname === sub.href ||
                            pathname.startsWith(sub.href + '/');
                          return (
                            <Link
                              key={`${sub.id}-${sub.href}`}
                              href={sub.href}
                              onClick={() => setMobileOpen(false)}
                              className={`block px-2.5 py-1.5 rounded-lg nav-submenu-link transition-colors truncate ${
                                isSubActive
                                  ? 'bg-slate-900 text-white font-semibold'
                                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                              }`}
                            >
                              {sub.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        {/* User Footer */}
        {user && (
          <div
            className={`p-3 border-t border-slate-200/80 flex items-center gap-2 shrink-0 ${
              isNarrow ? 'flex-col justify-center' : 'justify-between'
            }`}
          >
            <Link
              href="/dashboard/workspace/profile"
              onClick={() => setMobileOpen(false)}
              title="الملف الشخصي"
              className={`flex items-center gap-2.5 min-w-0 group ${
                isNarrow ? 'justify-center' : 'flex-1'
              }`}
            >
              <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 text-xs font-black">
                {dbUser?.avatarUrl ? (
                  <img
                    src={dbUser.avatarUrl}
                    alt={dbUser.fullName || 'المستخدم'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (dbUser?.fullName || user.displayName || user.email || 'م')
                    .trim()
                    .charAt(0)
                )}
              </div>
              {!isNarrow && (
                <div className="min-w-0">
                  <div
                    className="text-xs font-bold text-slate-800 group-hover:text-teal-700 truncate transition-colors"
                    title={dbUser?.fullName || user.displayName || user.email || undefined}
                  >
                    {dbUser?.systemSignature?.trim() || dbUser?.fullName || user.displayName || user.email}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {dbUser ? getRoleMeta(dbUser.role).label : user.email}
                  </div>
                </div>
              )}
            </Link>
            <button
              type="button"
              onClick={signOutUser}
              title="تسجيل الخروج"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
        {isMobileDrawer && (
          <div className="mobile-chrome-surface p-3 border-t pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <PWAInstallButton variant="sidebar" />
          </div>
        )}
      </>
    );
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] flex" dir="rtl">
      {/* Desktop Clean Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col bg-white border-l border-slate-200/90 h-screen sticky top-0 shrink-0 transition-[width] duration-200 print:hidden ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        {renderCleanSidebarBody(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-900/40 flex print:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="mobile-chrome-surface w-72 h-full flex flex-col shadow-xl pt-[env(safe-area-inset-top)]"
            onClick={(e) => e.stopPropagation()}
          >
            {renderCleanSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Minimal 3-Zone Top Header Bar */}
        <header className="mobile-chrome-top min-h-14 md:h-14 bg-white border-b border-slate-200/90 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 print:hidden">
          {/* Zone 1: Collapse Toggle + Clean Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={toggleSidebarCollapse}
              title={sidebarCollapsed ? 'توسيع القائمة' : 'طي القائمة'}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {sidebarCollapsed ? (
                <PanelRightOpen className="w-4 h-4" />
              ) : (
                <PanelRightClose className="w-4 h-4" />
              )}
            </button>

            <div className="flex items-center gap-1.5 text-sm min-w-0">
              {activeContext.main ? (
                <>
                  <Link
                    href={activeContext.main.href}
                    className={`truncate whitespace-nowrap hover:text-[#0284c7] transition-colors ${
                      activeContext.sub
                        ? 'text-slate-500 font-medium'
                        : 'text-slate-900 font-bold'
                    }`}
                  >
                    {activeContext.main.label}
                  </Link>
                  {activeContext.sub && (
                    <>
                      <span className="text-slate-300">/</span>
                      <span className="text-slate-900 font-bold truncate">
                        {activeContext.sub.label}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span className="text-slate-900 font-bold truncate">
                  لوحة التحكم
                </span>
              )}
            </div>
          </div>

          {/* Zone 2: Quick Global Search (Ctrl + K) */}
          <button
            type="button"
            onClick={() => {
              setCommandOpen(true);
              setCommandQuery('');
              setCommandCursor(0);
            }}
            className="hidden sm:flex items-center justify-between gap-3 w-full max-w-sm px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/90 text-xs text-slate-500 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">
                انتقل سريعاً لأي قسم أو مهمة...
              </span>
            </span>
            <kbd className="font-mono text-[10px] text-slate-400 bg-white border border-slate-200 rounded px-1.5 py-0.5 shrink-0">
              Ctrl+K
            </kbd>
          </button>

          {/* Zone 3: Instant 1-Click Revert to Classic Layout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCommandOpen(true);
                setCommandQuery('');
                setCommandCursor(0);
              }}
              className="sm:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="بحث سريع"
            >
              <Search className="w-4 h-4" />
            </button>

            <Link
              href="/"
              title="عرض الموقع الإلكتروني العام للمركز"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>موقع المركز</span>
            </Link>

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() => handleSwitchLayout('classic')}
              title="الرجوع إلى الواجهة الكلاسيكية السابقة في أي وقت"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span className="hidden lg:inline">الرجوع للوضع السابق</span>
              <span className="lg:hidden">الكلاسيكي</span>
            </button>
          </div>
        </header>

        {/* Contextual Horizontal Sub-Section Strip (Zero-Hunt Switching) */}
        {isRouteAllowed && contextualSubModules.length > 1 && (
          <div className="mobile-chrome-surface bg-white border-b border-slate-200/80 px-4 lg:px-6 overflow-x-auto print:hidden">
            <div className="flex items-center gap-1">
              {contextualSubModules.map((sub) => {
                const isActive =
                  pathname === sub.href ||
                  pathname.startsWith(sub.href + '/');
                return (
                  <Link
                    key={`${sub.id}-${sub.href}`}
                    href={sub.href}
                    className={`px-3 py-2.5 text-xs border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-[#0284c7] text-[#0284c7] font-bold'
                        : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {sub.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* Mobile Install Prompt Banner */}
        <MobileInstallBanner />

        {/* Clean Workspace Content */}
        <main className="clean-workspace-main mobile-safe-edges flex-1 w-full min-w-0 px-3 py-4 sm:px-6 sm:py-5 lg:px-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-6">
          {renderProtectedContent()}
        </main>
      </div>

      {/* Sticky Mobile Bottom Navigation Bar */}
      <MobileBottomNav onOpenMenu={() => setMobileOpen(true)} />

      {/* Global Command Search Modal (Ctrl + K) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-start justify-center pt-[12vh] px-4 print:hidden"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#0284c7] shrink-0" />
              <input
                ref={commandInputRef}
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  setCommandCursor(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCommandCursor((c) =>
                      Math.min(filteredCommands.length - 1, c + 1)
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCommandCursor((c) => Math.max(0, c - 1));
                  } else if (
                    e.key === 'Enter' &&
                    filteredCommands[commandCursor]
                  ) {
                    e.preventDefault();
                    navigateFromCommand(filteredCommands[commandCursor]);
                  }
                }}
                placeholder="ابحث باسم أي قسم أو شاشة (مثل: الفواتير، كشف الإيرادات، المرضى، النسخ الاحتياطي)..."
                className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {filteredCommands.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  لا توجد شاشة مطابقة لبحثك.
                </div>
              ) : (
                filteredCommands.map((entry, idx) => {
                  const Icon = ICON_MAP[entry.iconName] || Sparkles;
                  const active = idx === commandCursor;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setCommandCursor(idx)}
                      onClick={() => navigateFromCommand(entry)}
                      className={`w-full px-4 py-3 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[#0284c7]' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {entry.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {entry.parentLabel} · {entry.description}
                          </div>
                        </div>
                      </div>
                      {active && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span>التنقل بالأسهم ↑ ↓ وفتح بالزر Enter</span>
              <button
                type="button"
                onClick={() => {
                  setCommandOpen(false);
                  handleSwitchLayout('classic');
                }}
                className="text-[#0284c7] font-semibold hover:underline cursor-pointer"
              >
                التبديل للواجهة الكلاسيكية
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
