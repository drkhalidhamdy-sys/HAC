'use client';

import { useCallback, useEffect, useState } from 'react';
import { Printer, Copy, Check } from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';

interface DailyReportResponse {
  date: string;
  summary: {
    invoiceCount: number;
    totalBilled: number;
    totalCollected: number;
    totalExpenses: number;
    totalOutflow?: number;
    expenseCount: number;
    totalRefunds: number;
    refundCount: number;
    totalOutstandingToday: number;
    netDay: number;
  };
  byDoctor: {
    name: string;
    amount: number;
    count: number;
    patientCount: number;
  }[];
  expensesByCategory: {
    category: string;
    amount: number;
    count: number;
  }[];
  treasuryByPaymentMethod: {
    name: string;
    collected: number;
    spent: number;
    net: number;
  }[];
  whatsappText: string;
}

function fmtMoney(v: number) {
  return Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtEgp(v: number) {
  return v < 0 ? `-EGP ${fmtMoney(v)}` : `EGP ${fmtMoney(v)}`;
}

function formatArabicDate(dateStr: string) {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  })
    .format(dt)
    .replaceAll('،', '');
}

export default function DailyReportPage() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<DailyReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const loadReport = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/daily-report?date=${encodeURIComponent(targetDate)}`,
        { headers }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل التقرير اليومي');
      setData(json);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل التقرير');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(date);
  }, [date, loadReport]);

  const handleCopy = async () => {
    if (!data?.whatsappText) return;
    try {
      await navigator.clipboard.writeText(data.whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // clipboard unavailable
    }
  };

  const totalRevenue = data?.summary.totalCollected ?? 0;
  const totalExpenses =
    data?.summary.totalOutflow ??
    (data ? data.summary.totalExpenses + data.summary.totalRefunds : 0);
  const netDay = data?.summary.netDay ?? 0;

  const byDoctor = data?.byDoctor ?? [];
  const expensesByCategory = data?.expensesByCategory ?? [];
  const treasuryRows = data?.treasuryByPaymentMethod ?? [];

  const totalDoctorRevenue = byDoctor.reduce((s, d) => s + d.amount, 0);
  const totalCategoryExpenses = expensesByCategory.reduce((s, e) => s + e.amount, 0);
  const totalTreasuryCollected = treasuryRows.reduce((s, r) => s + r.collected, 0);
  const totalTreasurySpent = treasuryRows.reduce((s, r) => s + r.spent, 0);
  const totalTreasuryNet =
    Math.round((totalTreasuryCollected - totalTreasurySpent) * 100) / 100;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto w-full space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            التقرير اليومي المختصر
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {formatArabicDate(date)}
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="تاريخ التقرير"
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-700 font-medium outline-none focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/15"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0369a1] border border-[#bae6fd] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            طباعة
          </button>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!data}
            title={copied ? 'تم النسخ للواتساب' : 'نسخ ملخص للواتساب'}
            className="bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 p-2 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm p-12 text-center text-xs text-slate-400">
          جاري إعداد التقرير اليومي...
        </div>
      ) : (
        <>
          {/* Summary 3 Pastel KPI Cards */}
          <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <PastelKpiCard
                label="إجمالي الإيرادات"
                value={fmtEgp(totalRevenue)}
                tone="mint"
                subtitle={`${data.summary.invoiceCount} فاتورة`}
              />
              <PastelKpiCard
                label="إجمالي المصروفات"
                value={fmtEgp(totalExpenses)}
                tone="rose"
                subtitle={`${data.summary.expenseCount} مصروف${data.summary.refundCount > 0 ? ` · ${data.summary.refundCount} مرتجع` : ''}`}
              />
              <PastelKpiCard
                label="صافي التدفق اليومي"
                value={fmtEgp(netDay)}
                tone={netDay >= 0 ? 'sky' : 'rose'}
                subtitle={netDay >= 0 ? 'فائض نقدي موجب' : 'عجز نقدي عن اليوم'}
              />
            </div>
          </div>

          {expensesByCategory.length > 0 && (
            <PastelDonutChart
              title="توزيع المصاريف حسب البند"
              items={expensesByCategory.map((e) => ({
                name: e.category,
                value: e.amount,
                count: e.count,
              }))}
              totalLabel="إجمالي المصاريف"
              totalTone="rose"
              formatValue={fmtEgp}
            />
          )}

          {/* 1. الإيرادات حسب الطبيب */}
          <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-[15px] font-bold text-slate-900">
                الإيرادات حسب الطبيب
              </h2>
            </div>

            {byDoctor.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                لا توجد إيرادات مسجلة في هذا التاريخ
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs text-slate-500">
                      <th className="text-right font-medium px-5 py-2.5 whitespace-nowrap">
                        الطبيب
                      </th>
                      <th className="text-center font-medium px-4 py-2.5 whitespace-nowrap">
                        عدد المرضى
                      </th>
                      <th className="text-left font-medium px-5 py-2.5 whitespace-nowrap">
                        الإيراد
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {byDoctor.map((doc) => (
                      <tr
                        key={doc.name}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-2.5 text-slate-800 font-medium whitespace-nowrap">
                          {doc.name}
                        </td>
                        <td className="px-4 py-2.5 text-center text-slate-700 font-mono tabular-nums whitespace-nowrap">
                          {doc.patientCount}
                        </td>
                        <td
                          className="px-5 py-2.5 text-left text-slate-800 font-mono tabular-nums whitespace-nowrap"
                          dir="ltr"
                        >
                          {fmtEgp(doc.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/50 font-bold text-slate-900">
                      <td className="px-5 py-3 whitespace-nowrap">
                        إجمالي الإيرادات
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap" />
                      <td
                        className="px-5 py-3 text-left font-mono tabular-nums whitespace-nowrap"
                        dir="ltr"
                      >
                        {fmtEgp(totalDoctorRevenue)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* 2. المصروفات */}
          <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-[15px] font-bold text-slate-900">المصروفات</h2>
            </div>

            {expensesByCategory.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                لا توجد مصروفات مسجلة في هذا التاريخ
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs text-slate-500">
                      <th className="text-right font-medium px-5 py-2.5 whitespace-nowrap">
                        البند
                      </th>
                      <th className="text-left font-medium px-5 py-2.5 whitespace-nowrap">
                        المبلغ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expensesByCategory.map((item) => (
                      <tr
                        key={item.category}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-2.5 text-slate-800 font-medium whitespace-nowrap">
                          {item.category}
                        </td>
                        <td
                          className="px-5 py-2.5 text-left text-slate-800 font-mono tabular-nums whitespace-nowrap"
                          dir="ltr"
                        >
                          {fmtEgp(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/50 font-bold text-slate-900">
                      <td className="px-5 py-3 whitespace-nowrap">
                        إجمالي المصروفات
                      </td>
                      <td
                        className="px-5 py-3 text-left font-mono tabular-nums whitespace-nowrap"
                        dir="ltr"
                      >
                        {fmtEgp(totalCategoryExpenses)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* 3. صافي الخزينة حسب طريقة الدفع */}
          <div className="bg-white rounded-2xl border border-slate-200/70 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="text-[15px] font-bold text-slate-900">
                صافي الخزينة حسب طريقة الدفع
              </h2>
            </div>

            {treasuryRows.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400">
                لا توجد حركات خزينة مسجلة في هذا التاريخ
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs text-slate-500">
                      <th className="text-right font-medium px-5 py-2.5 whitespace-nowrap">
                        طريقة الدفع
                      </th>
                      <th className="text-center font-medium px-4 py-2.5 whitespace-nowrap">
                        المقبوض
                      </th>
                      <th className="text-center font-medium px-4 py-2.5 whitespace-nowrap">
                        المصروف
                      </th>
                      <th className="text-left font-medium px-5 py-2.5 whitespace-nowrap">
                        الصافي
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {treasuryRows.map((row) => (
                      <tr
                        key={row.name}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-2.5 text-slate-800 font-medium whitespace-nowrap">
                          {row.name}
                        </td>
                        <td
                          className="px-4 py-2.5 text-center text-emerald-700 font-mono tabular-nums whitespace-nowrap"
                          dir="ltr"
                        >
                          {fmtEgp(row.collected)}
                        </td>
                        <td
                          className="px-4 py-2.5 text-center text-rose-600 font-mono tabular-nums whitespace-nowrap"
                          dir="ltr"
                        >
                          {fmtEgp(row.spent)}
                        </td>
                        <td
                          className="px-5 py-2.5 text-left text-[#0284c7] font-bold font-mono tabular-nums whitespace-nowrap"
                          dir="ltr"
                        >
                          {fmtEgp(row.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/50 font-bold text-slate-900">
                      <td className="px-5 py-3 whitespace-nowrap">الإجمالي</td>
                      <td
                        className="px-4 py-3 text-center text-emerald-700 font-mono tabular-nums whitespace-nowrap"
                        dir="ltr"
                      >
                        {fmtEgp(totalTreasuryCollected)}
                      </td>
                      <td
                        className="px-4 py-3 text-center text-rose-600 font-mono tabular-nums whitespace-nowrap"
                        dir="ltr"
                      >
                        {fmtEgp(totalTreasurySpent)}
                      </td>
                      <td
                        className="px-5 py-3 text-left text-[#0284c7] font-mono tabular-nums whitespace-nowrap"
                        dir="ltr"
                      >
                        {fmtEgp(totalTreasuryNet)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
