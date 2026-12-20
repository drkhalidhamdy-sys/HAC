'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  List,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { rowsToCsv } from '@/lib/data-management';
import { formatEGP } from '@/lib/safes';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';
import type {
  LedgerEntryKind,
  RevenueExpenseEntry,
  RevenueExpensePayload,
} from '@/lib/revenue-expenses-server';

type ViewMode = 'DAILY_SUMMARY' | 'DAILY_DETAILED';
type QuickPeriod =
  | 'TODAY'
  | 'LAST_7'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_YEAR'
  | 'ALL'
  | 'CUSTOM';

interface DailySummaryRow {
  date: string;
  entriesCount: number;
  revenueCount: number;
  expenseCount: number;
  refundCount: number;
  grossRevenue: number;
  refunds: number;
  netRevenue: number;
  expenses: number;
  dayNet: number;
  runningNet: number;
  retroactiveCount: number;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function getPeriodRange(
  preset: QuickPeriod,
  referenceIso?: string
): { from: string; to: string } {
  const now = referenceIso ? new Date(referenceIso) : new Date();
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const y = safeNow.getUTCFullYear();
  const m = safeNow.getUTCMonth();
  const d = safeNow.getUTCDate();
  const today = `${y}-${pad2(m + 1)}-${pad2(d)}`;
  if (preset === 'TODAY') return { from: today, to: today };
  if (preset === 'LAST_7') {
    const start = new Date(Date.UTC(y, m, d - 6));
    return {
      from: `${start.getUTCFullYear()}-${pad2(start.getUTCMonth() + 1)}-${pad2(start.getUTCDate())}`,
      to: today,
    };
  }
  if (preset === 'THIS_MONTH') {
    return { from: `${y}-${pad2(m + 1)}-01`, to: today };
  }
  if (preset === 'LAST_MONTH') {
    const start = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0));
    return {
      from: `${start.getUTCFullYear()}-${pad2(start.getUTCMonth() + 1)}-${pad2(start.getUTCDate())}`,
      to: `${end.getUTCFullYear()}-${pad2(end.getUTCMonth() + 1)}-${pad2(end.getUTCDate())}`,
    };
  }
  if (preset === 'THIS_YEAR') {
    return { from: `${y}-01-01`, to: today };
  }
  return { from: '', to: '' };
}

function formatArabicDayHeader(ymd: string): string {
  if (!ymd) return 'غير محدد';
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return ymd;
  const weekday = ARABIC_WEEKDAYS[dt.getUTCDay()] || '';
  const monthName = ARABIC_MONTHS[m - 1] || '';
  return `${weekday}، ${d} ${monthName} ${y}`;
}

function triggerCsvDownload(csvText: string, filename: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function RevenueExpensesClient({
  initialData,
}: {
  initialData: RevenueExpensePayload;
}) {
  const [payload, setPayload] = useState<RevenueExpensePayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  // Core Display Mode: إجمالي اليوم vs تفصيلي اليوم
  const [viewMode, setViewMode] = useState<ViewMode>('DAILY_SUMMARY');

  // Rich Filters
  const defaultRange = useMemo(
    () => getPeriodRange('THIS_MONTH', initialData.generatedAt),
    [initialData.generatedAt]
  );
  const [periodPreset, setPeriodPreset] = useState<QuickPeriod>('THIS_MONTH');
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);
  const [kindFilter, setKindFilter] = useState<'ALL' | LedgerEntryKind>('ALL');
  const [safeFilter, setSafeFilter] = useState<string>('LINKED_ONLY');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [retroactiveOnly, setRetroactiveOnly] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/invoices/revenue-expenses', { headers });
      if (res.ok) {
        const json = (await res.json()) as RevenueExpensePayload;
        setPayload(json);
      }
    } catch {
      // keep existing data on transient failure
    } finally {
      setRefreshing(false);
    }
  }, []);

  const applyPeriodPreset = (preset: QuickPeriod) => {
    setPeriodPreset(preset);
    if (preset !== 'CUSTOM') {
      const range = getPeriodRange(preset);
      setFromDate(range.from);
      setToDate(range.to);
    }
  };

  const resetFilters = () => {
    const range = getPeriodRange('THIS_MONTH');
    setPeriodPreset('THIS_MONTH');
    setFromDate(range.from);
    setToDate(range.to);
    setKindFilter('ALL');
    setSafeFilter('LINKED_ONLY');
    setCategoryFilter('ALL');
    setSearchQuery('');
    setRetroactiveOnly(false);
  };

  const drillDownToDay = (dateStr: string) => {
    setPeriodPreset('CUSTOM');
    setFromDate(dateStr);
    setToDate(dateStr);
    setViewMode('DAILY_DETAILED');
  };

  // Filtered detailed entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payload.entries.filter((entry) => {
      if (fromDate && entry.date && entry.date < fromDate) return false;
      if (toDate && entry.date && entry.date > toDate) return false;
      if (kindFilter !== 'ALL' && entry.kind !== kindFilter) return false;

      if (safeFilter === 'LINKED_ONLY') {
        if (!entry.safeLinkedToAccounts) return false;
      } else if (safeFilter !== 'ALL_SAFES') {
        if (entry.safeId !== safeFilter) return false;
      }

      if (
        categoryFilter !== 'ALL' &&
        entry.categoryOrMethod !== categoryFilter
      ) {
        return false;
      }

      if (retroactiveOnly && !entry.isRetroactive) return false;

      if (q) {
        const hay = [
          entry.referenceNo,
          entry.sourceLabel,
          entry.categoryOrMethod,
          entry.partyName,
          entry.description,
          entry.safeName,
          entry.date,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    payload.entries,
    fromDate,
    toDate,
    kindFilter,
    safeFilter,
    categoryFilter,
    searchQuery,
    retroactiveOnly,
  ]);

  // Compute running cumulative balance in chronological order, then return newest-first for display
  const detailedWithRunning = useMemo(() => {
    const asc = [...filteredEntries].sort((a, b) =>
      (a.timestamp || a.date).localeCompare(b.timestamp || b.date)
    );
    let running = 0;
    const withBalance = asc.map((item) => {
      running = round2(running + item.netImpact);
      return { ...item, runningNet: running };
    });
    return withBalance.reverse();
  }, [filteredEntries]);

  // Group detailed rows by day for clean day-by-day visual blocks in تفصيلي اليوم
  const detailedGroupedByDay = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        dayRevenue: number;
        dayRefunds: number;
        dayExpenses: number;
        dayNet: number;
        items: (RevenueExpenseEntry & { runningNet: number })[];
      }
    >();

    for (const row of detailedWithRunning) {
      const key = row.date || 'غير محدد';
      if (!map.has(key)) {
        map.set(key, {
          date: key,
          dayRevenue: 0,
          dayRefunds: 0,
          dayExpenses: 0,
          dayNet: 0,
          items: [],
        });
      }
      const grp = map.get(key)!;
      grp.dayRevenue = round2(grp.dayRevenue + row.revenueAmount);
      grp.dayRefunds = round2(grp.dayRefunds + row.refundAmount);
      grp.dayExpenses = round2(grp.dayExpenses + row.expenseAmount);
      grp.dayNet = round2(grp.dayNet + row.netImpact);
      grp.items.push(row);
    }

    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [detailedWithRunning]);

  // Daily Summary aggregation (إجمالي اليوم)
  const dailySummaryRows = useMemo<DailySummaryRow[]>(() => {
    const map = new Map<string, Omit<DailySummaryRow, 'runningNet'>>();

    for (const e of filteredEntries) {
      const key = e.date || 'غير محدد';
      if (!map.has(key)) {
        map.set(key, {
          date: key,
          entriesCount: 0,
          revenueCount: 0,
          expenseCount: 0,
          refundCount: 0,
          grossRevenue: 0,
          refunds: 0,
          netRevenue: 0,
          expenses: 0,
          dayNet: 0,
          retroactiveCount: 0,
        });
      }
      const row = map.get(key)!;
      row.entriesCount += 1;
      if (e.isRetroactive) {
        row.retroactiveCount += 1;
      }
      if (e.kind === 'REVENUE') {
        row.revenueCount += 1;
        row.grossRevenue = round2(row.grossRevenue + e.revenueAmount);
      } else if (e.kind === 'REFUND') {
        row.refundCount += 1;
        row.refunds = round2(row.refunds + e.refundAmount);
      } else {
        row.expenseCount += 1;
        row.expenses = round2(row.expenses + e.expenseAmount);
      }
      row.netRevenue = round2(row.grossRevenue - row.refunds);
      row.dayNet = round2(row.netRevenue - row.expenses);
    }

    const asc = Array.from(map.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    let running = 0;
    const withRunning: DailySummaryRow[] = asc.map((r) => {
      running = round2(running + r.dayNet);
      return { ...r, runningNet: running };
    });

    return withRunning.reverse();
  }, [filteredEntries]);

  // KPI Totals & Period Highlights across filtered rows
  const totals = useMemo(() => {
    let grossRevenue = 0;
    let totalRefunds = 0;
    let totalExpenses = 0;
    let retroactiveCount = 0;
    let maxIncome = 0;
    let maxIncomeLabel = '';
    let maxExpense = 0;
    let maxExpenseLabel = '';
    const expenseByCat = new Map<string, { value: number; count: number }>();

    for (const e of filteredEntries) {
      grossRevenue += e.revenueAmount;
      totalRefunds += e.refundAmount;
      totalExpenses += e.expenseAmount;
      if (e.isRetroactive) retroactiveCount += 1;

      if (e.revenueAmount > maxIncome) {
        maxIncome = e.revenueAmount;
        maxIncomeLabel = e.partyName || e.categoryOrMethod || e.sourceLabel;
      }
      if (e.expenseAmount > maxExpense) {
        maxExpense = e.expenseAmount;
        maxExpenseLabel = e.categoryOrMethod || e.description || 'غير مصنف';
      }
      if (e.expenseAmount > 0) {
        const catKey = (e.categoryOrMethod || 'غير مصنف').trim() || 'غير مصنف';
        const cur = expenseByCat.get(catKey) || { value: 0, count: 0 };
        cur.value = round2(cur.value + e.expenseAmount);
        cur.count += 1;
        expenseByCat.set(catKey, cur);
      }
    }

    const netRevenue = round2(grossRevenue - totalRefunds);
    const netBalance = round2(netRevenue - totalExpenses);
    const daysCount = dailySummaryRows.length;
    const entriesCount = filteredEntries.length;
    const avgDailyExpense = daysCount > 0 ? round2(totalExpenses / daysCount) : 0;
    const totalVolume = grossRevenue + totalExpenses + totalRefunds;
    const avgTransaction = entriesCount > 0 ? round2(totalVolume / entriesCount) : 0;

    const expenseDonutItems = Array.from(expenseByCat.entries())
      .map(([name, v]) => ({ name, value: v.value, count: v.count }))
      .sort((a, b) => b.value - a.value);

    return {
      grossRevenue: round2(grossRevenue),
      totalRefunds: round2(totalRefunds),
      netRevenue,
      totalExpenses: round2(totalExpenses),
      netBalance,
      daysCount,
      entriesCount,
      retroactiveCount,
      avgDailyExpense,
      avgTransaction,
      maxIncome: round2(maxIncome),
      maxIncomeLabel,
      maxExpense: round2(maxExpense),
      maxExpenseLabel,
      expenseDonutItems,
    };
  }, [filteredEntries, dailySummaryRows.length]);

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (viewMode === 'DAILY_SUMMARY') {
      const cols = [
        { key: 'date', label: 'التاريخ' },
        { key: 'entriesCount', label: 'عدد الحركات' },
        { key: 'grossRevenue', label: 'إجمالي الإيرادات' },
        { key: 'refunds', label: 'المرتجعات' },
        { key: 'netRevenue', label: 'صافي الإيرادات' },
        { key: 'expenses', label: 'إجمالي المصروفات' },
        { key: 'dayNet', label: 'صافي اليوم' },
        { key: 'runningNet', label: 'الرصيد التراكمي' },
      ];
      const csv = rowsToCsv(
        cols,
        dailySummaryRows as unknown as Record<string, unknown>[],
        true
      );
      triggerCsvDownload(csv, `revenue-expenses-daily-summary-${stamp}.csv`);
    } else {
      const cols = [
        { key: 'date', label: 'التاريخ' },
        { key: 'timeLabel', label: 'الوقت' },
        { key: 'sourceLabel', label: 'النوع' },
        { key: 'referenceNo', label: 'المرجع' },
        { key: 'categoryOrMethod', label: 'البند / طريقة الدفع' },
        { key: 'partyName', label: 'الجهة / المريض' },
        { key: 'description', label: 'البيان' },
        { key: 'safeName', label: 'الخزينة' },
        { key: 'revenueAmount', label: 'الإيراد' },
        { key: 'refundAmount', label: 'المرتجع' },
        { key: 'expenseAmount', label: 'المصروف' },
        { key: 'runningNet', label: 'الرصيد التراكمي' },
      ];
      const csv = rowsToCsv(
        cols,
        detailedWithRunning as unknown as Record<string, unknown>[],
        true
      );
      triggerCsvDownload(csv, `revenue-expenses-detailed-${stamp}.csv`);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[#0284c7]" />
            كشف الإيرادات والمصروفات
          </h1>
          <div className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              كشف للعرض والمراجعة فقط (غير قابل للتعديل)
            </span>
            <span aria-hidden="true">·</span>
            <span>
              يُقرأ تلقائياً من التحصيلات والمصروفات والمرتجعات وحركات الخزائن
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            تحديث
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            تصدير Excel
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة الكشف
          </button>
        </div>
      </div>

      {/* Print-only Header */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <div className="text-xl font-bold text-slate-900">
          كشف الإيرادات والمصروفات (
          {viewMode === 'DAILY_SUMMARY' ? 'إجمالي اليوم' : 'تفصيلي اليوم'})
        </div>
        <div className="text-xs text-slate-600 mt-1">
          الفترة: {fromDate || 'البداية'} إلى {toDate || 'اليوم'} · عدد الحركات:{' '}
          {totals.entriesCount}
        </div>
      </div>

      {/* Period Summary Pastel Cards (Mirroring Reference Financial Report Style) */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">ملخص الفترة</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {totals.daysCount} يوم · {totals.entriesCount} حركة مالية
          </span>
        </div>

        {/* Hero Net Cashflow Pastel Card */}
        <PastelKpiCard
          label="صافي التدفق النقدي"
          value={
            totals.netBalance < 0
              ? `-${formatEGP(Math.abs(totals.netBalance))}`
              : formatEGP(totals.netBalance)
          }
          tone={totals.netBalance >= 0 ? 'mint' : 'rose'}
          subtitle={`صافي الإيرادات بعد المرتجعات: ${formatEGP(totals.netRevenue)}`}
          icon={Wallet}
        />

        {/* Core Pastel Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <PastelKpiCard
            compact
            label="إجمالي الإيرادات"
            value={formatEGP(totals.grossRevenue)}
            tone="mint"
            subtitle={
              totals.maxIncome > 0
                ? `أعلى دخل: ${formatEGP(totals.maxIncome)}`
                : 'لا توجد إيرادات بالفترة'
            }
            icon={TrendingUp}
          />

          <PastelKpiCard
            compact
            label="إجمالي المصروفات"
            value={formatEGP(totals.totalExpenses)}
            tone="rose"
            subtitle={
              totals.maxExpense > 0
                ? `أعلى مصروف: ${formatEGP(totals.maxExpense)} (${totals.maxExpenseLabel})`
                : 'لا توجد مصروفات بالفترة'
            }
            icon={TrendingDown}
          />

          <PastelKpiCard
            compact
            label="عدد المعاملات / الأيام"
            value={`${totals.entriesCount} / ${totals.daysCount}`}
            tone="sky"
            subtitle={`متوسط المعاملة: ${formatEGP(totals.avgTransaction)}`}
          />

          <PastelKpiCard
            compact
            label="المرتجعات ومتوسط الإنفاق"
            value={formatEGP(totals.totalRefunds)}
            tone="amber"
            subtitle={`متوسط الإنفاق اليومي: ${formatEGP(totals.avgDailyExpense)}`}
            icon={RotateCcw}
          />
        </div>
      </section>

      {/* Expenses Breakdown Donut Chart */}
      {totals.expenseDonutItems.length > 0 && (
        <PastelDonutChart
          title="المصاريف حسب البند"
          items={totals.expenseDonutItems}
          totalLabel="إجمالي المصاريف"
          totalTone="rose"
          formatValue={formatEGP}
        />
      )}

      {/* Filters & View Mode Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 print:hidden">
        {/* Row 1: Display Mode Selector + Quick Date Presets */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold text-slate-700">
              طريقة العرض:
            </span>
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('DAILY_SUMMARY')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'DAILY_SUMMARY'
                    ? 'bg-white text-[#0284c7] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                إجمالي اليوم
              </button>
              <button
                type="button"
                onClick={() => setViewMode('DAILY_DETAILED')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'DAILY_DETAILED'
                    ? 'bg-white text-[#0284c7] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                تفصيلي اليوم
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'TODAY', label: 'اليوم' },
              { id: 'LAST_7', label: 'آخر 7 أيام' },
              { id: 'THIS_MONTH', label: 'هذا الشهر' },
              { id: 'LAST_MONTH', label: 'الشهر الماضي' },
              { id: 'THIS_YEAR', label: 'هذا العام' },
              { id: 'ALL', label: 'كل الفترات' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPeriodPreset(p.id as QuickPeriod)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  periodPreset === p.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Granular Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              من تاريخ
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setPeriodPreset('CUSTOM');
                setFromDate(e.target.value);
              }}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              إلى تاريخ
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setPeriodPreset('CUSTOM');
                setToDate(e.target.value);
              }}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              نوع الحركة
            </label>
            <select
              value={kindFilter}
              onChange={(e) =>
                setKindFilter(e.target.value as 'ALL' | LedgerEntryKind)
              }
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">الكل (إيرادات ومصروفات)</option>
              <option value="REVENUE">الإيرادات فقط</option>
              <option value="EXPENSE">المصروفات فقط</option>
              <option value="REFUND">المرتجعات فقط</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              الخزينة
            </label>
            <select
              value={safeFilter}
              onChange={(e) => setSafeFilter(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 outline-none focus:border-[#0284c7]"
            >
              <option value="LINKED_ONLY">الخزائن المرتبطة بالحسابات</option>
              <option value="ALL_SAFES">جميع الخزائن (شامل غير المرتبطة)</option>
              {payload.safes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {!s.isLinkedToAccounts ? ' (غير مرتبطة)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              البند / طريقة الدفع
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">جميع البنود وطرق الدفع</option>
              {payload.categoriesAndMethods.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              بحث سريع
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="رقم فاتورة، مريض، بيان..."
                className="w-full pr-8 pl-2.5 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-[#0284c7]"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              عرض{' '}
              <strong className="text-slate-800 font-mono tabular-nums">
                {viewMode === 'DAILY_SUMMARY'
                  ? `${dailySummaryRows.length} يوم`
                  : `${detailedWithRunning.length} حركة`}
              </strong>{' '}
              مطابقة للفلاتر الحالية
            </span>
            <button
              type="button"
              onClick={() => setRetroactiveOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                retroactiveOnly
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              حركات الأثر الرجعي فقط
              {totals.retroactiveCount > 0 && (
                <span className="font-mono tabular-nums px-1.5 py-0.2 bg-amber-200/80 text-amber-950 rounded">
                  {totals.retroactiveCount}
                </span>
              )}
            </button>
            <Link
              href="/dashboard/invoices/period-lock"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-[#0284c7] transition"
            >
              <Lock className="w-3 h-3" />
              إقفال الفترات والأثر الرجعي
            </Link>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="text-[#0284c7] hover:underline font-semibold cursor-pointer"
          >
            إعادة ضبط الفلاتر
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* VIEW 1: DAILY SUMMARY (إجمالي اليوم)                                 */}
      {/* =================================================================== */}
      {viewMode === 'DAILY_SUMMARY' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ملخص الإيرادات والمصروفات — إجمالي اليوم
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                اضغط على أي يوم لعرض الحركات التفصيلية الخاصة به فوراً
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-3 px-5">اليوم والتاريخ</th>
                  <th className="py-3 px-3 text-center">الحركات</th>
                  <th className="py-3 px-4">إجمالي الإيرادات</th>
                  <th className="py-3 px-4">المرتجعات</th>
                  <th className="py-3 px-4">صافي الإيرادات</th>
                  <th className="py-3 px-4">المصروفات</th>
                  <th className="py-3 px-4">صافي اليوم</th>
                  <th className="py-3 px-5">الرصيد التراكمي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailySummaryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-12 text-center text-sm text-slate-400"
                    >
                      لا توجد إيرادات أو مصروفات مسجلة مطابقة للفلاتر المختارة.
                    </td>
                  </tr>
                ) : (
                  dailySummaryRows.map((row) => (
                    <tr
                      key={row.date}
                      onClick={() => drillDownToDay(row.date)}
                      title="اضغط لعرض تفصيلي هذا اليوم"
                      className="hover:bg-sky-50/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                          <CalendarDays className="w-4 h-4 text-[#0284c7] shrink-0" />
                          <span className="font-mono tabular-nums">
                            {row.date}
                          </span>
                          {row.retroactiveCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black">
                              <History className="w-3 h-3" />
                              أثر رجعي ({row.retroactiveCount})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatArabicDayHeader(row.date)}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center font-mono tabular-nums text-xs text-slate-600">
                        <div className="font-bold text-slate-800">
                          {row.entriesCount}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {row.revenueCount} إيراد · {row.expenseCount} مصروف
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-emerald-700">
                        <span dir="ltr" className="inline-block">
                          {formatEGP(row.grossRevenue)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-amber-700">
                        <span dir="ltr" className="inline-block">
                          {row.refunds > 0
                            ? `${formatEGP(row.refunds)}-`
                            : formatEGP(0)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-800">
                        <span dir="ltr" className="inline-block">
                          {formatEGP(row.netRevenue)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-rose-700">
                        <span dir="ltr" className="inline-block">
                          {row.expenses > 0
                            ? `${formatEGP(row.expenses)}-`
                            : formatEGP(0)}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-4 font-mono tabular-nums font-bold ${
                          row.dayNet >= 0 ? 'text-[#0284c7]' : 'text-rose-700'
                        }`}
                      >
                        <span dir="ltr" className="inline-block">
                          {row.dayNet < 0
                            ? `${formatEGP(Math.abs(row.dayNet))}-`
                            : formatEGP(row.dayNet)}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-5 font-mono tabular-nums font-bold ${
                          row.runningNet >= 0 ? 'text-slate-900' : 'text-rose-700'
                        }`}
                      >
                        <span dir="ltr" className="inline-block">
                          {row.runningNet < 0
                            ? `${formatEGP(Math.abs(row.runningNet))}-`
                            : formatEGP(row.runningNet)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {dailySummaryRows.length > 0 && (
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-xs">
                  <tr>
                    <td className="py-3.5 px-5 text-slate-900">
                      الإجمالي الكلي للفترة
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono tabular-nums text-slate-900">
                      {totals.entriesCount}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-700">
                      <span dir="ltr" className="inline-block">
                        {formatEGP(totals.grossRevenue)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-amber-700">
                      <span dir="ltr" className="inline-block">
                        {totals.totalRefunds > 0
                          ? `${formatEGP(totals.totalRefunds)}-`
                          : formatEGP(0)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900">
                      <span dir="ltr" className="inline-block">
                        {formatEGP(totals.netRevenue)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-rose-700">
                      <span dir="ltr" className="inline-block">
                        {totals.totalExpenses > 0
                          ? `${formatEGP(totals.totalExpenses)}-`
                          : formatEGP(0)}
                      </span>
                    </td>
                    <td
                      colSpan={2}
                      className={`py-3.5 px-4 font-mono tabular-nums ${
                        totals.netBalance >= 0
                          ? 'text-[#0284c7]'
                          : 'text-rose-700'
                      }`}
                    >
                      <span dir="ltr" className="inline-block">
                        {totals.netBalance < 0
                          ? `${formatEGP(Math.abs(totals.netBalance))}-`
                          : formatEGP(totals.netBalance)}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: DAILY DETAILED (تفصيلي اليوم)                                */}
      {/* =================================================================== */}
      {viewMode === 'DAILY_DETAILED' && (
        <div className="space-y-4">
          {detailedGroupedByDay.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-400">
              لا توجد حركات تفصيلية مطابقة للفلاتر المختارة.
            </div>
          ) : (
            detailedGroupedByDay.map((dayGroup) => (
              <div
                key={dayGroup.date}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
              >
                {/* Day Header Strip */}
                <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <CalendarDays className="w-4 h-4 text-[#0284c7]" />
                    <span className="font-mono tabular-nums">
                      {dayGroup.date}
                    </span>
                    <span className="text-slate-400 font-normal">·</span>
                    <span className="text-slate-600 font-semibold text-xs">
                      {formatArabicDayHeader(dayGroup.date)}
                    </span>
                    <span className="text-slate-400 font-normal">·</span>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {dayGroup.items.length} حركة
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
                    <span className="text-emerald-700 font-bold">
                      إيراد:{' '}
                      <span dir="ltr" className="inline-block">
                        {formatEGP(dayGroup.dayRevenue)}
                      </span>
                    </span>
                    {dayGroup.dayRefunds > 0 && (
                      <span className="text-amber-700 font-bold">
                        مرتجع:{' '}
                        <span dir="ltr" className="inline-block">
                          {formatEGP(dayGroup.dayRefunds)}-
                        </span>
                      </span>
                    )}
                    <span className="text-rose-700 font-bold">
                      مصروف:{' '}
                      <span dir="ltr" className="inline-block">
                        {formatEGP(dayGroup.dayExpenses)}
                      </span>
                    </span>
                    <span
                      className={`font-bold ${
                        dayGroup.dayNet >= 0
                          ? 'text-[#0284c7]'
                          : 'text-rose-700'
                      }`}
                    >
                      صافي اليوم:{' '}
                      <span dir="ltr" className="inline-block">
                        {dayGroup.dayNet < 0
                          ? `${formatEGP(Math.abs(dayGroup.dayNet))}-`
                          : formatEGP(dayGroup.dayNet)}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Day Entries Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-semibold text-slate-500">
                      <tr>
                        <th className="py-2.5 px-4 w-16">الوقت</th>
                        <th className="py-2.5 px-3">النوع والمرجع</th>
                        <th className="py-2.5 px-3">البند / طريقة الدفع</th>
                        <th className="py-2.5 px-3">الجهة والبيان</th>
                        <th className="py-2.5 px-3">الخزينة</th>
                        <th className="py-2.5 px-3">الإيراد</th>
                        <th className="py-2.5 px-3">المصروف / المرتجع</th>
                        <th className="py-2.5 px-4">التراكمي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dayGroup.items.map((item) => (
                        <tr
                          key={item.id}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            item.isRetroactive ? 'bg-amber-50/40' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            <div>{item.timeLabel || '--:--'}</div>
                            {item.isRetroactive && item.recordedAt && (
                              <div
                                className="text-[10px] text-amber-700 font-semibold mt-0.5"
                                title={`تاريخ التسجيل الفعلي بالنظام: ${new Date(item.recordedAt).toLocaleString('ar-EG')}`}
                              >
                                سُجّل: {item.recordedAt.slice(0, 10)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-bold ${
                                  item.kind === 'REVENUE'
                                    ? 'text-emerald-700'
                                    : item.kind === 'REFUND'
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {item.sourceLabel}
                              </span>
                              {item.isRetroactive && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black"
                                  title={
                                    item.recordedAt
                                      ? `سُجّل بالنظام بتاريخ ${new Date(item.recordedAt).toLocaleString('ar-EG')}`
                                      : 'إدخال بأثر رجعي'
                                  }
                                >
                                  <History className="w-2.5 h-2.5" />
                                  أثر رجعي
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                              {item.referenceNo}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700 font-semibold whitespace-nowrap">
                            {item.categoryOrMethod}
                          </td>
                          <td className="py-3 px-3 max-w-xs">
                            <div className="font-bold text-slate-800 truncate">
                              {item.partyName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.description}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                            {item.safeName}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                            {item.revenueAmount > 0 ? (
                              <span dir="ltr" className="inline-block">
                                {formatEGP(item.revenueAmount)}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-bold whitespace-nowrap">
                            {item.expenseAmount > 0 ? (
                              <span
                                dir="ltr"
                                className="inline-block text-rose-700"
                              >
                                {formatEGP(item.expenseAmount)}-
                              </span>
                            ) : item.refundAmount > 0 ? (
                              <span
                                dir="ltr"
                                className="inline-block text-amber-700"
                              >
                                {formatEGP(item.refundAmount)}-
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 font-mono tabular-nums font-bold whitespace-nowrap ${
                              item.runningNet >= 0
                                ? 'text-slate-800'
                                : 'text-rose-700'
                            }`}
                          >
                            <span dir="ltr" className="inline-block">
                              {item.runningNet < 0
                                ? `${formatEGP(Math.abs(item.runningNet))}-`
                                : formatEGP(item.runningNet)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
