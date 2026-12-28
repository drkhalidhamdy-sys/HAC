'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Check,
  CreditCard,
  AlertCircle,
  TrendingDown,
  Wallet,
  Stethoscope,
  Clock,
  TrendingUp,
  RotateCcw,
  Sparkles,
  Vault,
  Receipt,
  Activity,
  Package,
  Calendar,
  Loader2,
  LayoutGrid,
  Search,
  Trash2,
  ShieldCheck,
  ArrowUpLeft,
} from "lucide-react";
import type { RevenueExpensePoint } from "./page";
import { useAuth } from "@/components/AuthProvider";
import { getAuthHeaders } from "@/lib/firebase";
import {
  PastelKpiCard,
  useReportCardsStyle,
  type PastelTone,
} from "@/components/PastelReportKit";
import {
  DASHBOARD_WIDGET_DEFINITIONS,
  resolveAllowedDashboardWidgetIds,
  SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS,
  type DashboardWidgetId,
} from "@/lib/dashboard-widgets";
import {
  WORKSPACE_CARD_CATALOG,
  WORKSPACE_CARD_MAP,
  WORKSPACE_SECTIONS_META,
  type WorkspaceCardRuntimeData,
} from "@/lib/workspace-cards";
import { WORKSPACE_CARD_ICONS } from "@/components/WorkspaceCardsCustomizer";

function formatEgp(val: number): string {
  return `EGP ${Number(val || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatAptStatus(status: string): string {
  switch (status) {
    case "SCHEDULED":
      return "محجوز";
    case "ARRIVED":
      return "وصل وفي الانتظار";
    case "IN_PROGRESS":
      return "قيد الكشف";
    case "COMPLETED":
      return "مكتمل";
    case "CANCELLED":
      return "ملغي";
    default:
      return status || "محجوز";
  }
}

function formatInvoiceStatus(status: string): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "PAID":
      return { label: "مدفوعة", cls: "bg-emerald-50 text-emerald-700" };
    case "PARTIAL":
      return { label: "مدفوعة جزئياً", cls: "bg-sky-50 text-sky-700" };
    case "REFUNDED":
      return { label: "مرتجع", cls: "bg-rose-50 text-rose-700" };
    case "CANCELLED":
      return { label: "ملغاة", cls: "bg-slate-100 text-slate-600" };
    default:
      return { label: "غير مسددة", cls: "bg-amber-50 text-amber-700" };
  }
}

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 18000) return 18000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let nice = 10;
  if (normalized <= 1.8) nice = 1.8;
  else if (normalized <= 2) nice = 2;
  else if (normalized <= 4) nice = 4;
  else if (normalized <= 6) nice = 6;
  else if (normalized <= 8) nice = 8;
  return Math.ceil(nice * magnitude);
}

interface WidgetsRuntimePayload {
  stats: Record<string, number>;
  chartSeries: RevenueExpensePoint[];
  appointments: any[];
  safes: any[];
  invoices: any[];
  expenses: any[];
  lowStockItems: any[];
}

const EMPTY_WIDGETS_DATA: WidgetsRuntimePayload = {
  stats: {},
  chartSeries: [],
  appointments: [],
  safes: [],
  invoices: [],
  expenses: [],
  lowStockItems: [],
};

export default function DashboardClient() {
  const { dbUser, loading: authLoading } = useAuth();
  const reportCardsStyle = useReportCardsStyle();
  const isPastelMode = reportCardsStyle === "pastel";

  const [activeWidgets, setActiveWidgets] = useState<DashboardWidgetId[]>([]);
  const [activeCardIds, setActiveCardIds] = useState<string[]>([]);
  const [allowedWidgetIds, setAllowedWidgetIds] = useState<DashboardWidgetId[]>(
    []
  );
  const [allowedCardIds, setAllowedCardIds] = useState<string[]>([]);
  const [allowedSectionIds, setAllowedSectionIds] = useState<string[]>([]);
  const [cardsData, setCardsData] = useState<
    Record<string, WorkspaceCardRuntimeData>
  >({});
  const [widgetsData, setWidgetsData] =
    useState<WidgetsRuntimePayload>(EMPTY_WIDGETS_DATA);
  const [loadingWidgetsData, setLoadingWidgetsData] = useState(false);

  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [customizerSearch, setCustomizerSearch] = useState("");
  const [hoveredPoint, setHoveredPoint] = useState<RevenueExpensePoint | null>(
    null
  );

  const isSuperAdmin = dbUser?.role === "SUPER_ADMIN";

  const loadDashboardPreferences = useCallback(async () => {
    if (!dbUser?.id) return;
    setLoadingPrefs(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/cards", {
        headers,
        cache: "no-store",
      });
      if (!res.ok) {
        const fallbackWidgets = resolveAllowedDashboardWidgetIds(
          dbUser.role,
          dbUser.permissions
        );
        setAllowedWidgetIds(fallbackWidgets);
        setActiveWidgets(
          dbUser.role === "SUPER_ADMIN"
            ? [...SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS]
            : []
        );
        setAllowedCardIds([]);
        setAllowedSectionIds([]);
        setActiveCardIds([]);
        setCardsData({});
        return;
      }

      const data = await res.json();
      const serverAllowedWidgets: DashboardWidgetId[] = Array.isArray(
        data.allowedDashboardWidgetIds
      )
        ? data.allowedDashboardWidgetIds
        : resolveAllowedDashboardWidgetIds(dbUser.role, dbUser.permissions);

      const serverAllowedCards: string[] = Array.isArray(data.allowedCardIds)
        ? data.allowedCardIds
        : [];
      const serverAllowedSections: string[] = Array.isArray(
        data.allowedSectionIds
      )
        ? data.allowedSectionIds
        : [];

      const nextWidgets: DashboardWidgetId[] = Array.isArray(
        data.dashboardHomeWidgets
      )
        ? data.dashboardHomeWidgets
        : dbUser.role === "SUPER_ADMIN"
          ? [...SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS]
          : [];

      const nextCards: string[] = Array.isArray(data.dashboardHomeCards)
        ? data.dashboardHomeCards
        : [];

      setAllowedWidgetIds(serverAllowedWidgets);
      setAllowedCardIds(serverAllowedCards);
      setAllowedSectionIds(serverAllowedSections);
      setActiveWidgets(nextWidgets);
      setActiveCardIds(nextCards);
      setCardsData(
        data.cardsData && typeof data.cardsData === "object"
          ? data.cardsData
          : {}
      );
    } catch {
      const fallbackWidgets = resolveAllowedDashboardWidgetIds(
        dbUser.role,
        dbUser.permissions
      );
      setAllowedWidgetIds(fallbackWidgets);
      setActiveWidgets(
        dbUser.role === "SUPER_ADMIN"
          ? [...SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS]
          : []
      );
      setActiveCardIds([]);
    } finally {
      setLoadingPrefs(false);
    }
  }, [dbUser?.id, dbUser?.role, dbUser?.permissions]);

  useEffect(() => {
    if (authLoading) return;
    if (!dbUser?.id) {
      setLoadingPrefs(false);
      return;
    }
    loadDashboardPreferences();
  }, [authLoading, dbUser?.id, loadDashboardPreferences]);

  const persistDashboardLayout = useCallback(
    async (nextWidgets: DashboardWidgetId[], nextCards: string[]) => {
      const prevWidgets = activeWidgets;
      const prevCards = activeCardIds;
      setActiveWidgets(nextWidgets);
      setActiveCardIds(nextCards);
      setSavingPrefs(true);
      setSaveMessage(null);

      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/workspace/cards", {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({
            scope: "dashboard",
            dashboardHomeWidgets: nextWidgets,
            dashboardHomeCards: nextCards,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setActiveWidgets(prevWidgets);
          setActiveCardIds(prevCards);
          setSaveMessage(data?.error || "تعذر حفظ تخصيص لوحة التحكم");
          return;
        }
        if (Array.isArray(data.dashboardHomeWidgets)) {
          setActiveWidgets(data.dashboardHomeWidgets);
        }
        if (Array.isArray(data.dashboardHomeCards)) {
          setActiveCardIds(data.dashboardHomeCards);
        }
      } catch {
        setActiveWidgets(prevWidgets);
        setActiveCardIds(prevCards);
        setSaveMessage("حدث خطأ أثناء حفظ تخصيص لوحة التحكم");
      } finally {
        setSavingPrefs(false);
      }
    },
    [activeWidgets, activeCardIds]
  );

  const allowedWidgetSet = useMemo(
    () => new Set(allowedWidgetIds),
    [allowedWidgetIds]
  );
  const allowedCardSet = useMemo(
    () => new Set(allowedCardIds),
    [allowedCardIds]
  );
  const allowedSectionSet = useMemo(
    () => new Set(allowedSectionIds),
    [allowedSectionIds]
  );

  const visibleWidgets = useMemo(
    () => activeWidgets.filter((id) => allowedWidgetSet.has(id)),
    [activeWidgets, allowedWidgetSet]
  );

  const visibleWidgetsKey = visibleWidgets.join(",");

  useEffect(() => {
    if (authLoading || loadingPrefs || !dbUser?.id) return;
    if (visibleWidgets.length === 0) {
      setWidgetsData(EMPTY_WIDGETS_DATA);
      setLoadingWidgetsData(false);
      return;
    }

    let cancelled = false;
    setLoadingWidgetsData(true);

    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(
          `/api/dashboard/widgets-data?widgets=${encodeURIComponent(visibleWidgetsKey)}`,
          { headers, cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const payload = await res.json();
        if (cancelled) return;
        setWidgetsData({
          stats:
            payload?.stats && typeof payload.stats === "object"
              ? payload.stats
              : {},
          chartSeries: Array.isArray(payload?.chartSeries)
            ? payload.chartSeries
            : [],
          appointments: Array.isArray(payload?.appointments)
            ? payload.appointments
            : [],
          safes: Array.isArray(payload?.safes) ? payload.safes : [],
          invoices: Array.isArray(payload?.invoices) ? payload.invoices : [],
          expenses: Array.isArray(payload?.expenses) ? payload.expenses : [],
          lowStockItems: Array.isArray(payload?.lowStockItems)
            ? payload.lowStockItems
            : [],
        });
      } catch {
        if (!cancelled) {
          setWidgetsData(EMPTY_WIDGETS_DATA);
        }
      } finally {
        if (!cancelled) {
          setLoadingWidgetsData(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, loadingPrefs, dbUser?.id, visibleWidgets.length, visibleWidgetsKey]);

  const {
    stats,
    chartSeries,
    appointments,
    safes,
    invoices,
    expenses,
    lowStockItems,
  } = widgetsData;

  const visibleCardIds = useMemo(
    () => activeCardIds.filter((id) => allowedCardSet.has(id)),
    [activeCardIds, allowedCardSet]
  );

  const availableWidgets = useMemo(
    () =>
      DASHBOARD_WIDGET_DEFINITIONS.filter((w) => allowedWidgetSet.has(w.id)),
    [allowedWidgetSet]
  );

  const availableSections = useMemo(() => {
    const query = customizerSearch.trim().toLowerCase();
    return WORKSPACE_SECTIONS_META.filter((sec) =>
      allowedSectionSet.has(sec.id)
    )
      .map((sec) => {
        const cards = WORKSPACE_CARD_CATALOG.filter((card) => {
          if (card.sectionId !== sec.id) return false;
          if (!allowedCardSet.has(card.id)) return false;
          if (!query) return true;
          return (
            card.title.toLowerCase().includes(query) ||
            card.description.toLowerCase().includes(query) ||
            sec.label.toLowerCase().includes(query)
          );
        });
        return { ...sec, cards };
      })
      .filter((sec) => sec.cards.length > 0);
  }, [allowedSectionSet, allowedCardSet, customizerSearch]);

  const filteredAvailableWidgets = useMemo(() => {
    const query = customizerSearch.trim().toLowerCase();
    if (!query) return availableWidgets;
    return availableWidgets.filter(
      (w) =>
        w.title.toLowerCase().includes(query) ||
        w.description.toLowerCase().includes(query) ||
        w.sectionLabel.toLowerCase().includes(query)
    );
  }, [availableWidgets, customizerSearch]);

  const totalPermittedCount = availableWidgets.length + allowedCardIds.length;
  const totalSelectedCount = visibleWidgets.length + visibleCardIds.length;
  const isEmptyDashboard = totalSelectedCount === 0;

  const isVisible = (id: DashboardWidgetId) =>
    allowedWidgetSet.has(id) && visibleWidgets.includes(id);

  const toggleWidget = (id: DashboardWidgetId) => {
    if (!allowedWidgetSet.has(id)) return;
    const nextWidgets = visibleWidgets.includes(id)
      ? visibleWidgets.filter((w) => w !== id)
      : [...visibleWidgets, id];
    persistDashboardLayout(nextWidgets, visibleCardIds);
  };

  const toggleLiveCard = (cardId: string) => {
    if (!allowedCardSet.has(cardId)) return;
    const nextCards = visibleCardIds.includes(cardId)
      ? visibleCardIds.filter((c) => c !== cardId)
      : [...visibleCardIds, cardId];
    persistDashboardLayout(visibleWidgets, nextCards);
  };

  const handleSelectAllAllowed = () => {
    persistDashboardLayout([...allowedWidgetIds], [...allowedCardIds]);
  };

  const handleClearDashboard = () => {
    persistDashboardLayout([], []);
  };

  const handleResetSuperAdminDefault = () => {
    const defaults = SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS.filter((id) =>
      allowedWidgetSet.has(id)
    );
    persistDashboardLayout(defaults, []);
  };

  // Chart scaling
  const rawMax = chartSeries.reduce(
    (m, p) => Math.max(m, p.revenue, p.expense),
    0
  );
  const yMax = computeNiceMax(rawMax);
  const yTicks = [yMax, yMax * 0.75, yMax * 0.5, yMax * 0.25, 0].map((v) =>
    Math.round(v)
  );

  const kpiCards: {
    label: string;
    value: string;
    icon: typeof CreditCard;
    tone: PastelTone;
  }[] = [
    {
      label: "إيرادات هذا الشهر",
      value: formatEgp(stats.monthRevenue ?? 0),
      icon: CreditCard,
      tone: "mint",
    },
    {
      label: "المبالغ المستحقة",
      value: formatEgp(stats.totalReceivables ?? 0),
      icon: AlertCircle,
      tone: "amber",
    },
    {
      label: "مصروفات هذا الشهر",
      value: formatEgp(stats.monthExpenses ?? 0),
      icon: TrendingDown,
      tone: "rose",
    },
    {
      label: "صافي السيولة (تراكمي)",
      value: formatEgp(stats.totalSafesBalance ?? 0),
      icon: Wallet,
      tone: "sky",
    },
    {
      label: "مستحقات أطباء لم تُصرف (هذا الشهر)",
      value: formatEgp(stats.unpaidDoctorDuesThisMonth ?? 0),
      icon: Stethoscope,
      tone: "amber",
    },
    {
      label: "مستحقات أطباء في الأشهر السابقة",
      value: formatEgp(stats.unpaidDoctorDuesPrevMonths ?? 0),
      icon: Clock,
      tone: "rose",
    },
    {
      label: "صافي الربح (تراكمي)",
      value: formatEgp(stats.netProfitCumulative ?? 0),
      icon: TrendingUp,
      tone: Number(stats.netProfitCumulative ?? 0) >= 0 ? "mint" : "rose",
    },
  ];

  const permittedSectionLabels = useMemo(() => {
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const sec of WORKSPACE_SECTIONS_META) {
      if (allowedSectionSet.has(sec.id) && !seen.has(sec.label)) {
        seen.add(sec.label);
        labels.push(sec.label);
      }
    }
    return labels;
  }, [allowedSectionSet]);

  // Fail-closed loading state until user permissions and saved dashboard layout are loaded
  if (authLoading || loadingPrefs || !dbUser) {
    return (
      <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div className="text-right">
            <h1 className="text-2xl font-extrabold text-slate-900">
              لوحة التحكم
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              جاري تجهيز لوحتك وفق صلاحيات حسابك...
            </p>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-[#0284c7]" />
          <p className="text-sm font-bold text-slate-600">
            جاري تحميل بطاقات لوحة التحكم المصرح لك بها...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right">
          <h1 className="text-2xl font-extrabold text-slate-900">
            لوحة التحكم
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            مرحباً {dbUser.fullName || ""} — يمكنك إضافة وترتيب البطاقات من
            الأقسام المصرح لك بها فقط
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {(savingPrefs || loadingWidgetsData) && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284c7] bg-sky-50 border border-sky-100 px-3 py-1.5 rounded-xl">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {savingPrefs ? "جاري الحفظ..." : "جاري تحديث البيانات..."}
            </span>
          )}

          {totalPermittedCount > 0 && (
            <button
              type="button"
              onClick={() => setIsCustomizing(!isCustomizing)}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow-xs whitespace-nowrap shrink-0 cursor-pointer ${
                isCustomizing
                  ? "bg-slate-800 text-white"
                  : "bg-white hover:bg-slate-100 text-slate-700 border border-slate-200"
              }`}
            >
              {isCustomizing ? (
                <Check className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4 text-[#0284c7]" />
              )}
              {isCustomizing
                ? "إغلاق التخصيص"
                : isEmptyDashboard
                  ? "إضافة بطاقات للوحة"
                  : `تخصيص لوحتي (${totalSelectedCount})`}
            </button>
          )}
        </div>
      </div>

      {saveMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold px-4 py-3 rounded-2xl flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* Permission-Filtered Customization Panel */}
      {isCustomizing && (
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0284c7]" />
                إضافة وتخصيص بطاقات لوحة التحكم
              </div>
              <p className="text-xs text-slate-500">
                تظهر هنا فقط البطاقات والتقارير التابعة للأقسام التي تملك صلاحية
                الوصول إليها ({totalPermittedCount} بطاقة متاحة).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isSuperAdmin && (
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={handleResetSuperAdminDefault}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-bold transition cursor-pointer"
                >
                  الوضع الافتراضي
                </button>
              )}
              {totalPermittedCount > 0 && (
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={handleSelectAllAllowed}
                  className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-[#0284c7] font-bold flex items-center gap-1 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  إظهار كل المتاح لي
                </button>
              )}
              {totalSelectedCount > 0 && (
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={handleClearDashboard}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  تفريغ اللوحة
                </button>
              )}
            </div>
          </div>

          {totalPermittedCount > 4 && (
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customizerSearch}
                onChange={(e) => setCustomizerSearch(e.target.value)}
                placeholder="ابحث باسم البطاقة أو القسم المصرح لك به..."
                className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
              />
            </div>
          )}

          {totalPermittedCount === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                لا توجد بطاقات متاحة للإضافة حالياً
              </p>
              <p className="text-xs text-slate-500">
                لم يتم منح حسابك صلاحيات على أقسام إضافية بعد. عند تفعيل أي قسم
                لك من قِبل مدير النظام، ستظهر بطاقاته هنا تلقائياً.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Analytical Widgets (only permitted ones) */}
              {filteredAvailableWidgets.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-slate-700">
                      مربعات التقارير والرسوم البيانية المتاحة لك (
                      {filteredAvailableWidgets.length})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredAvailableWidgets.map((w) => {
                      const active = isVisible(w.id);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => toggleWidget(w.id)}
                          className={`text-right p-3.5 rounded-2xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                            active
                              ? "bg-[#dff0fc]/55 border-[#0284c7] text-slate-900 shadow-xs"
                              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-xs text-slate-900">
                                {w.title}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/90 border border-slate-200 text-slate-600">
                                {w.sectionLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {w.description}
                            </div>
                          </div>
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              active
                                ? "bg-[#0284c7] border-[#0284c7] text-white"
                                : "bg-white border-slate-300"
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live Section Cards (only from permitted sections) */}
              {availableSections.length > 0 && (
                <div className="space-y-4">
                  <div className="border-t border-slate-100 pt-4">
                    <h3 className="text-xs font-black text-slate-700">
                      بطاقات الأقسام المصرح لك بها
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      اختر أي بطاقة مباشرة من الأقسام المفتوحة في صلاحياتك لعرضها
                      في لوحة التحكم
                    </p>
                  </div>

                  <div className="space-y-4">
                    {availableSections.map((sec) => (
                      <div
                        key={sec.id}
                        className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-slate-800">
                            {sec.label}
                          </span>
                          <span className="text-[11px] font-bold text-slate-400">
                            {sec.cards.length} بطاقة متاحة
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {sec.cards.map((card) => {
                            const active = visibleCardIds.includes(card.id);
                            const live = cardsData[card.id];
                            const IconComp =
                              WORKSPACE_CARD_ICONS[card.icon] || LayoutGrid;
                            return (
                              <button
                                key={card.id}
                                type="button"
                                onClick={() => toggleLiveCard(card.id)}
                                className={`text-right p-3 rounded-xl border cursor-pointer transition flex items-start justify-between gap-2.5 ${
                                  active
                                    ? "bg-[#dff0fc]/55 border-[#0284c7] text-slate-900 shadow-xs"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-[#0284c7] flex items-center justify-center shrink-0 mt-0.5">
                                    <IconComp className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs text-slate-900 truncate">
                                      {card.title}
                                    </div>
                                    <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                      {live?.value
                                        ? `القيمة الحالية: ${live.value}`
                                        : card.description}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                    active
                                      ? "bg-[#0284c7] border-[#0284c7] text-white"
                                      : "bg-white border-slate-300"
                                  }`}
                                >
                                  {active && <Check className="w-3.5 h-3.5" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredAvailableWidgets.length === 0 &&
                availableSections.length === 0 && (
                  <div className="p-6 text-center text-xs font-bold text-slate-400">
                    لا توجد بطاقات مطابقة لكلمة البحث داخل الأقسام المصرح لك بها.
                  </div>
                )}
            </div>
          )}
        </div>
      )}

      {/* Empty Dashboard Welcome State (for newly granted dashboard users or cleared board) */}
      {isEmptyDashboard && !isCustomizing && (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 shadow-xs p-10 md:p-14 text-center max-w-2xl mx-auto space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center mx-auto">
            <LayoutGrid className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-900">
              لوحة التحكم فارغة حالياً
            </h2>
            <p className="text-sm text-slate-500 leading-relaxed max-w-lg mx-auto">
              {totalPermittedCount > 0
                ? "ابدأ ببناء لوحتك الخاصة بإضافة البطاقات والتقارير التي تهمك — ستظهر لك فقط بطاقات الأقسام التي لديك صلاحية الوصول إليها."
                : "تم تفعيل دخولك إلى لوحة التحكم، ولم يتم منح حسابك صلاحيات على أقسام إضافية بعد. بمجرد أن يمنحك مدير النظام صلاحية أي قسم، يمكنك إضافة بطاقاته هنا."}
            </p>
          </div>

          {permittedSectionLabels.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-slate-400">
                الأقسام المتاحة في صلاحياتك حالياً:
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {permittedSectionLabels.map((label) => (
                  <span
                    key={label}
                    className="px-3 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {totalPermittedCount > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsCustomizing(true)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-black shadow-sm transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                إضافة بطاقات من أقسامي المتاحة ({totalPermittedCount})
              </button>
            </div>
          )}
        </div>
      )}

      {/* Selected Live Section Cards Grid */}
      {visibleCardIds.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#0284c7]" />
              بطاقاتي المختارة
            </h2>
            <span className="text-[11px] font-bold text-slate-400">
              {visibleCardIds.length} بطاقة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {visibleCardIds.map((cardId) => {
              const card = WORKSPACE_CARD_MAP.get(cardId);
              if (!card) return null;
              const live = cardsData[cardId];
              const IconComp = WORKSPACE_CARD_ICONS[card.icon] || LayoutGrid;
              return (
                <Link
                  key={cardId}
                  href={card.href}
                  className="group block rounded-2xl transition-transform hover:-translate-y-0.5 focus:outline-none"
                >
                  <div className="relative">
                    <PastelKpiCard
                      label={card.title}
                      value={live?.value ?? "—"}
                      subtitle={live?.meta || card.description}
                      tone={card.tone}
                      icon={IconComp}
                    />
                    <span className="absolute top-3 left-3 opacity-0 group-hover:opacity-100 transition-opacity text-slate-500">
                      <ArrowUpLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* 1. 7-Card Financial KPI Grid (Strictly Gated by Permission & Selection) */}
      {isVisible("financial_kpis") && (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {kpiCards.map((card) => (
              <PastelKpiCard
                key={card.label}
                label={card.label}
                value={card.value}
                tone={card.tone}
                icon={card.icon}
              />
            ))}
          </div>
        </div>
      )}

      {/* 2. Revenue vs Expenses Bar Chart Card */}
      {isVisible("revenue_vs_expenses_chart") && (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900">
              الإيرادات مقابل المصروفات
            </h2>

            <div className="flex items-center gap-5 text-xs font-bold text-slate-600">
              <div className="flex items-center gap-2">
                <span
                  className={`w-3 h-3 rounded-xs inline-block ${
                    isPastelMode ? "bg-[#72B088]" : "bg-[#9333ea]"
                  }`}
                />
                <span>الإيرادات</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-3 h-3 rounded-xs inline-block ${
                    isPastelMode ? "bg-[#D64E8A]" : "bg-[#eab308]"
                  }`}
                />
                <span>المصروفات</span>
              </div>
            </div>
          </div>

          <div className="min-h-[38px] flex flex-wrap items-center gap-4 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 transition-colors">
            {hoveredPoint ? (
              <>
                <span className="tabular-nums">اليوم {hoveredPoint.label}:</span>
                <span className="text-slate-500 font-semibold">الإيرادات</span>
                <span
                  className={`tabular-nums ${
                    isPastelMode ? "text-[#1B7039]" : "text-[#9333ea]"
                  }`}
                  dir="ltr"
                >
                  {formatEgp(hoveredPoint.revenue)}
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500 font-semibold">المصروفات</span>
                <span
                  className={`tabular-nums ${
                    isPastelMode ? "text-[#A8242C]" : "text-[#ca8a04]"
                  }`}
                  dir="ltr"
                >
                  {formatEgp(hoveredPoint.expense)}
                </span>
              </>
            ) : (
              <span className="text-slate-400 font-medium">
                مرّر المؤشر على أي عمود لعرض تفاصيل الإيرادات والمصروفات لليوم
              </span>
            )}
          </div>

          {/* Chart Body */}
          <div dir="ltr" className="w-full pt-2">
            <div className="flex items-stretch gap-3 h-64">
              {/* Y-Axis Labels */}
              <div className="flex flex-col justify-between items-end pr-1 text-[11px] font-semibold text-slate-500 tabular-nums select-none pb-6">
                {yTicks.map((tick, idx) => (
                  <span key={`${tick}-${idx}`}>{tick}</span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="flex-1 flex flex-col min-w-0">
                <div
                  onMouseLeave={() => setHoveredPoint(null)}
                  className="relative flex-1 flex items-end gap-1.5 sm:gap-2.5 border-b border-slate-200 px-2"
                >
                  {/* Horizontal Grid Lines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    {yTicks.map((_, idx) => (
                      <div
                        key={idx}
                        className={`w-full border-t ${
                          idx === yTicks.length - 1
                            ? "border-transparent"
                            : "border-slate-100"
                        }`}
                      />
                    ))}
                  </div>

                  {/* Bar Groups */}
                  {chartSeries.map((pt) => {
                    const revPct = Math.min(
                      100,
                      yMax > 0 ? (pt.revenue / yMax) * 100 : 0
                    );
                    const expPct = Math.min(
                      100,
                      yMax > 0 ? (pt.expense / yMax) * 100 : 0
                    );
                    const isHovered = hoveredPoint?.key === pt.key;
                    return (
                      <div
                        key={pt.key}
                        onMouseEnter={() => {
                          if (hoveredPoint?.key !== pt.key) {
                            setHoveredPoint(pt);
                          }
                        }}
                        className={`relative z-10 flex-1 h-full flex items-end justify-center gap-0.5 sm:gap-1 group rounded-t-md transition-colors ${
                          isHovered ? "bg-slate-100/70" : ""
                        }`}
                      >
                        <div
                          className={`w-2 sm:w-3.5 rounded-t-sm transition-colors ${
                            isPastelMode
                              ? "bg-[#72B088] group-hover:bg-[#53936A]"
                              : "bg-[#9333ea] group-hover:bg-[#7e22ce]"
                          }`}
                          style={{
                            height:
                              pt.revenue > 0 ? `${Math.max(2, revPct)}%` : "0%",
                          }}
                        />
                        <div
                          className={`w-2 sm:w-3.5 rounded-t-sm transition-colors ${
                            isPastelMode
                              ? "bg-[#D64E8A] group-hover:bg-[#B83870]"
                              : "bg-[#eab308] group-hover:bg-[#ca8a04]"
                          }`}
                          style={{
                            height:
                              pt.expense > 0 ? `${Math.max(2, expPct)}%` : "0%",
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* X-Axis Day Labels */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 px-2 pt-2">
                  {chartSeries.map((pt) => (
                    <div
                      key={`lbl-${pt.key}`}
                      className="flex-1 text-center text-[10px] font-semibold text-slate-400 tabular-nums"
                    >
                      {pt.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Data/Report Widgets (Strictly Permission-Gated) */}
      {(isVisible("today_appointments") || isVisible("safes_summary")) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {isVisible("today_appointments") && (
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0284c7]" /> حركة المواعيد
                  والعيادات
                </div>
                <span className="text-xs font-bold text-slate-400 tabular-nums">
                  أحدث {appointments.length} مواعيد
                </span>
              </div>
              {appointments.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  لا توجد مواعيد مسجلة بعد.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {appointments.map((apt: any) => (
                    <div
                      key={apt.id}
                      className="p-3.5 flex flex-wrap justify-between items-center gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-slate-800">
                          {apt.patient?.fullName || apt.patient?.name || "مريض"}
                        </div>
                        <div className="text-xs text-slate-500">
                          د. {apt.doctor?.fullName || apt.doctor?.name || "طبيب"}
                          {apt.specialty?.name
                            ? ` • ${apt.specialty.name}`
                            : ""}
                          {" • "}
                          <span className="tabular-nums">
                            {new Date(
                              apt.appointmentDate || apt.date || apt.createdAt
                            ).toLocaleDateString("ar-EG")}
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-bold">
                        {formatAptStatus(apt.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {isVisible("safes_summary") && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Vault className="w-4 h-4 text-amber-600" /> أرصدة الخزائن
                  والحسابات
                </div>
                <span className="text-xs font-bold text-slate-400 tabular-nums">
                  {safes.length} خزائن نشطة
                </span>
              </div>
              <div className="p-4 space-y-3">
                {safes.length === 0 ? (
                  <div className="text-center text-xs text-slate-400 py-6">
                    لا توجد خزائن مضافة.
                  </div>
                ) : (
                  safes.map((s: any) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex justify-between items-center"
                    >
                      <span className="font-bold text-xs text-slate-700">
                        {s.name}
                      </span>
                      <span
                        dir="ltr"
                        className="font-extrabold text-sm text-slate-900 tabular-nums"
                      >
                        {formatEgp(Number(s.currentBalance ?? s.balance ?? 0))}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {(isVisible("recent_invoices") || isVisible("recent_expenses")) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {isVisible("recent_invoices") && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-blue-600" /> أحدث الفواتير
                </div>
                <span className="text-xs font-bold text-slate-400 tabular-nums">
                  آخر {invoices.length} فواتير
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {invoices.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    لا توجد فواتير مسجلة.
                  </div>
                ) : (
                  invoices.map((inv: any) => {
                    const invStatus = formatInvoiceStatus(inv.status);
                    return (
                      <div
                        key={inv.id}
                        className="p-3.5 flex justify-between items-center text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-800 tabular-nums">
                            {inv.invoiceNumber || "فاتورة"}
                          </div>
                          <div className="text-slate-500">
                            {inv.patient?.fullName ||
                              inv.patient?.name ||
                              "مريض"}
                          </div>
                        </div>
                        <div className="text-left space-y-1">
                          <div
                            dir="ltr"
                            className="font-bold text-slate-900 tabular-nums"
                          >
                            {formatEgp(Number(inv.totalAmount || 0))}
                          </div>
                          <span
                            className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${invStatus.cls}`}
                          >
                            {invStatus.label}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {isVisible("recent_expenses") && (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Activity className="w-4 h-4 text-rose-600" /> أحدث المصروفات
                  اليومية
                </div>
                <span className="text-xs font-bold text-slate-400 tabular-nums">
                  آخر {expenses.length} سندات صرف
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    لا توجد مصروفات مسجلة.
                  </div>
                ) : (
                  expenses.map((ex: any) => (
                    <div
                      key={ex.id}
                      className="p-3.5 flex justify-between items-center text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">
                          {ex.description || ex.title || ex.voucherNo || "مصروف"}
                        </div>
                        <div className="text-slate-400">
                          {ex.categoryName || ex.category || "مصروفات عامة"}
                        </div>
                      </div>
                      <div
                        dir="ltr"
                        className="font-bold text-rose-600 tabular-nums"
                      >
                        -{formatEgp(Number(ex.amount || 0))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {isVisible("inventory_alerts") && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex justify-between items-center">
            <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Package className="w-4 h-4 text-indigo-600" /> تقرير حالة المخزون
              والنواقص
            </div>
            <div className="text-xs font-bold text-slate-500 tabular-nums">
              إجمالي الأصناف النشطة: {stats.inventoryTotalCount ?? 0} • نواقص:{" "}
              {stats.lowStockCount ?? 0}
            </div>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="p-6 text-center text-xs font-bold text-emerald-700">
              جميع أصناف المخزن متوفرة فوق الحد الأدنى للتنبيه.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockItems.map((item: any) => (
                <div
                  key={item.id}
                  className="p-3.5 flex justify-between items-center text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-800">{item.name}</div>
                    <div className="text-slate-400 tabular-nums">
                      الحد الأدنى للتنبيه: {item.minStockAlert} {item.unit}
                    </div>
                  </div>
                  <span
                    className={`font-extrabold px-2.5 py-1 rounded-full tabular-nums ${
                      Number(item.mainStockQty) <= 0
                        ? "bg-rose-50 text-rose-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    المتوفر: {item.mainStockQty} {item.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
