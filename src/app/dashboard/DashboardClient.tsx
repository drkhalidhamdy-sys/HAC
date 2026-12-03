'use client';

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Plus, Check, Calendar, Users, Receipt, Vault,
  Stethoscope, ArrowUpLeft, RotateCcw, Clock, Activity, Sparkles
} from "lucide-react";

type WidgetId =
  | "kpis"
  | "quick_actions"
  | "today_appointments"
  | "safes_summary"
  | "recent_invoices"
  | "recent_expenses";

interface WidgetDef {
  id: WidgetId;
  title: string;
  description: string;
  defaultRole: string[];
}

const ALL_WIDGETS: WidgetDef[] = [
  { id: "kpis", title: "مؤشرات الأداء الرئيسية (KPIs)", description: "ملخص المواعيد، المرضى، التحصيلات، وأرصدة الخزائن", defaultRole: ["admin", "reception", "doctor", "accountant"] },
  { id: "quick_actions", title: "الإجراءات السريعة", description: "اختصارات الحجز، بدء الكشف، تسجيل المصروفات، وإغلاق اليومية", defaultRole: ["admin", "reception", "doctor", "accountant"] },
  { id: "today_appointments", title: "حركة المواعيد والانتظار", description: "آخر المواعيد المسجلة مع زر دخول الكشف المباشر", defaultRole: ["admin", "reception", "doctor"] },
  { id: "safes_summary", title: "أرصدة الخزائن والسيولة", description: "الرصيد اللحظي لكل خزينة وحساب بنكي", defaultRole: ["admin", "accountant"] },
  { id: "recent_invoices", title: "أحدث الفواتير والتحصيلات", description: "آخر الفواتير الصادرة وحالات السداد", defaultRole: ["admin", "reception", "accountant"] },
  { id: "recent_expenses", title: "آخر المصروفات اليومية", description: "متابعة المصروفات المبوبة المسجلة مؤخراً", defaultRole: ["admin", "accountant"] },
];

const STORAGE_KEY = "medical_erp_dashboard_widgets_v1";

export default function DashboardClient({
  stats,
  appointments,
  safes,
  invoices,
  expenses,
}: any) {
  const [activeWidgets, setActiveWidgets] = useState<WidgetId[]>([
    "kpis",
    "quick_actions",
    "today_appointments",
    "safes_summary",
    "recent_invoices",
  ]);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setActiveWidgets(parsed);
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
    const preset = ALL_WIDGETS.filter((w) => w.defaultRole.includes(role)).map((w) => w.id);
    updateWidgets(preset);
  };

  const isVisible = (id: WidgetId) => activeWidgets.includes(id);

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <LayoutDashboard className="w-7 h-7 text-teal-600" />
            لوحة التحكم الرئيسية
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            متابعة لحظية لحركة العيادات، التحصيلات، وأرصدة الخزائن — قابلة للتخصيص حسب دورك الوظيفي
          </p>
        </div>

        <button
          onClick={() => setIsCustomizing(!isCustomizing)}
          className={`px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition shadow-xs ${
            isCustomizing
              ? "bg-slate-800 text-white"
              : "bg-teal-600 hover:bg-teal-700 text-white"
          }`}
        >
          {isCustomizing ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {isCustomizing ? "حفظ وإغلاق التخصيص" : "تخصيص لوحتي (+)"}
        </button>
      </div>

      {isCustomizing && (
        <div className="bg-white p-5 rounded-2xl border-2 border-teal-500/40 shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b pb-3">
            <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600" />
              اختر البطاقات (Widgets) التي ترغب في إظهارها على شاشتك:
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">قوالب سريعة:</span>
              <button onClick={() => applyPreset("admin")} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-700 font-medium">المدير العام</button>
              <button onClick={() => applyPreset("reception")} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-700 font-medium">الاستقبال</button>
              <button onClick={() => applyPreset("doctor")} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-700 font-medium">الطبيب</button>
              <button onClick={() => applyPreset("accountant")} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-700 font-medium">المحاسب</button>
              <button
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
                      ? "bg-teal-50/70 border-teal-500 text-teal-900"
                      : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs">{w.title}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">{w.description}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => {}}
                    className="mt-1 accent-teal-600 w-4 h-4"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mounted && isVisible("kpis") && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">إجمالي المواعيد المسجلة</div>
              <div className="text-2xl font-extrabold text-slate-800 mt-1">{stats.appointmentsCount}</div>
              <div className="text-[11px] text-teal-600 mt-1">نشط بالعيادات: {stats.activeAppointments}</div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Calendar className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">ملفات المرضى (EMR)</div>
              <div className="text-2xl font-extrabold text-slate-800 mt-1">{stats.patientsCount}</div>
              <div className="text-[11px] text-slate-400 mt-1">الأطباء المسجلون: {stats.doctorsCount}</div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">إجمالي التحصيلات</div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                {stats.totalRevenue.toLocaleString()} <span className="text-xs font-normal">ج.م</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1">عدد الفواتير: {stats.invoicesCount}</div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Receipt className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">إجمالي أرصدة الخزائن</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">
                {stats.totalSafesBalance.toLocaleString()} <span className="text-xs font-normal">ج.م</span>
              </div>
              <div className="text-[11px] text-rose-500 mt-1">المصروفات: {stats.totalExpenses.toLocaleString()} ج.م</div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Vault className="w-6 h-6" />
            </div>
          </div>
        </div>
      )}

      {mounted && isVisible("quick_actions") && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Link
            href="/dashboard/appointments"
            className="bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 p-4 rounded-xl flex items-center gap-3 transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-teal-700">حجز موعد جديد</div>
              <div className="text-[11px] text-slate-400">الاستقبال وقائمة الانتظار</div>
            </div>
          </Link>

          <Link
            href="/dashboard/consultation"
            className="bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 p-4 rounded-xl flex items-center gap-3 transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-emerald-700">عيادة الطبيب والروشتة</div>
              <div className="text-[11px] text-slate-400">الفحص الطبي والوصفات</div>
            </div>
          </Link>

          <Link
            href="/dashboard/invoices"
            className="bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 p-4 rounded-xl flex items-center gap-3 transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-blue-700">تحصيل الفواتير</div>
              <div className="text-[11px] text-slate-400">إصدار وسداد الفواتير</div>
            </div>
          </Link>

          <Link
            href="/dashboard/treasury"
            className="bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 p-4 rounded-xl flex items-center gap-3 transition group"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
              <Vault className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-amber-700">الخزائن وإغلاق اليومية</div>
              <div className="text-[11px] text-slate-400">المصروفات والجرد اليومي</div>
            </div>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {mounted && isVisible("today_appointments") && (
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-600" /> حركة المواعيد والعيادات
              </div>
              <Link href="/dashboard/appointments" className="text-xs text-teal-600 font-bold flex items-center gap-1">
                عرض الكل <ArrowUpLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
            {appointments.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">لا توجد مواعيد مسجلة بعد.</div>
            ) : (
              <div className="divide-y">
                {appointments.map((apt: any) => (
                  <div key={apt.id} className="p-3.5 flex flex-wrap justify-between items-center gap-3 hover:bg-slate-50">
                    <div>
                      <div className="font-bold text-sm text-slate-800">
                        {apt.patient?.fullName || apt.patient?.name || "مريض"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {apt.doctor?.name || "طبيب"} • {new Date(apt.date || apt.appointmentDate || apt.createdAt).toLocaleDateString("ar-EG")}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {apt.status}
                      </span>
                      <Link
                        href={`/dashboard/consultation?appointmentId=${apt.id}`}
                        className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1"
                      >
                        <Stethoscope className="w-3.5 h-3.5" /> بدء الكشف
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mounted && isVisible("safes_summary") && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Vault className="w-4 h-4 text-amber-600" /> أرصدة الخزائن والحسابات
              </div>
              <Link href="/dashboard/treasury" className="text-xs text-teal-600 font-bold flex items-center gap-1">
                إدارة <ArrowUpLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="p-4 space-y-3">
              {safes.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-6">لا توجد خزائن مضافة.</div>
              ) : (
                safes.map((s: any) => (
                  <div key={s.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex justify-between items-center">
                    <span className="font-bold text-xs text-slate-700">{s.name}</span>
                    <span className="font-extrabold text-sm text-teal-700">
                      {Number(s.currentBalance ?? s.balance ?? 0).toLocaleString()} ج.م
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
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Receipt className="w-4 h-4 text-blue-600" /> أحدث الفواتير
              </div>
              <Link href="/dashboard/invoices" className="text-xs text-teal-600 font-bold">عرض الكل</Link>
            </div>
            <div className="divide-y">
              {invoices.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">لا توجد فواتير مسجلة.</div>
              ) : (
                invoices.map((inv: any) => (
                  <div key={inv.id} className="p-3.5 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{inv.invoiceNumber || "فاتورة"}</div>
                      <div className="text-slate-500">{inv.patient?.fullName || inv.patient?.name || "مريض"}</div>
                    </div>
                    <div className="text-left">
                      <div className="font-bold text-slate-900">{Number(inv.netAmount || inv.totalAmount || 0).toLocaleString()} ج.م</div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                        inv.status === "PAID" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                      }`}>
                        {inv.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {mounted && isVisible("recent_expenses") && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-600" /> أحدث المصروفات اليومية
              </div>
              <Link href="/dashboard/treasury" className="text-xs text-teal-600 font-bold">إضافة مصروف</Link>
            </div>
            <div className="divide-y">
              {expenses.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">لا توجد مصروفات مسجلة.</div>
              ) : (
                expenses.map((ex: any) => (
                  <div key={ex.id} className="p-3.5 flex justify-between items-center text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{ex.title || ex.description || "مصروف"}</div>
                      <div className="text-slate-400">{ex.category || "مصروفات عامة"}</div>
                    </div>
                    <div className="font-bold text-rose-600">-{Number(ex.amount || 0).toLocaleString()} ج.م</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
