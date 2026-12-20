'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { filterAndRankByName } from "@/lib/name-search";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Download,
  Loader2,
  Printer,
  Search,
  Stethoscope,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import { formatEGP } from "@/lib/safes";
import type { DoctorReportsPayload } from "@/lib/doctor-reports";
import { PastelKpiCard } from "@/components/PastelReportKit";

type PeriodPreset = "ALL" | "THIS_MONTH" | "LAST_30" | "THIS_YEAR";

function getPresetDates(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === "THIS_MONTH") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toIso(start), to: toIso(now) };
  }
  if (preset === "LAST_30") {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    return { from: toIso(start), to: toIso(now) };
  }
  if (preset === "THIS_YEAR") {
    const start = new Date(now.getFullYear(), 0, 1);
    return { from: toIso(start), to: toIso(now) };
  }
  return { from: "", to: "" };
}

export default function DoctorReportsClient({
  initialData,
}: {
  initialData: DoctorReportsPayload;
}) {
  const [report, setReport] = useState<DoctorReportsPayload>(initialData);
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setReport(initialData);
  }, [initialData]);

  const fetchReport = useCallback(
    async (params: { from: string; to: string; specialtyId: string }) => {
      setLoading(true);
      setError("");
      try {
        const authHeaders = await getAuthHeaders();
        if (!authHeaders.Authorization) {
          setLoading(false);
          return;
        }
        const qs = new URLSearchParams();
        if (params.from) qs.set("from", params.from);
        if (params.to) qs.set("to", params.to);
        if (params.specialtyId && params.specialtyId !== "ALL") {
          qs.set("specialtyId", params.specialtyId);
        }
        const url = `/api/doctors/reports${qs.toString() ? `?${qs.toString()}` : ""}`;
        const res = await fetch(url, {
          headers: { ...authHeaders },
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "تعذر تحديث التقرير");
        setReport(data);
      } catch (err: any) {
        setError(err?.message || "حدث خطأ أثناء تحميل التقرير");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handlePresetClick = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    const { from, to } = getPresetDates(preset);
    setFromDate(from);
    setToDate(to);
    fetchReport({ from, to, specialtyId: specialtyFilter });
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    fetchReport({ from: fromDate, to: toDate, specialtyId: specialtyFilter });
  };

  const filteredRows = useMemo(() => {
    return filterAndRankByName(
      report.rows,
      searchQuery,
      (r) => [r.doctorName],
      (r) => [r.specialtyName]
    );
  }, [report.rows, searchQuery]);

  const maxRevenue = useMemo(() => {
    const top = Math.max(...filteredRows.map((r) => r.grossRevenue), 0);
    return top > 0 ? top : 1;
  }, [filteredRows]);

  const topDoctors = useMemo(() => filteredRows.slice(0, 6), [filteredRows]);

  const handleExportCsv = () => {
    const headers = [
      "الطبيب",
      "التخصص",
      "إجمالي المواعيد",
      "المواعيد المكتملة",
      "نسبة الإتمام %",
      "عدد الفواتير",
      "إجمالي الإيرادات (EGP)",
      "التحصيل الفعلي (EGP)",
      "مستحقات الطبيب (EGP)",
      "المدفوع للطبيب (EGP)",
      "الرصيد المتبقي (EGP)",
      "حصة المركز (EGP)",
    ];
    const escapeCell = (v: string | number) =>
      `"${String(v).replace(/"/g, '""')}"`;

    const lines = [
      headers.map(escapeCell).join(","),
      ...filteredRows.map((r) =>
        [
          `د. ${r.doctorName}`,
          r.specialtyName,
          r.totalAppointments,
          r.completedAppointments,
          `${r.completionRate}%`,
          r.invoicesCount,
          r.grossRevenue.toFixed(2),
          r.collectedRevenue.toFixed(2),
          r.doctorEarnings.toFixed(2),
          r.doctorPaid.toFixed(2),
          r.doctorBalance.toFixed(2),
          r.centerShare.toFixed(2),
        ]
          .map(escapeCell)
          .join(",")
      ),
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `doctors-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4 print:shadow-none">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">تقارير أداء وإيرادات الأطباء</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تحليل شامل للمواعيد، الإيرادات المحصلة، مستحقات الأطباء، وصافي حصة المركز الطبي
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تصدير Excel (CSV)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            طباعة التقرير
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filters & Period Bar */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: "ALL" as const, label: "كل الفترات" },
              { id: "THIS_MONTH" as const, label: "الشهر الحالي" },
              { id: "LAST_30" as const, label: "آخر 30 يوماً" },
              { id: "THIS_YEAR" as const, label: "السنة الحالية" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetClick(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  periodPreset === p.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>من</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPeriodPreset("ALL");
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0284c7]"
              />
              <span>إلى</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPeriodPreset("ALL");
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0284c7]"
              />
            </div>

            <select
              value={specialtyFilter}
              onChange={(e) => {
                const nextSpec = e.target.value;
                setSpecialtyFilter(nextSpec);
                fetchReport({ from: fromDate, to: toDate, specialtyId: nextSpec });
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">جميع التخصصات</option>
              {report.specialties.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={loading}
              className="bg-slate-900 hover:bg-black text-white px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              تطبيق
            </button>
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث باسم الطبيب أو التخصص..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
          />
        </div>
      </form>

      {/* Pastel KPI Strip */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <PastelKpiCard
            compact
            label="إجمالي إيرادات الأطباء"
            value={formatEGP(report.totals.grossRevenue)}
            tone="sky"
            subtitle={`محصّل فعلياً: ${formatEGP(report.totals.collectedRevenue)}`}
          />
          <PastelKpiCard
            compact
            label="إجمالي مستحقات الأطباء"
            value={formatEGP(report.totals.doctorEarnings)}
            tone="amber"
            subtitle={`متبقي للصرف: ${formatEGP(report.totals.doctorBalance)}`}
          />
          <PastelKpiCard
            compact
            label="صافي حصة المركز"
            value={formatEGP(report.totals.centerShare)}
            tone="mint"
            subtitle={`من ${report.totals.invoicesCount} فاتورة مسجلة`}
          />
          <PastelKpiCard
            compact
            label="إجمالي الكشوفات والمواعيد"
            value={report.totals.totalAppointments}
            tone="slate"
            subtitle={`مكتمل: ${report.totals.completedAppointments} · عدد الأطباء: ${report.totals.doctorsCount}`}
          />
        </div>
      </div>

      {/* Visual Revenue Comparison */}
      {topDoctors.length > 0 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900">
              مقارنة إيرادات الأطباء الأعلى أداءً
            </h2>
            <span className="text-[11px] text-slate-400 font-semibold">
              أعلى {topDoctors.length} أطباء حسب الإيرادات
            </span>
          </div>

          <div className="space-y-3">
            {topDoctors.map((doc) => {
              const pct = Math.max(
                4,
                Math.min(100, Math.round((doc.grossRevenue / maxRevenue) * 100))
              );
              return (
                <div key={doc.doctorId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-black text-slate-800 truncate">
                        د. {doc.doctorName}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        ({doc.specialtyName})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                      <span className="text-[11px] text-slate-500">
                        {doc.totalAppointments} موعد
                      </span>
                      <span className="font-black text-slate-900" dir="ltr">
                        {formatEGP(doc.grossRevenue)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0284c7] rounded-full transition-all duration-300"
                      style={{ width: `${doc.grossRevenue > 0 ? pct : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Performance Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900">
            التقرير التفصيلي لأداء الأطباء
          </h2>
          <span className="text-xs text-slate-500 font-bold">
            {filteredRows.length} طبيب
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="p-4">الطبيب والتخصص</th>
                <th className="p-4">المواعيد (مكتمل / إجمالي)</th>
                <th className="p-4">الفواتير</th>
                <th className="p-4">إجمالي الإيرادات</th>
                <th className="p-4">المحصّل فعلياً</th>
                <th className="p-4">مستحقات الطبيب</th>
                <th className="p-4">الرصيد المتبقي</th>
                <th className="p-4">حصة المركز</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-sm font-bold text-slate-500">
                    لا توجد بيانات أطباء مطابقة للفترة أو الفلتر المحدد
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.doctorId} className="hover:bg-slate-50/70">
                    <td className="p-4">
                      <div className="font-black text-slate-900 text-sm">
                        د. {row.doctorName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1">
                        <Stethoscope className="w-3 h-3 text-[#0284c7]" />
                        {row.specialtyName}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="font-mono font-bold text-slate-800 tabular-nums">
                        {row.completedAppointments} / {row.totalAppointments}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        نسبة الإتمام {row.completionRate}%
                      </div>
                    </td>
                    <td className="p-4 font-mono font-bold text-slate-700 tabular-nums">
                      {row.invoicesCount}
                    </td>
                    <td
                      className="p-4 font-mono font-black text-slate-900 tabular-nums text-right"
                      dir="ltr"
                    >
                      {formatEGP(row.grossRevenue)}
                    </td>
                    <td
                      className="p-4 font-mono font-bold text-slate-700 tabular-nums text-right"
                      dir="ltr"
                    >
                      {formatEGP(row.collectedRevenue)}
                    </td>
                    <td
                      className="p-4 font-mono font-black text-[#0284c7] tabular-nums text-right"
                      dir="ltr"
                    >
                      {formatEGP(row.doctorEarnings)}
                    </td>
                    <td
                      className={`p-4 font-mono font-bold tabular-nums text-right ${
                        row.doctorBalance > 0 ? "text-amber-700" : "text-slate-500"
                      }`}
                      dir="ltr"
                    >
                      {formatEGP(row.doctorBalance)}
                    </td>
                    <td
                      className="p-4 font-mono font-black text-emerald-700 tabular-nums text-right"
                      dir="ltr"
                    >
                      {formatEGP(row.centerShare)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
