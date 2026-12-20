'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { filterAndRankByName } from '@/lib/name-search';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Crown,
  Gift,
  History,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';
import {
  calculateRedeemValueEgp,
  computeLoyaltyTier,
  DEFAULT_LOYALTY_SETTINGS,
  type LoyaltySettings,
} from '@/lib/loyalty-settings';

export interface LoyaltyPatientSummary {
  id: string;
  fullName: string;
  fileNumber: string;
  phone: string;
  paidSum: number;
  autoPoints: number;
  manualAdded: number;
  redeemedPoints: number;
  netPoints: number;
  tier: 'PLATINUM' | 'GOLD' | 'SILVER';
}

export interface LoyaltyTransactionItem {
  id: string;
  patientId: string;
  patientName: string;
  patientFileNumber: string;
  type: string;
  points: number;
  amountValue: number;
  reason: string;
  referenceNo: string;
  createdAt: string;
}

const TIER_META: Record<string, { label: string; badgeClass: string }> = {
  PLATINUM: {
    label: 'بلاتيني (VIP)',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  GOLD: {
    label: 'ذهبي',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  SILVER: {
    label: 'فضي / أساسي',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const TX_META: Record<
  string,
  { label: string; isPositive: boolean; badgeClass: string }
> = {
  EARN: {
    label: 'إضافة نقاط',
    isPositive: true,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  BONUS: {
    label: 'مكافأة ولاء',
    isPositive: true,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  REDEEM: {
    label: 'استبدال نقاط',
    isPositive: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DEDUCT: {
    label: 'خصم / تسوية',
    isPositive: false,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function LoyaltyClient({
  initialPatients = [],
  initialTransactions = [],
  loyaltySettings = DEFAULT_LOYALTY_SETTINGS,
}: {
  initialPatients: LoyaltyPatientSummary[];
  initialTransactions: LoyaltyTransactionItem[];
  loyaltySettings?: LoyaltySettings;
}) {
  const router = useRouter();
  const [transactions, setTransactions] =
    useState<LoyaltyTransactionItem[]>(initialTransactions);

  // Filters & view
  const [activeTab, setActiveTab] = useState<'BALANCES' | 'HISTORY'>('BALANCES');
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [patientId, setPatientId] = useState(initialPatients[0]?.id || '');
  const [type, setType] = useState('BONUS');
  const [points, setPoints] = useState('50');
  const [amountValue, setAmountValue] = useState('0');
  const [reason, setReason] = useState('');
  const [referenceNo, setReferenceNo] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setTransactions(initialTransactions);
  }, [initialTransactions]);

  const showFeedback = (kind: 'success' | 'error', text: string) => {
    setFeedback({ type: kind, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Recompute live patient balances whenever transactions change
  const patientsWithLivePoints = useMemo(() => {
    return initialPatients
      .map((p) => {
        const pTxs = transactions.filter((t) => t.patientId === p.id);
        let manualAdded = 0;
        let redeemedPoints = 0;
        for (const t of pTxs) {
          if (t.type === 'EARN' || t.type === 'BONUS') {
            manualAdded += Number(t.points || 0);
          } else {
            redeemedPoints += Number(t.points || 0);
          }
        }
        const netPoints = Math.max(0, p.autoPoints + manualAdded - redeemedPoints);
        return {
          ...p,
          manualAdded,
          redeemedPoints,
          netPoints,
          tier: computeLoyaltyTier(netPoints, loyaltySettings),
        };
      })
      .sort((a, b) => b.netPoints - a.netPoints || b.paidSum - a.paidSum);
  }, [initialPatients, transactions, loyaltySettings]);

  const filteredPatients = useMemo(() => {
    const base = patientsWithLivePoints.filter(
      (p) => tierFilter === 'ALL' || p.tier === tierFilter
    );
    return filterAndRankByName(
      base,
      searchQuery,
      (p) => [p.fullName],
      (p) => [p.fileNumber, p.phone]
    );
  }, [patientsWithLivePoints, searchQuery, tierFilter]);

  const filteredTransactions = useMemo(() => {
    const base = transactions.filter(
      (t) => txTypeFilter === 'ALL' || t.type === txTypeFilter
    );
    return filterAndRankByName(
      base,
      searchQuery,
      (t) => [t.patientName],
      (t) => [t.patientFileNumber, t.reason, t.referenceNo]
    );
  }, [transactions, searchQuery, txTypeFilter]);

  const stats = useMemo(() => {
    const totalAvailable = patientsWithLivePoints.reduce(
      (acc, p) => acc + p.netPoints,
      0
    );
    const totalRedeemed = patientsWithLivePoints.reduce(
      (acc, p) => acc + p.redeemedPoints,
      0
    );
    const vipCount = patientsWithLivePoints.filter(
      (p) => p.tier === 'PLATINUM'
    ).length;
    return {
      totalAvailable,
      totalRedeemed,
      vipCount,
      txCount: transactions.length,
    };
  }, [patientsWithLivePoints, transactions]);

  const selectedPatientBalance = useMemo(() => {
    return (
      patientsWithLivePoints.find((p) => p.id === patientId)?.netPoints ?? 0
    );
  }, [patientsWithLivePoints, patientId]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    tierFilter !== 'ALL' ||
    txTypeFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setTierFilter('ALL');
    setTxTypeFilter('ALL');
  };

  const openModal = (presetPatientId?: string, presetType = 'BONUS') => {
    const defaultPts =
      presetType === 'REDEEM'
        ? Math.max(1, loyaltySettings.minRedeemPoints)
        : Math.max(10, loyaltySettings.referralBonusPoints || 50);
    setPatientId(presetPatientId || patientsWithLivePoints[0]?.id || '');
    setType(presetType);
    setPoints(String(defaultPts));
    setAmountValue(
      presetType === 'REDEEM'
        ? String(calculateRedeemValueEgp(defaultPts, loyaltySettings))
        : '0'
    );
    setReason('');
    setReferenceNo('');
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!patientId) {
      setModalError('يرجى اختيار المريض');
      return;
    }
    const pts = Math.round(Number(points));
    if (!Number.isFinite(pts) || pts <= 0) {
      setModalError('يرجى إدخال عدد نقاط صحيح أكبر من صفر');
      return;
    }
    if (!reason.trim()) {
      setModalError('يرجى إدخال سبب الإضافة أو الاستبدال');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/loyalty', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId,
          type,
          points: pts,
          amountValue: Number(amountValue || 0),
          reason: reason.trim(),
          referenceNo: referenceNo.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر تسجيل حركة النقاط');
        return;
      }

      setTransactions((prev) => [data.transaction, ...prev]);
      setShowModal(false);
      showFeedback(
        'success',
        type === 'REDEEM'
          ? 'تم استبدال نقاط الولاء وتحديث رصيد المريض بنجاح'
          : 'تم تسجيل حركة نقاط الولاء بنجاح'
      );
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTx = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/patients/loyalty?id=${encodeURIComponent(id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف الحركة');
        return;
      }
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم إلغاء وحذف حركة النقاط');
      router.refresh();
    } catch {
      showFeedback('error', 'حدث خطأ أثناء الحذف');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Award className="w-6 h-6 text-sky-600" />
            برنامج نقاط الولاء
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            احتساب تلقائي للنقاط على المدفوعات (1 نقطة لكل {loyaltySettings.egpPerPoint} ج.م · قيمة النقطة {loyaltySettings.pointValueEgp} ج.م) مع إدارة المكافآت والاستبدال
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/dashboard/crm/loyalty-settings"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            إعدادات القواعد
          </Link>
          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            إضافة / استبدال نقاط
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي النقاط المتاحة
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.totalAvailable.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">نقطة قابلة للاستبدال</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              النقاط المستبدلة
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Gift className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {stats.totalRedeemed.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">نقاط تم صرفها كمكافآت</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              أعضاء VIP (بلاتيني)
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Crown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {stats.vipCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {loyaltySettings.platinumThreshold} نقطة فأكثر
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              حركات النقاط المسجلة
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <History className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.txCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">إضافات واستبدالات موثقة</div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveTab('BALANCES')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'BALANCES'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              أرصدة المرضى ({filteredPatients.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HISTORY')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'HISTORY'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              سجل الحركات والاستبدال ({filteredTransactions.length})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم المريض، رقم الملف، الهاتف، السبب..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          {activeTab === 'BALANCES' ? (
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            >
              <option value="ALL">كل فئات العضوية</option>
              <option value="PLATINUM">بلاتيني (VIP)</option>
              <option value="GOLD">ذهبي</option>
              <option value="SILVER">فضي / أساسي</option>
            </select>
          ) : (
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            >
              <option value="ALL">كل أنواع الحركات</option>
              <option value="EARN">إضافة نقاط</option>
              <option value="BONUS">مكافأة ولاء</option>
              <option value="REDEEM">استبدال نقاط</option>
              <option value="DEDUCT">خصم / تسوية</option>
            </select>
          )}
        </div>
      </div>

      {/* Tables */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {activeTab === 'BALANCES' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">المريض</th>
                  <th className="py-3.5 px-4">إجمالي المدفوعات</th>
                  <th className="py-3.5 px-4">نقاط الفواتير</th>
                  <th className="py-3.5 px-4">مكافآت مضافة</th>
                  <th className="py-3.5 px-4">مستبدل</th>
                  <th className="py-3.5 px-4">الرصيد المتاح</th>
                  <th className="py-3.5 px-4">فئة العضوية</th>
                  <th className="py-3.5 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-slate-400">
                      لا يوجد مرضى مطابقين للفلتر الحالي
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p) => {
                    const tierMeta = TIER_META[p.tier] || TIER_META.SILVER;
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="inline-flex items-center gap-2 whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {p.fullName}
                            </span>
                            <span
                              className="text-xs text-slate-500 font-mono bg-slate-100 px-1.5 py-0.5 rounded"
                              dir="ltr"
                            >
                              {p.fileNumber}
                            </span>
                            {p.phone && (
                              <span className="text-xs text-slate-400 font-mono" dir="ltr">
                                · {p.phone}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                          {formatEGP(p.paidSum)}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                          {p.autoPoints}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-700">
                          +{p.manualAdded}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-amber-700">
                          -{p.redeemedPoints}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-sky-700">
                          {p.netPoints} نقطة
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${tierMeta.badgeClass}`}
                          >
                            {tierMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openModal(p.id, 'BONUS')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
                            >
                              + مكافأة
                            </button>
                            <button
                              type="button"
                              disabled={p.netPoints <= 0}
                              onClick={() => openModal(p.id, 'REDEEM')}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold cursor-pointer disabled:opacity-40"
                            >
                              استبدال
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3.5 px-4">التاريخ</th>
                  <th className="py-3.5 px-4">المريض</th>
                  <th className="py-3.5 px-4">النوع</th>
                  <th className="py-3.5 px-4">النقاط</th>
                  <th className="py-3.5 px-4">القيمة المقابلة</th>
                  <th className="py-3.5 px-4">السبب والمرجع</th>
                  <th className="py-3.5 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center text-slate-400">
                      لا توجد حركات نقاط ولاء مسجلة حتى الآن
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const meta = TX_META[tx.type] || TX_META.EARN;
                    const isBusy = busyId === tx.id;
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                          {tx.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {tx.patientName}
                          </div>
                          <div className="text-xs text-slate-500 font-mono">
                            {tx.patientFileNumber}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                          <span
                            className={
                              meta.isPositive
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                            }
                          >
                            {meta.isPositive ? '+' : '-'}
                            {tx.points}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                          {tx.amountValue > 0 ? formatEGP(tx.amountValue) : '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-slate-800">{tx.reason}</div>
                          {tx.referenceNo && (
                            <div className="text-xs text-slate-500 font-mono">
                              مرجع: {tx.referenceNo}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {confirmDeleteId === tx.id ? (
                            <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteTx(tx.id)}
                                className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                              >
                                تأكيد
                              </button>
                              <span className="text-rose-300">|</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-xs text-slate-600 hover:underline cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Gift className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    تسجيل حركة نقاط ولاء
                  </h2>
                  <p className="text-xs text-slate-500">
                    إضافة نقاط مكافأة أو استبدال رصيد المريض مقابل خصم أو خدمة
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  المريض *
                </label>
                <select
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                >
                  <option value="">اختر المريض...</option>
                  {patientsWithLivePoints.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.fileNumber}) — الرصيد: {p.netPoints} نقطة
                    </option>
                  ))}
                </select>
                {patientId && (
                  <div className="mt-1.5 text-xs text-sky-700 font-semibold">
                    الرصيد المتاح حالياً: {selectedPatientBalance} نقطة
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نوع الحركة *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="BONUS">مكافأة ولاء (+)</option>
                    <option value="EARN">إضافة نقاط (+)</option>
                    <option value="REDEEM">استبدال نقاط (-)</option>
                    <option value="DEDUCT">خصم / تسوية (-)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عدد النقاط *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={points}
                    onChange={(e) => setPoints(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    القيمة المالية المقابلة (ج.م)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountValue}
                    onChange={(e) => setAmountValue(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    رقم مرجعي / فاتورة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="مثال: INV-1024"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  السبب / البيان *
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: استبدال بخصم على كشف أسنان / مكافأة ترشيح مريض جديد"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'جاري التنفيذ...' : 'حفظ الحركة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
