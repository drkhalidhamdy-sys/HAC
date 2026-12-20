'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CreditCard,
  Download,
  Percent,
  Printer,
  Receipt,
  RotateCcw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { formatEGP } from '@/lib/safes';
import {
  PastelDonutChart,
  PastelKpiCard,
  REPORT_DONUT_PALETTE,
} from '@/components/PastelReportKit';

export interface AnalysisInvoice {
  id: string;
  specialtyName: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  date: string;
}

export interface AnalysisExpense {
  id: string;
  categoryName: string;
  amount: number;
  date: string;
}

export interface AnalysisPayment {
  id: string;
  methodName: string;
  amount: number;
  date: string;
}

export interface AnalysisRefund {
  id: string;
  amount: number;
  date: string;
}

export default function FinancialAnalysisClient({
  invoices = [],
  expenses = [],
  payments = [],
  refunds = [],
  specialties = [],
  totalSafeLiquidity = 0,
}: {
  invoices: AnalysisInvoice[];
  expenses: AnalysisExpense[];
  payments: AnalysisPayment[];
  refunds: AnalysisRefund[];
  specialties: string[];
  totalSafeLiquidity: number;
}) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('ALL');

  const inRange = (d: string) => {
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const applyPreset = (preset: 'MONTH' | 'QUARTER' | 'YEAR' | 'ALL') => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${y}-${pad(m + 1)}-${pad(now.getDate())}`;

    if (preset === 'ALL') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    if (preset === 'MONTH') {
      setDateFrom(`${y}-${pad(m + 1)}-01`);
      setDateTo(today);
      return;
    }
    if (preset === 'QUARTER') {
      const qStart = Math.floor(m / 3) * 3;
      setDateFrom(`${y}-${pad(qStart + 1)}-01`);
      setDateTo(today);
      return;
    }
    setDateFrom(`${y}-01-01`);
    setDateTo(today);
  };

  const filteredInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status !== 'CANCELLED' &&
          inRange(i.date) &&
          (specialtyFilter === 'ALL' || i.specialtyName === specialtyFilter)
      ),
    [invoices, dateFrom, dateTo, specialtyFilter]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inRange(e.date)),
    [expenses, dateFrom, dateTo]
  );

  const filteredPayments = useMemo(
    () => payments.filter((p) => inRange(p.date)),
    [payments, dateFrom, dateTo]
  );

  const filteredRefunds = useMemo(
    () => refunds.filter((r) => inRange(r.date)),
    [refunds, dateFrom, dateTo]
  );

  const ratios = useMemo(() => {
    const totalBilled = filteredInvoices.reduce((acc, i) => acc + i.totalAmount, 0);
    const totalCollected = filteredInvoices.reduce((acc, i) => acc + i.paidAmount, 0);
    const totalExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
    const totalRefunds = filteredRefunds.reduce((acc, r) => acc + r.amount, 0);
    const netRevenue = Math.max(0, totalBilled - totalRefunds);
    const netProfit = netRevenue - totalExpenses;

    const profitMargin =
      netRevenue > 0 ? Math.round((netProfit / netRevenue) * 1000) / 10 : 0;
    const collectionRate =
      totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 1000) / 10 : 0;
    const expenseRatio =
      netRevenue > 0 ? Math.round((totalExpenses / netRevenue) * 1000) / 10 : 0;
    const avgInvoice =
      filteredInvoices.length > 0 ? totalBilled / filteredInvoices.length : 0;
    const refundRate =
      totalBilled > 0 ? Math.round((totalRefunds / totalBilled) * 1000) / 10 : 0;

    // Distinct expense months for average monthly burn
    const expenseMonths = new Set(
      filteredExpenses.map((e) => e.date.slice(0, 7)).filter(Boolean)
    );
    const avgMonthlyBurn =
      expenseMonths.size > 0 ? totalExpenses / expenseMonths.size : 0;
    const liquidityMonths =
      avgMonthlyBurn > 0
        ? Math.round((totalSafeLiquidity / avgMonthlyBurn) * 10) / 10
        : null;

    return {
      totalBilled,
      totalCollected,
      totalExpenses,
      totalRefunds,
      netRevenue,
      netProfit,
      profitMargin,
      collectionRate,
      expenseRatio,
      avgInvoice,
      refundRate,
      liquidityMonths,
      invoicesCount: filteredInvoices.length,
    };
  }, [
    filteredInvoices,
    filteredExpenses,
    filteredRefunds,
    totalSafeLiquidity,
  ]);

  const monthlyTrend = useMemo(() => {
    const map = new Map<
      string,
      { billed: number; collected: number; expenses: number }
    >();

    for (const inv of filteredInvoices) {
      const m = inv.date.slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) || { billed: 0, collected: 0, expenses: 0 };
      cur.billed += inv.totalAmount;
      cur.collected += inv.paidAmount;
      map.set(m, cur);
    }

    for (const exp of filteredExpenses) {
      const m = exp.date.slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) || { billed: 0, collected: 0, expenses: 0 };
      cur.expenses += exp.amount;
      map.set(m, cur);
    }

    return Array.from(map.entries())
      .map(([month, v]) => {
        const profit = v.billed - v.expenses;
        const margin =
          v.billed > 0 ? Math.round((profit / v.billed) * 1000) / 10 : 0;
        return { month, ...v, profit, margin };
      })
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 12);
  }, [filteredInvoices, filteredExpenses]);

  const specialtyBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { count: number; billed: number; collected: number }
    >();
    for (const inv of filteredInvoices) {
      const key = inv.specialtyName || 'عام';
      const cur = map.get(key) || { count: 0, billed: 0, collected: 0 };
      cur.count += 1;
      cur.billed += inv.totalAmount;
      cur.collected += inv.paidAmount;
      map.set(key, cur);
    }
    const grandTotal = Math.max(1, ratios.totalBilled);
    return Array.from(map.entries())
      .map(([name, v]) => ({
        name,
        ...v,
        sharePct: Math.round((v.billed / grandTotal) * 1000) / 10,
        collectionPct:
          v.billed > 0 ? Math.round((v.collected / v.billed) * 100) : 0,
      }))
      .sort((a, b) => b.billed - a.billed);
  }, [filteredInvoices, ratios.totalBilled]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of filteredExpenses) {
      const key = exp.categoryName || 'مصروفات عامة';
      map.set(key, (map.get(key) || 0) + exp.amount);
    }
    const total = Math.max(1, ratios.totalExpenses);
    return Array.from(map.entries())
      .map(([name, amount]) => ({
        name,
        amount,
        pct: Math.round((amount / total) * 1000) / 10,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses, ratios.totalExpenses]);

  const paymentMethodBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; amount: number }>();
    let total = 0;
    for (const p of filteredPayments) {
      const key = p.methodName || 'نقدي';
      const cur = map.get(key) || { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += p.amount;
      total += p.amount;
      map.set(key, cur);
    }
    const denom = Math.max(1, total);
    return Array.from(map.entries())
      .map(([name, v]) => ({
        name,
        ...v,
        pct: Math.round((v.amount / denom) * 1000) / 10,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredPayments]);

  const hasActiveFilters =
    Boolean(dateFrom) || Boolean(dateTo) || specialtyFilter !== 'ALL';

  const handleExportCsv = () => {
    const bom = '\uFEFF';
    const headers = ['الشهر', 'إجمالي الإيرادات', 'التحصيل الفعلي', 'المصروفات', 'صافي الربح', 'هامش الربح %'];
    const rows = monthlyTrend.map((m) => [
      m.month,
      m.billed.toFixed(2),
      m.collected.toFixed(2),
      m.expenses.toFixed(2),
      m.profit.toFixed(2),
      `${m.margin}%`,
    ]);
    const csv = bom + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financial-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-sky-600" />
            التحليل المالي ومؤشرات الربحية
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تحليل نسب الأداء المالي، كفاءة التحصيل، ربحية التخصصات، والاتجاه الشهري للأرباح
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            تصدير CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            طباعة التحليل
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'MONTH', label: 'الشهر الحالي' },
              { id: 'QUARTER', label: 'الربع الحالي' },
              { id: 'YEAR', label: 'السنة الحالية' },
              { id: 'ALL', label: 'الكل' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as any)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-sky-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-sky-700 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setSpecialtyFilter('ALL');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل التخصصات الطبية</option>
            {specialties.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* 6 Financial Ratio Pastel KPI Cards */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <PastelKpiCard
            label="هامش الربح الصافي"
            value={`${ratios.profitMargin}%`}
            tone={ratios.profitMargin >= 0 ? 'mint' : 'rose'}
            subtitle={`صافي الربح: ${formatEGP(ratios.netProfit)}`}
            icon={TrendingUp}
          />
          <PastelKpiCard
            label="كفاءة التحصيل النقدي"
            value={`${ratios.collectionRate}%`}
            tone="sky"
            subtitle={`المحصّل ${formatEGP(ratios.totalCollected)} من ${formatEGP(ratios.totalBilled)}`}
            icon={ShieldCheck}
          />
          <PastelKpiCard
            label="نسبة المصروفات للإيرادات"
            value={`${ratios.expenseRatio}%`}
            tone="rose"
            subtitle={`إجمالي المصروفات: ${formatEGP(ratios.totalExpenses)}`}
            icon={Percent}
          />
          <PastelKpiCard
            label="متوسط قيمة الفاتورة"
            value={formatEGP(ratios.avgInvoice)}
            tone="slate"
            subtitle={`من إجمالي ${ratios.invoicesCount} فاتورة`}
            icon={Receipt}
          />
          <PastelKpiCard
            label="نسبة المرتجعات"
            value={`${ratios.refundRate}%`}
            tone="amber"
            subtitle={`قيمة المرتجعات: ${formatEGP(ratios.totalRefunds)}`}
            icon={TrendingDown}
          />
          <PastelKpiCard
            label="تغطية السيولة التشغيلية"
            value={
              ratios.liquidityMonths !== null
                ? `${ratios.liquidityMonths} شهر`
                : 'ممتازة'
            }
            tone="sky"
            dir="rtl"
            subtitle={`السيولة الحالية: ${formatEGP(totalSafeLiquidity)}`}
            icon={Activity}
          />
        </div>
      </div>

      {/* Monthly Performance Trend Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            الأداء المالي الشهري (الإيرادات مقابل المصروفات)
          </h2>
          <span className="text-xs text-slate-500">أحدث {monthlyTrend.length} أشهر</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-xs text-slate-600">
                <th className="py-3 px-4">الشهر</th>
                <th className="py-3 px-4">الإيرادات الفوترية</th>
                <th className="py-3 px-4">التحصيل النقدي</th>
                <th className="py-3 px-4">المصروفات</th>
                <th className="py-3 px-4">صافي الربح</th>
                <th className="py-3 px-4">هامش الربح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthlyTrend.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                    لا توجد بيانات مالية في الفترة المحددة
                  </td>
                </tr>
              ) : (
                monthlyTrend.map((m) => (
                  <tr key={m.month} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {m.month}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-800">
                      {formatEGP(m.billed)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-sky-700">
                      {formatEGP(m.collected)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-rose-700">
                      {formatEGP(m.expenses)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-bold">
                      <span
                        className={
                          m.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }
                      >
                        {formatEGP(m.profit)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-xs ${
                          m.margin >= 25
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : m.margin >= 0
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {m.margin}%
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Breakdowns Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Specialty Revenue Share */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            مساهمة التخصصات الطبية في الإيرادات
          </h2>
          {specialtyBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد فواتير مسجلة</p>
          ) : (
            <div className="space-y-3.5">
              {specialtyBreakdown.map((sp, idx) => (
                <div key={sp.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {sp.name}{' '}
                      <span className="text-slate-400 font-normal">
                        ({sp.count} فاتورة · تحصيل {sp.collectionPct}%)
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatEGP(sp.billed)} ({sp.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, sp.sharePct)}%`,
                        backgroundColor:
                          REPORT_DONUT_PALETTE[idx % REPORT_DONUT_PALETTE.length],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Expense Structure Donut & Payment Methods */}
        <div className="space-y-6">
          <PastelDonutChart
            title="المصاريف حسب الفئة"
            items={expenseBreakdown.map((ex) => ({
              name: ex.name,
              value: ex.amount,
            }))}
            totalLabel="إجمالي المصاريف"
            totalTone="rose"
            formatValue={formatEGP}
            emptyText="لا توجد مصروفات مسجلة في هذه الفترة"
          />

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-sky-600" />
              توزيع التحصيلات حسب وسيلة الدفع
            </h2>
            {paymentMethodBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد تحصيلات مسجلة</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {paymentMethodBreakdown.map((pm) => (
                  <div
                    key={pm.name}
                    className="py-2 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {pm.name}
                      </span>
                      <span className="text-slate-400 mr-2">
                        ({pm.count} عملية)
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatEGP(pm.amount)} ({pm.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
