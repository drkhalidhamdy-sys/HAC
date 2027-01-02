'use client';

import { useCallback, useEffect, useState } from 'react';
import { Printer, Copy, Check, ArrowLeftRight } from 'lucide-react';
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
    priorDayRefundCount?: number;
    totalOutstandingToday: number;
    netDay: number;
    storeSafeRemittanceTotal?: number;
  };
  storeSupplySummary?: {
    storeSafeName?: string;
    totalAmount: number;
    autoServiceSuppliesTotal?: number;
    autoServiceSuppliesCount?: number;
    autoServiceSuppliesReversalsTotal?: number;
    doctorDisbursementsTotal?: number;
    doctorDisbursementsCount?: number;
    count: number;
    bySourceSafe?: {
      safeName: string;
      autoAmount: number;
      disbursementAmount: number;
      totalAmount: number;
    }[];
    autoServiceSupplyItems?: {
      id: string;
      referenceId: string;
      invoiceNumber: string;
      safeName: string;
      amount: number;
      description: string;
      createdAt: string;
    }[];
    items: {
      id: string;
      expenseVoucherNo: string;
      disbursementVoucherNo: string | null;
      doctorName: string | null;
      storePct: string | null;
      safeName: string;
      amount: number;
      description: string;
    }[];
  };
  byDoctor: {
    name: string;
    specialty?: string | null;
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
  const storeSafeName = data?.storeSupplySummary?.storeSafeName || 'خزينة المخزن';
  const storeRemittanceTotal =
    data?.storeSupplySummary?.totalAmount ??
    data?.summary.storeSafeRemittanceTotal ??
    0;
  const autoSuppliesTotal = data?.storeSupplySummary?.autoServiceSuppliesTotal ?? 0;
  const autoSuppliesCount = data?.storeSupplySummary?.autoServiceSuppliesCount ?? 0;
  const doctorDisbursementsTotal =
    data?.storeSupplySummary?.doctorDisbursementsTotal ?? 0;
  const doctorDisbursementsCount =
    data?.storeSupplySummary?.doctorDisbursementsCount ??
    data?.storeSupplySummary?.items?.length ??
    0;
  const autoSupplyItems = data?.storeSupplySummary?.autoServiceSupplyItems ?? [];
  const disbursementItems = data?.storeSupplySummary?.items ?? [];
  const remittanceBySourceSafe = data?.storeSupplySummary?.bySourceSafe ?? [];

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
          {/* Summary 4 Pastel KPI Cards */}
          <div className="bg-white rounded-2xl border border-slate-200/70 shadow-xs p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <PastelKpiCard
                label="إجمالي الإيرادات"
                value={fmtEgp(totalRevenue)}
                tone="mint"
                subtitle={`${data.summary.invoiceCount} فاتورة${data.summary.refundCount > 0 ? ` · ${data.summary.refundCount} مرتجع مستبعد` : ''}`}
              />
              <PastelKpiCard
                label="إجمالي المصروفات"
                value={fmtEgp(totalExpenses)}
                tone="rose"
                subtitle={`${data.summary.expenseCount} مصروف${(data.summary.priorDayRefundCount ?? 0) > 0 ? ` · ${data.summary.priorDayRefundCount} مرتجع سابق` : ''}`}
              />
              <PastelKpiCard
                label="صافي التدفق اليومي"
                value={fmtEgp(netDay)}
                tone={netDay >= 0 ? 'sky' : 'rose'}
                subtitle={netDay >= 0 ? 'فائض نقدي موجب' : 'عجز نقدي عن اليوم'}
              />
              <PastelKpiCard
                label={`المطلوب توريده لـ ${storeSafeName}`}
                value={fmtEgp(storeRemittanceTotal)}
                tone="amber"
                subtitle={
                  storeRemittanceTotal > 0
                    ? `تلقائي: ${fmtMoney(autoSuppliesTotal)}${doctorDisbursementsTotal > 0 ? ` · أطباء: ${fmtMoney(doctorDisbursementsTotal)}` : ''}`
                    : 'لا توجد مستلزمات مطلوبة للتوريد اليوم'
                }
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
                          <span>{doc.name}</span>
                          {doc.specialty && (
                            <span className="mr-2 text-xs font-normal text-slate-500">
                              — {doc.specialty}
                            </span>
                          )}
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

          {/* 1.5. المبلغ المطلوب توريده لخزنة المخزن (المستلزمات المخصومة تلقائياً + صرف مستلزمات الأطباء) */}
          {(storeRemittanceTotal > 0 || autoSupplyItems.length > 0 || disbursementItems.length > 0) && (
            <div className="bg-amber-50/70 rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-3 bg-amber-100/50">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <ArrowLeftRight className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-bold text-amber-950">
                      المبلغ المطلوب توريده لـ {storeSafeName}
                    </h2>
                    <p className="text-xs text-amber-900/90 mt-0.5">
                      يشمل قيمة المستلزمات المخصومة تلقائياً من فواتير الخدمات
                      {doctorDisbursementsTotal > 0
                        ? ' بالإضافة إلى فواتير صرف مستلزمات الأطباء'
                        : ''}{' '}
                      — ليتم تسليمها نقداً إلى {storeSafeName}.
                    </p>
                  </div>
                </div>
                <div
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-mono font-black text-base tabular-nums shadow-xs"
                  dir="ltr"
                >
                  {fmtEgp(storeRemittanceTotal)}
                </div>
              </div>

              {/* Breakdown summary bar */}
              <div className="px-5 py-3 bg-white/90 border-b border-amber-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900 font-bold">
                    <span>مستلزمات مخصومة تلقائياً ({autoSuppliesCount} فاتورة):</span>
                    <span className="font-mono font-black" dir="ltr">
                      {fmtEgp(autoSuppliesTotal)}
                    </span>
                  </span>
                  {doctorDisbursementsTotal > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-900 font-bold">
                      <span>صرف مستلزمات أطباء ({doctorDisbursementsCount}):</span>
                      <span className="font-mono font-black" dir="ltr">
                        {fmtEgp(doctorDisbursementsTotal)}
                      </span>
                    </span>
                  )}
                </div>

                {remittanceBySourceSafe.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-slate-700">
                    <span className="font-bold text-slate-500">خزينة السحب:</span>
                    {remittanceBySourceSafe.map((s) => (
                      <span
                        key={s.safeName}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-bold"
                      >
                        <span>{s.safeName}:</span>
                        <span className="font-mono text-amber-800" dir="ltr">
                          {fmtEgp(s.totalAmount)}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Auto-deducted service supplies table */}
              {autoSupplyItems.length > 0 && (
                <div className="overflow-x-auto bg-white/80">
                  <div className="px-5 py-2 bg-slate-50/80 border-b border-slate-100 text-[11px] font-black text-slate-600">
                    تفاصيل المستلزمات المخصومة تلقائياً من فواتير اليوم ({autoSupplyItems.length})
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-amber-100 text-amber-900">
                        <th className="text-right font-bold px-5 py-2.5 whitespace-nowrap">
                          رقم الفاتورة
                        </th>
                        <th className="text-right font-bold px-4 py-2.5 whitespace-nowrap">
                          خزينة الخصم
                        </th>
                        <th className="text-right font-bold px-4 py-2.5 whitespace-nowrap">
                          الخدمة / تفاصيل المستلزمات
                        </th>
                        <th className="text-left font-bold px-5 py-2.5 whitespace-nowrap">
                          قيمة المستلزمات
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-100/70">
                      {autoSupplyItems.map((item) => (
                        <tr key={item.id} className="hover:bg-amber-50/40">
                          <td
                            className="px-5 py-2.5 font-mono font-bold text-slate-800 whitespace-nowrap text-right"
                            dir="ltr"
                          >
                            {item.invoiceNumber}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-700 whitespace-nowrap">
                            {item.safeName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {item.description}
                          </td>
                          <td
                            className="px-5 py-2.5 text-left font-mono font-black text-amber-700 tabular-nums whitespace-nowrap"
                            dir="ltr"
                          >
                            {fmtEgp(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Doctor disbursements table (if any) */}
              {disbursementItems.length > 0 && (
                <div className="overflow-x-auto bg-white/80 border-t border-amber-100">
                  <div className="px-5 py-2 bg-slate-50/80 border-b border-slate-100 text-[11px] font-black text-slate-600">
                    فواتير صرف مستلزمات الأطباء لصالح المخزن ({disbursementItems.length})
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-emerald-100 text-emerald-800">
                        <th className="text-right font-bold px-5 py-2.5 whitespace-nowrap">
                          خزينة العيادات
                        </th>
                        <th className="text-right font-bold px-4 py-2.5 whitespace-nowrap">
                          البيان / الطبيب
                        </th>
                        <th className="text-center font-bold px-4 py-2.5 whitespace-nowrap">
                          رقم فاتورة الصرف
                        </th>
                        <th className="text-left font-bold px-5 py-2.5 whitespace-nowrap">
                          المبلغ المستحق للمخزن
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-100/70">
                      {disbursementItems.map((item) => (
                        <tr key={item.id} className="hover:bg-emerald-50/40">
                          <td className="px-5 py-2.5 font-bold text-slate-800 whitespace-nowrap">
                            {item.safeName}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">
                            {item.doctorName
                              ? `حصة المركز (${item.storePct || ''}) — د. ${item.doctorName}`
                              : item.description}
                          </td>
                          <td className="px-4 py-2.5 text-center font-mono font-semibold text-slate-600 whitespace-nowrap">
                            {item.disbursementVoucherNo || item.expenseVoucherNo}
                          </td>
                          <td
                            className="px-5 py-2.5 text-left font-mono font-black text-emerald-700 tabular-nums whitespace-nowrap"
                            dir="ltr"
                          >
                            {fmtEgp(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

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
