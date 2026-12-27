'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Download,
  ExternalLink,
  FileBarChart2,
  Filter,
  Layers,
  Lock,
  Printer,
  RefreshCw,
  Scale,
  Search,
  TrendingDown,
  TrendingUp,
  Vault,
  Wallet,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';
import { formatCompactTreasuryNote } from '@/lib/inventory-types';
import { PastelDonutChart, PastelKpiCard } from '@/components/PastelReportKit';

type ReportMode = 'all' | 'safe' | 'account';
type TxFilter = 'ALL' | 'IN' | 'OUT' | 'DEPOSITS' | 'EXPENSE' | 'TRANSFER' | 'REFUND';

interface SafeOption {
  id: string;
  name: string;
  type: string;
  typeLabel: string;
  currentBalance: number;
  isLinkedToAccounts: boolean;
  isActive: boolean;
  notes: string | null;
}

interface AccountOption {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  safeIds: string[];
  totalBalance: number;
}

interface IncludedSafeRow {
  id: string;
  name: string;
  type: string;
  typeLabel: string;
  isActive: boolean;
  isLinkedToAccounts: boolean;
  openingBalance: number;
  totalInflow: number;
  totalOutflow: number;
  netMovement: number;
  closingBalance: number;
  currentBalance: number;
  transactionsCount: number;
}

interface MovementByType {
  type: string;
  label: string;
  isInflow: boolean;
  count: number;
  total: number;
}

interface ExpenseCategoryBreakdown {
  categoryName: string;
  count: number;
  total: number;
}

interface LedgerRow {
  id: string;
  safeId: string;
  safeName: string;
  safeType: string;
  safeTypeLabel: string;
  type: string;
  typeLabel: string;
  isInflow: boolean;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  combinedRunningBalance: number;
  referenceId: string | null;
  notes: string | null;
  userName: string;
  isRegistered: boolean;
  createdAt: string;
}

interface ClosingRow {
  id: string;
  safeId: string;
  safeName: string;
  closingDate: string;
  expectedBalance: number;
  actualBalance: number;
  difference: number;
  isClosed: boolean;
  closedByName: string;
}

interface TreasuryReportPayload {
  centerName: string;
  mode: ReportMode;
  selectedId: string | null;
  targetLabel: string;
  targetSubtitle: string;
  from: string;
  to: string;
  safesList: SafeOption[];
  accountsList: AccountOption[];
  summary: {
    openingBalance: number;
    totalInflow: number;
    inflowCount: number;
    totalOutflow: number;
    outflowCount: number;
    netMovement: number;
    closingBalance: number;
    currentLiveBalance: number;
    transactionsCount: number;
    closingsCount: number;
    totalClosingsDiff: number;
  };
  includedSafes: IncludedSafeRow[];
  byType: MovementByType[];
  expensesByCategory: ExpenseCategoryBreakdown[];
  transactions: LedgerRow[];
  closings: ClosingRow[];
}

function formatDateTimeAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateOnlyAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function TreasuryReportContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialModeParam = (searchParams.get('mode') || 'all').toLowerCase();
  const initialMode: ReportMode =
    initialModeParam === 'safe' || initialModeParam === 'account'
      ? initialModeParam
      : 'all';
  const initialIdParam = searchParams.get('id') || '';

  const [mode, setMode] = useState<ReportMode>(initialMode);
  const [selectedId, setSelectedId] = useState<string>(initialIdParam);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [txFilter, setTxFilter] = useState<TxFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'SAFES' | 'CLOSINGS'>('LEDGER');

  const [data, setData] = useState<TreasuryReportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [authReady, setAuthReady] = useState<boolean>(false);

  // Sync state if URL query params change via navigation from Safes screen
  useEffect(() => {
    const qMode = (searchParams.get('mode') || 'all').toLowerCase();
    const nextMode: ReportMode =
      qMode === 'safe' || qMode === 'account' ? qMode : 'all';
    const nextId = searchParams.get('id') || '';
    setMode(nextMode);
    setSelectedId(nextId);
  }, [searchParams]);

  const loadReport = useCallback(
    async (opts?: {
      mode?: ReportMode;
      id?: string;
      from?: string;
      to?: string;
      txType?: TxFilter;
    }) => {
      setLoading(true);
      setError('');
      try {
        const headers = await getAuthHeaders();
        const m = opts?.mode ?? mode;
        const id = opts?.id !== undefined ? opts.id : selectedId;
        const f = opts?.from !== undefined ? opts.from : fromDate;
        const t = opts?.to !== undefined ? opts.to : toDate;
        const tx = opts?.txType ?? txFilter;

        const params = new URLSearchParams();
        params.set('mode', m);
        if (m !== 'all' && id) params.set('id', id);
        if (f) params.set('from', f);
        if (t) params.set('to', t);
        if (tx && tx !== 'ALL') params.set('txType', tx);

        const res = await fetch(`/api/reports/treasury?${params.toString()}`, {
          headers,
          cache: 'no-store',
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'تعذر تحميل تقرير الخزينة / الحساب');
        }
        setData(json);
        if (json.mode !== m) setMode(json.mode);
        if (json.selectedId && json.selectedId !== id) {
          setSelectedId(json.selectedId);
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'تعذر تحميل تقرير الخزينة / الحساب'
        );
      } finally {
        setLoading(false);
      }
    },
    [mode, selectedId, fromDate, toDate, txFilter]
  );

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((u) => {
      if (u) {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    loadReport();
  }, [authReady, loadReport]);

  const updateUrlTarget = (nextMode: ReportMode, nextId: string) => {
    const params = new URLSearchParams();
    if (nextMode !== 'all') {
      params.set('mode', nextMode);
      if (nextId) params.set('id', nextId);
    }
    const qs = params.toString();
    router.replace(qs ? `/dashboard/reports/treasury?${qs}` : '/dashboard/reports/treasury', {
      scroll: false,
    });
  };

  const handleModeChange = (nextMode: ReportMode) => {
    let nextId = '';
    if (nextMode === 'safe') {
      nextId = data?.safesList?.[0]?.id || '';
    } else if (nextMode === 'account') {
      nextId = data?.accountsList?.[0]?.id || '';
    }
    setMode(nextMode);
    setSelectedId(nextId);
    updateUrlTarget(nextMode, nextId);
  };

  const handleTargetIdChange = (nextId: string) => {
    setSelectedId(nextId);
    updateUrlTarget(mode, nextId);
  };

  const applyDatePreset = (preset: 'TODAY' | 'WEEK' | 'MONTH' | 'ALL') => {
    if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
      return;
    }
    const now = new Date();
    const today = getLocalIsoDate(now);
    if (preset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
      return;
    }
    if (preset === 'WEEK') {
      const weekAgo = new Date(now);
      weekAgo.setDate(now.getDate() - 6);
      setFromDate(getLocalIsoDate(weekAgo));
      setToDate(today);
      return;
    }
    const monthStart = `${today.slice(0, 7)}-01`;
    setFromDate(monthStart);
    setToDate(today);
  };

  const visibleTransactions = useMemo(() => {
    const rows = data?.transactions || [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((tx) => {
      return (
        tx.safeName.toLowerCase().includes(q) ||
        tx.typeLabel.toLowerCase().includes(q) ||
        (tx.notes || '').toLowerCase().includes(q) ||
        (tx.referenceId || '').toLowerCase().includes(q) ||
        tx.userName.toLowerCase().includes(q)
      );
    });
  }, [data?.transactions, searchTerm]);

  const visibleTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of visibleTransactions) {
      if (tx.isInflow) inflow += tx.amount;
      else outflow += tx.amount;
    }
    return {
      inflow: Number(inflow.toFixed(2)),
      outflow: Number(outflow.toFixed(2)),
      net: Number((inflow - outflow).toFixed(2)),
    };
  }, [visibleTransactions]);

  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'التاريخ والوقت',
      'الخزينة',
      'نوع الحركة',
      'الاتجاه',
      'المبلغ (EGP)',
      'الرصيد قبل',
      'الرصيد بعد',
      'البيان / الملاحظات',
      'المرجع',
      'المستخدم',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...visibleTransactions.map((tx) =>
        [
          formatDateTimeAr(tx.createdAt),
          tx.safeName,
          tx.typeLabel,
          tx.isInflow ? 'وارد (+)' : 'صادر (-)',
          tx.amount.toFixed(2),
          tx.balanceBefore.toFixed(2),
          tx.combinedRunningBalance.toFixed(2),
          tx.notes || '',
          tx.referenceId || '',
          tx.userName,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `treasury-report-${getLocalIsoDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const flowDonutItems = useMemo(() => {
    if (!data) return [];
    const items = [];
    if (data.summary.totalInflow > 0) {
      items.push({
        name: 'إجمالي الوارد (إيداعات وتحصيلات وتحويلات واردة)',
        value: data.summary.totalInflow,
        count: data.summary.inflowCount,
      });
    }
    if (data.summary.totalOutflow > 0) {
      items.push({
        name: 'إجمالي الصادر (مصروفات ومرتجعات وتحويلات صادرة)',
        value: data.summary.totalOutflow,
        count: data.summary.outflowCount,
      });
    }
    return items;
  }, [data]);

  const periodLabel = useMemo(() => {
    if (fromDate && toDate) return `من ${fromDate} إلى ${toDate}`;
    if (fromDate) return `من ${fromDate} حتى الآن`;
    if (toDate) return `حتى ${toDate}`;
    return 'كامل الفترة الزمنية';
  }, [fromDate, toDate]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Print Header */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black text-slate-900">
              {data?.centerName || 'المركز الطبي'} — تقرير خزينة / حساب
            </h1>
            <p className="text-sm font-bold text-slate-700 mt-1">
              النطاق: {data?.targetLabel || '—'} ({periodLabel})
            </p>
            {data?.targetSubtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{data.targetSubtitle}</p>
            )}
          </div>
          <div className="text-left text-xs text-slate-600">
            <div>تاريخ الطباعة: {formatDateTimeAr(new Date().toISOString())}</div>
            <div>عدد الحركات: {visibleTransactions.length}</div>
          </div>
        </div>
      </div>

      {/* Screen Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <FileBarChart2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-0.5">
              <Link
                href="/dashboard/reports"
                className="hover:text-[#0284c7] transition-colors"
              >
                التقارير
              </Link>
              <span>/</span>
              <Link
                href="/dashboard/treasury"
                className="hover:text-[#0284c7] transition-colors"
              >
                الخزائن والحسابات
              </Link>
            </div>
            <h1 className="text-xl font-black text-slate-900">
              تقرير خزينة / حساب
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              كشف حركة تفصيلي وملخص الوارد والصادر والرصيد الافتتاحي والختامي لأي خزينة أو حساب سيولة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/treasury"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            شاشة الخزائن
          </Link>

          <button
            type="button"
            onClick={() => loadReport()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || visibleTransactions.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-800 text-xs font-bold cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            تصدير Excel
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer transition"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة التقرير
          </button>
        </div>
      </div>

      {/* Target & Date Filter Controls */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4 print:hidden">
        {/* Row 1: Mode Switcher + Target Picker */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#0284c7]" />
              نوع التقرير
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100/80 p-1 rounded-xl border border-slate-200/70">
              <button
                type="button"
                onClick={() => handleModeChange('safe')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'safe'
                    ? 'bg-white text-[#0284c7] shadow-2xs border border-slate-200/70'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Vault className="w-3.5 h-3.5" />
                خزينة محددة
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('account')}
                disabled={!data || data.accountsList.length === 0}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mode === 'account'
                    ? 'bg-white text-[#0284c7] shadow-2xs border border-slate-200/70'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                حساب سيولة
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('all')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'all'
                    ? 'bg-white text-[#0284c7] shadow-2xs border border-slate-200/70'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                جميع الخزائن
              </button>
            </div>
          </div>

          {/* Specific Safe or Account Dropdown */}
          <div className="lg:col-span-4 space-y-1.5">
            <label className="text-xs font-bold text-slate-600 block">
              {mode === 'safe'
                ? 'اختر الخزينة'
                : mode === 'account'
                  ? 'اختر الحساب'
                  : 'النطاق المختار'}
            </label>
            {mode === 'safe' ? (
              <select
                value={selectedId}
                onChange={(e) => handleTargetIdChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0284c7]"
              >
                {(data?.safesList || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.typeLabel}) — {formatEGP(s.currentBalance)}
                  </option>
                ))}
              </select>
            ) : mode === 'account' ? (
              <select
                value={selectedId}
                onChange={(e) => handleTargetIdChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0284c7]"
              >
                {(data?.accountsList || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.safeIds.length} خزائن) — {formatEGP(a.totalBalance)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                كافة الخزائن المسجلة بالمركز ({data?.safesList?.length ?? 0} خزينة)
              </div>
            )}
          </div>

          {/* Movement Type Filter */}
          <div className="lg:col-span-3 space-y-1.5">
            <label className="text-xs font-bold text-slate-600 block">
              تصفية نوع الحركة
            </label>
            <select
              value={txFilter}
              onChange={(e) => setTxFilter(e.target.value as TxFilter)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">جميع الحركات</option>
              <option value="IN">الوارد فقط (+)</option>
              <option value="OUT">الصادر فقط (-)</option>
              <option value="DEPOSITS">التحصيلات والإيداعات</option>
              <option value="EXPENSE">المصروفات فقط</option>
              <option value="TRANSFER">التحويلات بين الخزائن</option>
              <option value="REFUND">المرتجعات فقط</option>
            </select>
          </div>
        </div>

        {/* Row 2: Date Range + Quick Presets */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                من تاريخ
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#0284c7]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                إلى تاريخ
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#0284c7]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyDatePreset('TODAY')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[#dff0fc] hover:text-[#0284c7] hover:border-[#bae6fd] text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('WEEK')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[#dff0fc] hover:text-[#0284c7] hover:border-[#bae6fd] text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                آخر 7 أيام
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('MONTH')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[#dff0fc] hover:text-[#0284c7] hover:border-[#bae6fd] text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                هذا الشهر
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('ALL')}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[#dff0fc] hover:text-[#0284c7] hover:border-[#bae6fd] text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                الكل
              </button>
            </div>
          </div>

          {mode === 'safe' && selectedId && (
            <Link
              href={`/dashboard/treasury/${selectedId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0369a1] text-xs font-bold transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              فتح صفحة تفاصيل الخزينة
            </Link>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3">
          <RefreshCw className="w-7 h-7 animate-spin text-[#0284c7] mx-auto" />
          <p className="text-sm font-bold text-slate-600">
            جاري تجهيز تقرير الخزينة / الحساب...
          </p>
        </div>
      )}

      {/* Report Content */}
      {data && (
        <>
          {/* Selected Target Banner */}
          <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#0284c7] flex items-center justify-center shrink-0">
                {data.mode === 'account' ? (
                  <Layers className="w-5 h-5" />
                ) : (
                  <Vault className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-black text-slate-900 truncate">
                    {data.targetLabel}
                  </h2>
                  <span className="px-2 py-0.5 rounded-md bg-[#dff0fc] text-[#0369a1] text-[11px] font-bold">
                    {data.mode === 'safe'
                      ? 'تقرير خزينة'
                      : data.mode === 'account'
                        ? 'تقرير حساب سيولة'
                        : 'تقرير إجمالي الخزائن'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {data.targetSubtitle} · الفترة: {periodLabel}
                </p>
              </div>
            </div>

            <div className="text-left">
              <span className="text-[11px] font-semibold text-slate-500 block">
                الرصيد الفعلي الحالي
              </span>
              <span
                className="text-lg font-black font-mono tabular-nums text-slate-900"
                dir="ltr"
              >
                {formatEGP(data.summary.currentLiveBalance)}
              </span>
            </div>
          </div>

          {/* 5 Financial KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <PastelKpiCard
              label="الرصيد الافتتاحي للفترة"
              value={formatEGP(data.summary.openingBalance)}
              tone="slate"
              icon={Wallet}
              compact
              subtitle={fromDate ? `قبل تاريخ ${fromDate}` : 'بداية السجل'}
            />
            <PastelKpiCard
              label="إجمالي الوارد (+)"
              value={formatEGP(data.summary.totalInflow)}
              tone="mint"
              icon={TrendingUp}
              compact
              subtitle={`${data.summary.inflowCount} حركة وارد`}
            />
            <PastelKpiCard
              label="إجمالي الصادر (-)"
              value={formatEGP(data.summary.totalOutflow)}
              tone="rose"
              icon={TrendingDown}
              compact
              subtitle={`${data.summary.outflowCount} حركة صادر`}
            />
            <PastelKpiCard
              label="صافي حركة الفترة"
              value={`${data.summary.netMovement >= 0 ? '+' : ''}${formatEGP(
                data.summary.netMovement
              )}`}
              tone={data.summary.netMovement >= 0 ? 'sky' : 'amber'}
              icon={Scale}
              compact
              subtitle={`${data.summary.transactionsCount} إجمالي الحركات`}
            />
            <PastelKpiCard
              label="الرصيد الختامي للفترة"
              value={formatEGP(data.summary.closingBalance)}
              tone="sky"
              icon={Vault}
              compact
              subtitle={
                data.summary.closingsCount > 0
                  ? `${data.summary.closingsCount} عمليات جرد وإقفال`
                  : 'مطابق لحركة الدفتر'
              }
            />
          </div>

          {/* Analytics Row: Movement Breakdown + Donut Chart / Expense Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Movement Types Breakdown */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900">
                  ملخص الحركات حسب النوع
                </h3>
                <span className="text-xs font-semibold text-slate-400">
                  {data.byType.length} أنواع حركة
                </span>
              </div>

              {data.byType.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  لا توجد حركات مالية خلال الفترة المحددة
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-500">
                        <th className="py-2.5 text-right font-bold">نوع الحركة</th>
                        <th className="py-2.5 text-center font-bold">الاتجاه</th>
                        <th className="py-2.5 text-center font-bold">العدد</th>
                        <th className="py-2.5 text-left font-bold">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.byType.map((row) => (
                        <tr key={row.type} className="hover:bg-slate-50/70">
                          <td className="py-2.5 font-bold text-slate-800">
                            {row.label}
                          </td>
                          <td className="py-2.5 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                row.isInflow
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {row.isInflow ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              {row.isInflow ? 'وارد' : 'صادر'}
                            </span>
                          </td>
                          <td className="py-2.5 text-center font-mono tabular-nums text-slate-600 font-semibold">
                            {row.count}
                          </td>
                          <td
                            className={`py-2.5 text-left font-mono tabular-nums font-black ${
                              row.isInflow ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                            dir="ltr"
                          >
                            {row.isInflow ? '+' : '-'}
                            {formatEGP(row.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Expense Categories Mini-Table if expenses exist */}
              {data.expensesByCategory.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <h4 className="text-xs font-black text-slate-700">
                    تحليل المصروفات المنصرفة حسب البند
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.expensesByCategory.map((cat) => (
                      <div
                        key={cat.categoryName}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800 truncate block">
                            {cat.categoryName}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {cat.count} سند صرف
                          </span>
                        </div>
                        <span
                          className="font-mono font-black text-rose-700 tabular-nums shrink-0"
                          dir="ltr"
                        >
                          {formatEGP(cat.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Donut Chart */}
            <div className="lg:col-span-5">
              <PastelDonutChart
                title="نسبة الوارد مقابل الصادر"
                items={flowDonutItems}
                totalLabel="إجمالي التداول"
                totalTone="sky"
                formatValue={formatEGP}
                emptyText="لا توجد حركات مالية في الفترة المختارة"
              />
            </div>
          </div>

          {/* Included Safes Comparison (shown when Account or All Safes, or inside tab) */}
          {data.includedSafes.length > 1 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    ملخص الخزائن المشمولة بالتقرير ({data.includedSafes.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    اضغط على أي خزينة لعرض تقريرها التفصيلي المستقل
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
                      <th className="px-4 py-3 text-right font-bold">الخزينة</th>
                      <th className="px-3 py-3 text-center font-bold">النوع</th>
                      <th className="px-3 py-3 text-left font-bold">الافتتاحي</th>
                      <th className="px-3 py-3 text-left font-bold">الوارد (+)</th>
                      <th className="px-3 py-3 text-left font-bold">الصادر (-)</th>
                      <th className="px-3 py-3 text-left font-bold">الصافي</th>
                      <th className="px-3 py-3 text-left font-bold">الختامي</th>
                      <th className="px-3 py-3 text-center font-bold">الحركات</th>
                      <th className="px-3 py-3 text-center font-bold print:hidden">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.includedSafes.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span>{s.name}</span>
                            {!s.isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px]">
                                موقوفة
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold">
                            {s.typeLabel}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums text-slate-600" dir="ltr">
                          {formatEGP(s.openingBalance)}
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums font-bold text-emerald-700" dir="ltr">
                          +{formatEGP(s.totalInflow)}
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums font-bold text-rose-700" dir="ltr">
                          -{formatEGP(s.totalOutflow)}
                        </td>
                        <td
                          className={`px-3 py-3 text-left font-mono tabular-nums font-bold ${
                            s.netMovement >= 0 ? 'text-[#0284c7]' : 'text-amber-700'
                          }`}
                          dir="ltr"
                        >
                          {s.netMovement >= 0 ? '+' : ''}
                          {formatEGP(s.netMovement)}
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums font-black text-slate-900" dir="ltr">
                          {formatEGP(s.closingBalance)}
                        </td>
                        <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-600">
                          {s.transactionsCount}
                        </td>
                        <td className="px-3 py-3 text-center print:hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setMode('safe');
                              setSelectedId(s.id);
                              updateUrlTarget('safe', s.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0369a1] text-[11px] font-bold cursor-pointer transition"
                          >
                            تقرير الخزينة
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Detailed Ledger & Closings Tabs */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setActiveTab('LEDGER')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    activeTab === 'LEDGER'
                      ? 'bg-[#0284c7] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  كشف الحركات التفصيلي ({visibleTransactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('CLOSINGS')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    activeTab === 'CLOSINGS'
                      ? 'bg-[#0284c7] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  سجل الجرد والإقفال ({data.closings.length})
                </button>
              </div>

              <h3 className="hidden print:block text-sm font-black text-slate-900">
                كشف الحركات التفصيلي ({visibleTransactions.length})
              </h3>

              {activeTab === 'LEDGER' && (
                <div className="relative w-full sm:w-72 print:hidden">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="بحث في البيان، المرجع، المستخدم، الخزينة..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              )}
            </div>

            {activeTab === 'LEDGER' ? (
              visibleTransactions.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-600">
                    لا توجد حركات مطابقة للفلاتر المحددة
                  </p>
                  <p className="text-xs text-slate-400">
                    جرّب توسيع الفترة الزمنية أو اختيار نوع حركة آخر
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
                        <th className="px-3 py-3 text-center font-bold w-10">#</th>
                        <th className="px-3 py-3 text-right font-bold whitespace-nowrap">
                          التاريخ والوقت
                        </th>
                        {data.mode !== 'safe' && (
                          <th className="px-3 py-3 text-right font-bold whitespace-nowrap">
                            الخزينة
                          </th>
                        )}
                        <th className="px-3 py-3 text-right font-bold whitespace-nowrap">
                          نوع الحركة
                        </th>
                        <th className="px-3 py-3 text-right font-bold">البيان / الملاحظات</th>
                        <th className="px-3 py-3 text-right font-bold whitespace-nowrap">
                          المستخدم
                        </th>
                        <th className="px-3 py-3 text-left font-bold whitespace-nowrap">
                          وارد (+)
                        </th>
                        <th className="px-3 py-3 text-left font-bold whitespace-nowrap">
                          صادر (-)
                        </th>
                        <th className="px-3 py-3 text-left font-bold whitespace-nowrap">
                          الرصيد بعد الحركة
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleTransactions.map((tx, idx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 text-center font-mono text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                            {formatDateTimeAr(tx.createdAt)}
                          </td>
                          {data.mode !== 'safe' && (
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <Link
                                href={`/dashboard/treasury/${tx.safeId}`}
                                className="font-bold text-slate-800 hover:text-[#0284c7] transition-colors"
                              >
                                {tx.safeName}
                              </Link>
                            </td>
                          )}
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                tx.isInflow
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {tx.isInflow ? (
                                <ArrowDownLeft className="w-3 h-3" />
                              ) : (
                                <ArrowUpRight className="w-3 h-3" />
                              )}
                              {tx.typeLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700 !whitespace-normal max-w-sm">
                            <div
                              title={tx.notes || undefined}
                              className="font-medium !whitespace-normal leading-snug"
                            >
                              {formatCompactTreasuryNote(tx.notes)}
                            </div>
                            {tx.referenceId && (
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                مرجع: {tx.referenceId}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap font-medium">
                            {tx.userName}
                          </td>
                          <td
                            className="px-3 py-2.5 text-left font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap"
                            dir="ltr"
                          >
                            {tx.isInflow ? formatEGP(tx.amount) : '—'}
                          </td>
                          <td
                            className="px-3 py-2.5 text-left font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap"
                            dir="ltr"
                          >
                            {!tx.isInflow ? formatEGP(tx.amount) : '—'}
                          </td>
                          <td
                            className="px-3 py-2.5 text-left font-mono tabular-nums font-black text-slate-900 whitespace-nowrap"
                            dir="ltr"
                          >
                            {formatEGP(tx.combinedRunningBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t-2 border-slate-200 font-black">
                        <td
                          colSpan={data.mode !== 'safe' ? 6 : 5}
                          className="px-4 py-3 text-right text-slate-800"
                        >
                          إجمالي الحركات المعروضة ({visibleTransactions.length} حركة)
                        </td>
                        <td
                          className="px-3 py-3 text-left font-mono tabular-nums text-emerald-700"
                          dir="ltr"
                        >
                          {formatEGP(visibleTotals.inflow)}
                        </td>
                        <td
                          className="px-3 py-3 text-left font-mono tabular-nums text-rose-700"
                          dir="ltr"
                        >
                          {formatEGP(visibleTotals.outflow)}
                        </td>
                        <td
                          className={`px-3 py-3 text-left font-mono tabular-nums ${
                            visibleTotals.net >= 0 ? 'text-[#0284c7]' : 'text-amber-700'
                          }`}
                          dir="ltr"
                        >
                          {visibleTotals.net >= 0 ? '+' : ''}
                          {formatEGP(visibleTotals.net)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )
            ) : data.closings.length === 0 ? (
              <div className="p-12 text-center text-xs font-bold text-slate-500">
                لا توجد عمليات جرد وإقفال مسجلة لهذا النطاق خلال الفترة المحددة
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
                      <th className="px-4 py-3 text-right font-bold">تاريخ الإقفال</th>
                      <th className="px-3 py-3 text-right font-bold">الخزينة</th>
                      <th className="px-3 py-3 text-left font-bold">الرصيد الدفتري</th>
                      <th className="px-3 py-3 text-left font-bold">الرصيد الفعلي</th>
                      <th className="px-3 py-3 text-left font-bold">الفارق (عجز / زيادة)</th>
                      <th className="px-3 py-3 text-right font-bold">بواسطة</th>
                      <th className="px-3 py-3 text-center font-bold">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.closings.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-700 tabular-nums">
                          {formatDateOnlyAr(c.closingDate)}
                        </td>
                        <td className="px-3 py-3 font-bold text-slate-900">
                          {c.safeName}
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums text-slate-700" dir="ltr">
                          {formatEGP(c.expectedBalance)}
                        </td>
                        <td className="px-3 py-3 text-left font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                          {formatEGP(c.actualBalance)}
                        </td>
                        <td
                          className={`px-3 py-3 text-left font-mono tabular-nums font-black ${
                            c.difference === 0
                              ? 'text-emerald-700'
                              : c.difference > 0
                                ? 'text-[#0284c7]'
                                : 'text-rose-700'
                          }`}
                          dir="ltr"
                        >
                          {c.difference > 0 ? '+' : ''}
                          {formatEGP(c.difference)}
                        </td>
                        <td className="px-3 py-3 text-slate-600">{c.closedByName}</td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              c.isClosed
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {c.isClosed ? 'مغلق' : 'أعيد فتحه'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function TreasuryReportPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-bold text-slate-500">
          جاري تحميل التقرير...
        </div>
      }
    >
      <TreasuryReportContent />
    </Suspense>
  );
}
