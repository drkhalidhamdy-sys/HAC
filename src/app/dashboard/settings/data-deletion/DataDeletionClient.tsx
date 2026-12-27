'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  DatabaseBackup,
  History,
  Info,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { getAuthHeaders } from '@/lib/firebase';
import {
  checkDataDeletionPermission,
  DATA_DELETION_CATEGORIES,
  DELETION_CONFIRMATION_PHRASE,
  DELETION_GROUPS,
  DELETION_PRESETS,
  type DataDeletionCategoryId,
  type DataDeletionDashboardPayload,
  type DeletionGroupId,
  type DeletionRiskLevel,
} from '@/lib/data-deletion';

interface DeletionExecutionResult {
  batchId: string;
  totalDeleted: number;
  resetSafeBalancesApplied: boolean;
  deletedByCategory: Record<string, number>;
}

const RISK_META: Record<
  DeletionRiskLevel,
  { label: string; badgeClass: string }
> = {
  HIGH: {
    label: 'عالي الخطورة',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  MEDIUM: {
    label: 'متوسط الخطورة',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  LOW: {
    label: 'منخفض الخطورة',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const QUICK_REASONS = [
  'تنظيف البيانات التجريبية قبل التشغيل الفعلي',
  'إعادة تهيئة السجلات المالية لفترة جديدة',
  'تنظيف سجلات تشغيلية قديمة بعد أخذ نسخة احتياطية',
];

function formatDateTimeAr(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DataDeletionClient() {
  const { dbUser, loading: authLoading } = useAuth();

  const [data, setData] = useState<DataDeletionDashboardPayload | null>(null);
  const [selectedIds, setSelectedIds] = useState<DataDeletionCategoryId[]>([]);
  const [resetSafeBalances, setResetSafeBalances] = useState<boolean>(false);
  const [activeGroup, setActiveGroup] = useState<'ALL' | DeletionGroupId>('ALL');

  const [fromDateInput, setFromDateInput] = useState<string>('');
  const [toDateInput, setToDateInput] = useState<string>('');

  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [initialLoaded, setInitialLoaded] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [lastResult, setLastResult] = useState<DeletionExecutionResult | null>(
    null
  );

  // Two-step confirmation modal state
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [reason, setReason] = useState<string>('');
  const [confirmationText, setConfirmationText] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>('');

  const canView = dbUser ? checkDataDeletionPermission(dbUser, 'view') : false;
  const canDelete = dbUser
    ? checkDataDeletionPermission(dbUser, 'delete')
    : false;

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const categoryMap = useMemo(() => {
    const map = new Map<
      DataDeletionCategoryId,
      (typeof DATA_DELETION_CATEGORIES)[number]
    >();
    for (const def of DATA_DELETION_CATEGORIES) {
      map.set(def.id, def);
    }
    return map;
  }, []);

  const visibleGroups = useMemo(() => {
    return activeGroup === 'ALL'
      ? DELETION_GROUPS
      : DELETION_GROUPS.filter((g) => g.id === activeGroup);
  }, [activeGroup]);

  const selectedStats = useMemo(() => {
    let totalCount = 0;
    let hasHighRisk = false;
    let hasNonDateFiltered = false;
    const cascadeWarnings: string[] = [];

    for (const id of selectedIds) {
      const summary = data?.categories[id];
      const def = categoryMap.get(id);
      if (summary) totalCount += summary.count;
      if (def) {
        if (def.risk === 'HIGH') hasHighRisk = true;
        if (!def.supportsDateRange) hasNonDateFiltered = true;
        if (def.cascadeNotice) cascadeWarnings.push(def.cascadeNotice);
      }
    }

    return {
      totalCount,
      hasHighRisk,
      hasNonDateFiltered,
      cascadeWarnings,
    };
  }, [selectedIds, data, categoryMap]);

  const hasActiveDateRange = Boolean(
    data?.dateRange.fromDate || data?.dateRange.toDate
  );

  const dateRangeLabel = useMemo(() => {
    if (!data?.dateRange.fromDate && !data?.dateRange.toDate) {
      return 'كل الفترات (شامل)';
    }
    if (data.dateRange.fromDate && data.dateRange.toDate) {
      return `من ${data.dateRange.fromDate} إلى ${data.dateRange.toDate}`;
    }
    if (data.dateRange.fromDate) {
      return `من ${data.dateRange.fromDate} حتى الآن`;
    }
    return `حتى ${data.dateRange.toDate}`;
  }, [data]);

  const fetchPreview = useCallback(async (fromVal: string, toVal: string) => {
    setLoadingPreview(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (fromVal.trim()) params.set('fromDate', fromVal.trim());
      if (toVal.trim()) params.set('toDate', toVal.trim());
      const qs = params.toString();
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/management/data-deletion${qs ? `?${qs}` : ''}`,
        { headers }
      );
      const payload = await res.json();
      if (!res.ok) {
        setErrorMsg(payload?.error || 'تعذر تحديث معاينة البيانات');
        return;
      }
      setData(payload as DataDeletionDashboardPayload);
    } catch {
      setErrorMsg('تعذر الاتصال بالخادم لتحديث معاينة البيانات');
    } finally {
      setLoadingPreview(false);
      setInitialLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && canView && !initialLoaded) {
      void fetchPreview('', '');
    }
  }, [authLoading, canView, initialLoaded, fetchPreview]);

  function toggleCategory(id: DataDeletionCategoryId) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((item) => item !== id);
        if (id === 'safe_transactions') {
          setResetSafeBalances(false);
        }
        return next;
      }
      return [...prev, id];
    });
  }

  function toggleGroupAll(groupId: DeletionGroupId) {
    const groupIds = DATA_DELETION_CATEGORIES.filter(
      (c) => c.group === groupId
    ).map((c) => c.id);
    const allSelected = groupIds.every((id) => selectedSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)));
      if (groupIds.includes('safe_transactions')) {
        setResetSafeBalances(false);
      }
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])));
    }
  }

  function applyPreset(presetId: string) {
    const preset = DELETION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedIds([...preset.categories]);
    setResetSafeBalances(Boolean(preset.resetSafeBalances));
    setErrorMsg('');
  }

  function clearSelection() {
    setSelectedIds([]);
    setResetSafeBalances(false);
  }

  function openConfirmModal() {
    if (selectedIds.length === 0 || !canDelete) return;
    setModalError('');
    setConfirmationText('');
    setConfirmOpen(true);
  }

  async function handleExecuteDeletion(e: React.FormEvent) {
    e.preventDefault();
    if (!canDelete || selectedIds.length === 0) return;

    const trimmedReason = reason.trim();
    const trimmedPhrase = confirmationText.trim();

    if (trimmedReason.length < 4) {
      setModalError('يرجى كتابة سبب واضح للحذف (4 أحرف على الأقل)');
      return;
    }
    if (trimmedPhrase !== DELETION_CONFIRMATION_PHRASE) {
      setModalError(
        `يرجى كتابة عبارة التأكيد بدقة: ${DELETION_CONFIRMATION_PHRASE}`
      );
      return;
    }

    setSubmitting(true);
    setModalError('');
    setErrorMsg('');

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/management/data-deletion', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          categories: selectedIds,
          fromDate: data?.dateRange.fromDate || '',
          toDate: data?.dateRange.toDate || '',
          resetSafeBalances:
            selectedSet.has('safe_transactions') && resetSafeBalances,
          reason: trimmedReason,
          confirmationText: trimmedPhrase,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setModalError(payload?.error || 'تعذر تنفيذ عملية الحذف');
        return;
      }

      if (payload.dashboard) {
        setData(payload.dashboard as DataDeletionDashboardPayload);
      }
      if (payload.result) {
        setLastResult(payload.result as DeletionExecutionResult);
      }

      setConfirmOpen(false);
      setSelectedIds([]);
      setResetSafeBalances(false);
      setReason('');
      setConfirmationText('');
    } catch {
      setModalError('حدث خطأ في الاتصال أثناء تنفيذ عملية الحذف');
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <div className="p-6 w-full flex items-center justify-center min-h-[320px]">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin text-sky-600" />
          <span>جاري التحقق من صلاحيات أداة حذف البيانات...</span>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="p-6 w-full max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            صلاحية مقيدة — أداة حذف البيانات
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            هذه الأداة مخصصة لمدير النظام العام أو المستخدمين المخولين صراحةً
            بصلاحية حذف البيانات في قسم الإعدادات.
          </p>
          <div className="pt-2">
            <Link
              href="/dashboard/settings"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              العودة إلى قسم الإعدادات
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-6 w-full max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
          {loadingPreview || !initialLoaded ? (
            <div className="flex flex-col items-center gap-3 text-slate-600 text-sm">
              <RefreshCw className="w-6 h-6 animate-spin text-sky-600" />
              <span>جاري تحميل إحصائيات البيانات القابلة للحذف...</span>
            </div>
          ) : (
            <>
              <p className="text-sm text-rose-700 font-medium">
                {errorMsg || 'تعذر تحميل بيانات أداة الحذف'}
              </p>
              <button
                type="button"
                onClick={() => fetchPreview(fromDateInput, toDateInput)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>إعادة المحاولة</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const protectedItems = [
    { label: 'حسابات المستخدمين', count: data.protectedCounts.users },
    { label: 'الأطباء', count: data.protectedCounts.doctors },
    { label: 'التخصصات', count: data.protectedCounts.specialties },
    { label: 'الخدمات والتسعير', count: data.protectedCounts.services },
    { label: 'الخزائن', count: data.protectedCounts.safes },
    { label: 'الأقسام', count: data.protectedCounts.departments },
    { label: 'سجل الحذف الرقابي', count: data.protectedCounts.deletedLogs },
  ];

  const isPhraseMatched =
    confirmationText.trim() === DELETION_CONFIRMATION_PHRASE;

  return (
    <div className="p-6 w-full space-y-6 pb-28">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-rose-200/80 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">
                  أداة حذف وتنظيف البيانات
                </h1>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                  عملية نهائية غير قابلة للتراجع
                </span>
              </div>
              <p className="text-sm text-slate-600 max-w-3xl">
                تحكم دقيق في تنظيف سجلات النظام حسب القسم أو الفترة الزمنية مع
                معاينة فورية لأعداد السجلات، حماية كاملة للبيانات الأساسية،
                وتوثيق تلقائي في سجل الحذف والتدقيق.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/dashboard/settings/maintenance-tools"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-sm font-medium hover:bg-sky-100 transition-colors"
            >
              <DatabaseBackup className="w-4 h-4" />
              <span>نسخة احتياطية أولاً</span>
            </Link>
            <Link
              href="/dashboard/settings/delete-log"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 text-sm font-medium hover:bg-slate-100 transition-colors"
            >
              <History className="w-4 h-4" />
              <span>سجل الحذف</span>
            </Link>
            <button
              type="button"
              onClick={() => fetchPreview(fromDateInput, toDateInput)}
              disabled={loadingPreview}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-slate-700 border border-slate-200 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingPreview ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {/* Protected Core Data Strip */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span className="font-semibold text-slate-800">
              بيانات أساسية محمية دائماً (لا تُحذف أبداً عبر هذه الأداة):
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {protectedItems.map((item) => (
              <div
                key={item.label}
                className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="text-xs text-emerald-900 font-medium truncate">
                  {item.label}
                </span>
                <span className="text-xs font-bold text-emerald-700 tabular-nums">
                  {item.count.toLocaleString('en-US')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Post-deletion Success Summary */}
      {lastResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-emerald-950">
                  تم تنفيذ عملية الحذف بنجاح — إجمالي السجلات المحذوفة:{' '}
                  {lastResult.totalDeleted.toLocaleString('en-US')} سجل
                </h2>
                <p className="text-xs text-emerald-800 mt-1">
                  تم توثيق العملية بالكامل في سجل الحذف وسجل التدقيق برقم مرجعي:{' '}
                  <span className="font-mono font-semibold">
                    {lastResult.batchId.slice(0, 8)}
                  </span>
                  {lastResult.resetSafeBalancesApplied &&
                    ' • تم تصفير أرصدة الخزائن إلى 0.00 ج.م'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastResult(null)}
              className="text-emerald-700 hover:text-emerald-900 p-1 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {Object.entries(lastResult.deletedByCategory).map(([catId, cnt]) => {
              const def = categoryMap.get(catId as DataDeletionCategoryId);
              return (
                <span
                  key={catId}
                  className="text-xs bg-white border border-emerald-200 text-emerald-900 px-2.5 py-1 rounded-lg font-medium"
                >
                  {def?.label || catId}:{' '}
                  <strong className="tabular-nums">
                    {cnt.toLocaleString('en-US')}
                  </strong>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Error Alert */}
      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-600 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Presets */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">
              قوالب التنظيف السريع
            </h2>
          </div>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              className="text-xs font-medium text-slate-600 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إلغاء تحديد الكل ({selectedIds.length})</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {DELETION_PRESETS.map((preset) => {
            const isActive =
              preset.categories.length === selectedIds.length &&
              preset.categories.every((id) => selectedSet.has(id));
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`text-right rounded-xl border p-3.5 transition-all cursor-pointer ${
                  isActive
                    ? 'border-rose-400 bg-rose-50/50 ring-2 ring-rose-100'
                    : 'border-slate-200 bg-slate-50/50 hover:border-sky-300 hover:bg-sky-50/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-sm font-bold text-slate-900">
                    {preset.label}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 shrink-0">
                    {preset.categories.length} فئات
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Date Range & Group Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                من تاريخ (اختياري)
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={fromDateInput}
                  onChange={(e) => setFromDateInput(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                إلى تاريخ (اختياري)
              </label>
              <input
                type="date"
                value={toDateInput}
                onChange={(e) => setToDateInput(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
              />
            </div>
            <button
              type="button"
              onClick={() => fetchPreview(fromDateInput, toDateInput)}
              disabled={loadingPreview}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              <span>معاينة النطاق</span>
            </button>
            {(fromDateInput || toDateInput || hasActiveDateRange) && (
              <button
                type="button"
                onClick={() => {
                  setFromDateInput('');
                  setToDateInput('');
                  fetchPreview('', '');
                }}
                disabled={loadingPreview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>كل الفترات</span>
              </button>
            )}
          </div>

          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
            <Info className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              النطاق النشط:{' '}
              <strong className="text-slate-900">{dateRangeLabel}</strong> •
              إجمالي السجلات القابلة للحذف:{' '}
              <strong className="text-slate-900 tabular-nums">
                {data.totalRecords.toLocaleString('en-US')}
              </strong>
            </span>
          </div>
        </div>

        {/* Group Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveGroup('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeGroup === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            جميع الأقسام ({DATA_DELETION_CATEGORIES.length})
          </button>
          {DELETION_GROUPS.map((group) => {
            const groupCount = DATA_DELETION_CATEGORIES.filter(
              (c) => c.group === group.id
            ).reduce((sum, c) => sum + (data.categories[c.id]?.count || 0), 0);
            const selectedInGroup = DATA_DELETION_CATEGORIES.filter(
              (c) => c.group === group.id && selectedSet.has(c.id)
            ).length;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setActiveGroup(group.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeGroup === group.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{group.label}</span>
                <span className="opacity-80 tabular-nums">
                  ({groupCount.toLocaleString('en-US')})
                </span>
                {selectedInGroup > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px]">
                    {selectedInGroup}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Groups */}
      <div className="space-y-6">
        {visibleGroups.map((group) => {
          const groupCategories = DATA_DELETION_CATEGORIES.filter(
            (c) => c.group === group.id
          );
          const allSelected = groupCategories.every((c) =>
            selectedSet.has(c.id)
          );
          const groupRecordTotal = groupCategories.reduce(
            (sum, c) => sum + (data.categories[c.id]?.count || 0),
            0
          );

          return (
            <section
              key={group.id}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
            >
              <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {group.label}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    إجمالي السجلات في هذا القسم:{' '}
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {groupRecordTotal.toLocaleString('en-US')}
                    </span>{' '}
                    سجل
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroupAll(group.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    allSelected
                      ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {allSelected ? 'إلغاء تحديد المجموعة' : 'تحديد كل المجموعة'}
                </button>
              </div>

              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                {groupCategories.map((cat) => {
                  const summary = data.categories[cat.id];
                  const countVal = summary?.count ?? 0;
                  const checked = selectedSet.has(cat.id);
                  const riskInfo = RISK_META[cat.risk];

                  return (
                    <div
                      key={cat.id}
                      onClick={() => toggleCategory(cat.id)}
                      className={`rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                        checked
                          ? 'border-rose-400 bg-rose-50/40 ring-2 ring-rose-100'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCategory(cat.id);
                              }}
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                            />
                            <div>
                              <h4 className="text-sm font-bold text-slate-900">
                                {cat.label}
                              </h4>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${riskInfo.badgeClass}`}
                                >
                                  {riskInfo.label}
                                </span>
                                <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                  {cat.supportsDateRange
                                    ? 'يدعم التصفية بالتاريخ'
                                    : 'حذف شامل (كل الفترات)'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold tabular-nums shrink-0 ${
                              countVal > 0
                                ? checked
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {countVal.toLocaleString('en-US')} سجل
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed pr-7">
                          {cat.description}
                        </p>

                        {/* Sub-table breakdown */}
                        {summary && summary.breakdown.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pr-7">
                            {summary.breakdown.map((b) => (
                              <span
                                key={b.label}
                                className="text-[11px] px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700"
                              >
                                {b.label}:{' '}
                                <strong className="tabular-nums">
                                  {b.count.toLocaleString('en-US')}
                                </strong>
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Cascade Warning */}
                        {cat.cascadeNotice && (
                          <div className="mr-7 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>{cat.cascadeNotice}</span>
                          </div>
                        )}

                        {/* Optional safe balance reset when safe_transactions is checked */}
                        {cat.id === 'safe_transactions' && checked && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mr-7 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5"
                          >
                            <label className="flex items-start gap-2.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={resetSafeBalances}
                                onChange={(e) =>
                                  setResetSafeBalances(e.target.checked)
                                }
                                className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                              />
                              <span className="text-xs font-semibold text-rose-900">
                                تصفير أرصدة جميع الخزائن لتصبح 0.00 ج.م بعد حذف
                                الحركات
                              </span>
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Recent Bulk Purges History */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              آخر عمليات الحذف الجماعي الموثّقة
            </h3>
          </div>
          <Link
            href="/dashboard/settings/delete-log"
            className="text-xs font-semibold text-sky-600 hover:text-sky-700"
          >
            عرض السجل الكامل
          </Link>
        </div>
        {data.recentPurges.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            لا توجد عمليات حذف جماعي مسجلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">التاريخ والوقت</th>
                  <th className="py-3 px-4 font-semibold">المنفّذ</th>
                  <th className="py-3 px-4 font-semibold">سبب الحذف</th>
                  <th className="py-3 px-4 font-semibold">عدد الفئات</th>
                  <th className="py-3 px-4 font-semibold">السجلات المحذوفة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentPurges.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {formatDateTimeAr(item.deletedAt)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {item.deletedByName}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-md">
                      {item.reason || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-700 tabular-nums">
                      {item.categoriesCount} فئات
                    </td>
                    <td className="py-3 px-4 font-bold text-rose-700 tabular-nums">
                      {item.totalDeleted.toLocaleString('en-US')} سجل
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Sticky Bottom Execution Bar */}
      <div className="fixed bottom-4 left-4 right-4 lg:right-72 z-30">
        <div className="max-w-6xl mx-auto bg-slate-900 text-white rounded-2xl shadow-xl border border-slate-700 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm">
            <span>
              الفئات المحددة:{' '}
              <strong className="text-rose-300 tabular-nums">
                {selectedIds.length}
              </strong>
            </span>
            <span className="text-slate-500 hidden sm:inline">|</span>
            <span>
              إجمالي السجلات المستهدفة:{' '}
              <strong className="text-white tabular-nums">
                {selectedStats.totalCount.toLocaleString('en-US')} سجل
              </strong>
            </span>
            <span className="text-slate-500 hidden sm:inline">|</span>
            <span className="text-slate-300">{dateRangeLabel}</span>
            {selectedSet.has('safe_transactions') && resetSafeBalances && (
              <span className="text-xs px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-200 border border-rose-400/40">
                مع تصفير أرصدة الخزائن
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700 transition-colors cursor-pointer"
              >
                إلغاء التحديد
              </button>
            )}
            <button
              type="button"
              onClick={openConfirmModal}
              disabled={selectedIds.length === 0 || !canDelete}
              title={
                !canDelete
                  ? 'لديك صلاحية معاينة فقط دون تنفيذ الحذف'
                  : undefined
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                مراجعة وتأكيد الحذف (
                {selectedStats.totalCount.toLocaleString('en-US')})
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Two-Step Final Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!submitting) setConfirmOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-rose-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-800">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h2 className="text-base font-bold">
                  تأكيد نهائي لحذف البيانات المحددة
                </h2>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="text-rose-700 hover:text-rose-900 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteDeletion} className="p-6 space-y-5">
              {/* Summary Box */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    نطاق التاريخ المطبق:
                  </span>
                  <span className="font-bold text-slate-900">
                    {dateRangeLabel}
                  </span>
                </div>
                <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">
                    الفئات التي سيتم حذفها ({selectedIds.length}):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {selectedIds.map((id) => {
                      const def = categoryMap.get(id);
                      const cnt = data.categories[id]?.count ?? 0;
                      return (
                        <div
                          key={id}
                          className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-slate-800 font-medium truncate">
                            {def?.label || id}
                          </span>
                          <span className="font-bold text-rose-700 tabular-nums shrink-0">
                            {cnt.toLocaleString('en-US')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {selectedSet.has('safe_transactions') && resetSafeBalances && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-900">
                    سيتم أيضاً تصفير أرصدة جميع الخزائن الحالية إلى 0.00 ج.م.
                  </div>
                )}

                {hasActiveDateRange && selectedStats.hasNonDateFiltered && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                    ملاحظة: بعض الفئات المحددة (مثل دليل أصناف المخزن أو دليل
                    الأجهزة) لا تدعم التصفية بالتاريخ وسيتم حذفها بالكامل.
                  </div>
                )}

                {selectedStats.cascadeWarnings.map((warn, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{warn}</span>
                  </div>
                ))}
              </div>

              {/* Reason Input */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-slate-900">
                  سبب عملية الحذف <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="اكتب السبب الإداري لحذف هذه البيانات (سيتم حفظه في سجل الحذف)..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  required
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REASONS.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      onClick={() => setReason(qr)}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
              </div>

              {/* Confirmation Phrase Input */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-slate-900">
                  اكتب عبارة التأكيد التالية بدقة للمتابعة:{' '}
                  <span className="inline-block px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold select-all">
                    {DELETION_CONFIRMATION_PHRASE}
                  </span>
                </label>
                <input
                  type="text"
                  value={confirmationText}
                  onChange={(e) => setConfirmationText(e.target.value)}
                  placeholder={DELETION_CONFIRMATION_PHRASE}
                  autoComplete="off"
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 ${
                    isPhraseMatched
                      ? 'border-emerald-400 bg-emerald-50/40 text-emerald-900 focus:ring-emerald-500/20'
                      : 'border-slate-300 text-slate-900 focus:ring-rose-500/20 focus:border-rose-500'
                  }`}
                />
              </div>

              {modalError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !isPhraseMatched ||
                    reason.trim().length < 4
                  }
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>جاري تنفيذ الحذف...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      <span>تنفيذ الحذف النهائي الآن</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
