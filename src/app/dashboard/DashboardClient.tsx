'use client';

import { useState, useEffect } from "react";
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
} from "lucide-react";
import type { RevenueExpensePoint } from "./page";
import {
  PastelKpiCard,
  useReportCardsStyle,
  type PastelTone,
} from "@/components/PastelReportKit";

type WidgetId =
  | "financial_kpis"
  | "revenue_vs_expenses_chart"
  | "today_appointments"
  | "safes_summary"
  | "recent_invoices"
  | "recent_expenses"
  | "inventory_alerts";

interface WidgetDef {
  id: WidgetId;
  title: string;
  description: string;
  defaultRole: string[];
}

const ALL_WIDGETS: WidgetDef[] = [
  {
    id: "financial_kpis",
    title: "بطاقات المؤشرات المالية (7 بطاقات)",
    description: "إيرادات ومصروفات الشهر، المستحقات، السيولة، مستحقات الأطباء، وصافي الربح",
    defaultRole: ["admin", "accountant"],
  },
  {
    id: "revenue_vs_expenses_chart",
    title: "الرسم البياني: الإيرادات مقابل المصروفات",
    description: "مقارنة بيانية يومية بين الإيرادات والمصروفات",
    defaultRole: ["admin", "accountant"],
  },
  {
    id: "today_appointments",
    title: "حركة المواعيد والعيادات",
    description: "بيان أحدث المواعيد المسجلة وحالاتها بالعيادات",
    defaultRole: ["admin", "reception", "doctor"],
  },
  {
    id: "safes_summary",
    title: "أرصدة الخزائن والحسابات",
    description: "الرصيد اللحظي لكل خزينة وحساب بنكي",
    defaultRole: ["admin", "accountant"],
  },
  {
    id: "recent_invoices",
    title: "أحدث الفواتير والتحصيلات",
    description: "تقرير أحدث الفواتير الصادرة وحالات السداد",
    defaultRole: ["admin", "reception", "accountant"],
  },
  {
    id: "recent_expenses",
    title: "أحدث المصروفات اليومية",
    description: "متابعة المصروفات المبوبة المسجلة مؤخراً",
    defaultRole: ["admin", "accountant"],
  },
  {
    id: "inventory_alerts",
    title: "تقرير حالة المخزون والنواقص",
    description: "رصد الأصناف التي وصلت للحد الأدنى وإجمالي المخزن",
    defaultRole: ["admin", "doctor"],
  },
];

const VALID_WIDGET_IDS = new Set<WidgetId>(ALL_WIDGETS.map((w) => w.id));
const DEFAULT_WIDGETS: WidgetId[] = [
  "financial_kpis",
  "revenue_vs_expenses_chart",
];
const STORAGE_KEY = "medical_erp_dashboard_widgets_v2";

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

export default function DashboardClient({
  stats,
  chartSeries = [],
  appointments = [],
  safes = [],
  invoices = [],
  expenses = [],
  lowStockItems = [],
}: {
  stats: any;
  chartSeries: RevenueExpensePoint[];
  appointments: any[];
  safes: any[];
  invoices: any[];
  expenses: any[];
  lowStockItems: any[];
}) {
  const reportCardsStyle = useReportCardsStyle();
  const isPastelMode = reportCardsStyle === "pastel";
  const [activeWidgets, setActiveWidgets] = useState<WidgetId[]>(DEFAULT_WIDGETS);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [hoveredPoint, setHoveredPoint] = useState<RevenueExpensePoint | null>(
    null
  );

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const sanitized = parsed.filter((id): id is WidgetId =>
            VALID_WIDGET_IDS.has(id)
          );
          if (sanitized.length > 0) {
            setActiveWidgets(sanitized);
          }
        }
      }
    } catch {}
  }, []);

  const updateWidgets = (next: WidgetId[]) => {
    setActiveWidgets(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const toggleWidget = (id: WidgetId) => {
    if (activeWidgets.includes(id)) {
      updateWidgets(activeWidgets.filter((w) => w !== id));
    } else {
      updateWidgets([...activeWidgets, id]);
    }
  };

  const applyPreset = (role: string) => {
    const preset = ALL_WIDGETS.filter((w) => w.defaultRole.includes(role)).map(
      (w) => w.id
    );
    updateWidgets(preset);
  };

  const isVisible = (id: WidgetId) => activeWidgets.includes(id);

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

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right">
          <h1 className="text-2xl font-extrabold text-slate-900">
            لوحة التحكم
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            مرحباً بعودتك — هذه نظرة عامة على عيادتك
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCustomizing(!isCustomizing)}
          className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow-xs whitespace-nowrap shrink-0 ${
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
          {isCustomizing ? "حفظ وإغلاق التخصيص" : "تخصيص لوحتي"}
        </button>
      </div>

      {/* Customization Panel */}
      {isCustomizing && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-100 pb-3">
            <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0284c7]" />
              اختر مربعات التقارير والبيانات التي ترغب في إظهارها على شاشتك:
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">قوالب سريعة:</span>
              <button
                type="button"
                onClick={() => updateWidgets(DEFAULT_WIDGETS)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-medium"
              >
                الوضع الافتراضي
              </button>
              <button
                type="button"
                onClick={() => applyPreset("admin")}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-medium"
              >
                المدير العام
              </button>
              <button
                type="button"
                onClick={() => applyPreset("accountant")}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-medium"
              >
                المحاسب
              </button>
              <button
                type="button"
                onClick={() => applyPreset("reception")}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-medium"
              >
                الاستقبال
              </button>
              <button
                type="button"
                onClick={() => applyPreset("doctor")}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-[#0284c7] font-medium"
              >
                الطبيب
              </button>
              <button
                type="button"
                onClick={() => updateWidgets(ALL_WIDGETS.map((w) => w.id))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> إظهار الكل
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {ALL_WIDGETS.map((w) => {
              const active = isVisible(w.id);
              return (
                <div
                  key={w.id}
                  onClick={() => toggleWidget(w.id)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                    active
                      ? "bg-[#dff0fc]/50 border-[#0284c7] text-slate-900"
                      : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs">{w.title}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      {w.description}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => {}}
                    className="mt-1 accent-[#0284c7] w-4 h-4"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 1. 7-Card Financial KPI Grid (Soft Pastel Financial Palette) */}
      {mounted && isVisible("financial_kpis") && (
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
      {mounted && isVisible("revenue_vs_expenses_chart") && (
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

          {/* Chart Body (LTR layout so Y-axis sits on left like the reference screenshot) */}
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

      {/* Optional Data/Report Widgets (Toggleable via Customization) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {mounted && isVisible("today_appointments") && (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0284c7]" /> حركة المواعيد والعيادات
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
                        {apt.specialty?.name ? ` • ${apt.specialty.name}` : ""}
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

        {mounted && isVisible("safes_summary") && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Vault className="w-4 h-4 text-amber-600" /> أرصدة الخزائن والحسابات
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {mounted && isVisible("recent_invoices") && (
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
                          {inv.patient?.fullName || inv.patient?.name || "مريض"}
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

        {mounted && isVisible("recent_expenses") && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-600" /> أحدث المصروفات اليومية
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

      {mounted && isVisible("inventory_alerts") && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex justify-between items-center">
            <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Package className="w-4 h-4 text-indigo-600" /> تقرير حالة المخزون والنواقص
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
