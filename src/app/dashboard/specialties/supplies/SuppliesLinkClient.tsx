'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpLeft,
  CheckCircle2,
  Link2,
  Loader2,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Vault,
  X,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import type {
  ServiceSuppliesConfig,
  ServiceSupplyAllocationMode,
} from '@/lib/service-supplies';

interface ServiceOption {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
  specialty: string;
}

interface StoreSafeSummary {
  id: string;
  name: string;
  currentBalance: number;
}

interface RecentTransfer {
  id: string;
  amount: number;
  referenceId: string;
  notes: string;
  createdAt: string;
}

interface SourceSafeOption {
  id: string;
  name: string;
  type: string;
}

interface SuppliesLinkClientProps {
  initialServices: ServiceOption[];
  initialConfig: ServiceSuppliesConfig;
  initialStoreSafe: StoreSafeSummary;
  initialTransfers: RecentTransfer[];
  initialSourceSafes?: SourceSafeOption[];
  initialEffectiveSourceSafe?: SourceSafeOption | null;
}

const ALLOCATION_MODES: Array<{
  value: ServiceSupplyAllocationMode;
  label: string;
  description: string;
}> = [
  {
    value: 'DEDUCT_BEFORE_COMMISSION',
    label: 'خصم من سعر الخدمة قبل حساب نسبة الطبيب',
    description:
      'تُودَع قيمة المستلزمات في خزينة المخزن أولاً، ثم تُحسب نسبة الطبيب من صافي سعر الخدمة المتبقي (يتحملها الطبيب والمركز بنفس نسبتهما).',
  },
  {
    value: 'CENTER_ONLY',
    label: 'من حصة المركز فقط (دون إنقاص نسبة الطبيب)',
    description:
      'تُودَع قيمة المستلزمات تلقائياً في خزينة المخزن من إيراد المركز، وتُحسب نسبة الطبيب على كامل سعر الخدمة.',
  },
  {
    value: 'DOCTOR_ONLY',
    label: 'خصم كامل القيمة من مستحقات الطبيب',
    description:
      'تُودَع قيمة المستلزمات تلقائياً في خزينة المخزن، وتُسجَّل كخصم مستلزمات كامل في كشف حساب الطبيب.',
  },
];

function formatMoney(val: number): string {
  return `${Number(val || 0).toLocaleString('ar-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ج.م`;
}

function formatDateAr(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function SuppliesLinkClient({
  initialServices,
  initialConfig,
  initialStoreSafe,
  initialTransfers,
  initialSourceSafes = [],
  initialEffectiveSourceSafe = null,
}: SuppliesLinkClientProps) {
  const [servicesList, setServicesList] = useState<ServiceOption[]>(initialServices);
  const [config, setConfig] = useState<ServiceSuppliesConfig>(initialConfig);
  const [storeSafe, setStoreSafe] = useState<StoreSafeSummary>(initialStoreSafe);
  const [recentTransfers, setRecentTransfers] =
    useState<RecentTransfer[]>(initialTransfers);
  const [sourceSafes, setSourceSafes] =
    useState<SourceSafeOption[]>(initialSourceSafes);
  const [effectiveSourceSafe, setEffectiveSourceSafe] =
    useState<SourceSafeOption | null>(initialEffectiveSourceSafe);

  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    () => initialServices[0]?.id || ''
  );
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('');

  const [refreshing, setRefreshing] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/specialties/supplies', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.config) setConfig(data.config);
      if (Array.isArray(data?.services)) {
        setServicesList(data.services);
        setSelectedServiceId((prev) => prev || data.services[0]?.id || '');
      }
      if (data?.storeSafe) setStoreSafe(data.storeSafe);
      if (Array.isArray(data?.recentTransfers)) {
        setRecentTransfers(data.recentTransfers);
      }
      if (Array.isArray(data?.sourceSafes)) {
        setSourceSafes(data.sourceSafes);
      }
      if (data?.effectiveSourceSafe !== undefined) {
        setEffectiveSourceSafe(data.effectiveSourceSafe);
      }
    } catch {
      // silent refresh fallback
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) refreshData();
    });
    return unsub;
  }, [refreshData]);

  const serviceById = useMemo(
    () => new Map(servicesList.map((s) => [s.id, s])),
    [servicesList]
  );

  const serviceSummaries = useMemo(() => {
    const grouped = new Map<
      string,
      {
        serviceId: string;
        serviceName: string;
        servicePrice: number;
        itemsCount: number;
        totalSupplyCost: number;
      }
    >();

    for (const item of config.items) {
      const svc = serviceById.get(item.serviceId);
      const lineTotal = item.quantity * item.unitCost;
      const current = grouped.get(item.serviceId) || {
        serviceId: item.serviceId,
        serviceName: svc?.name || item.serviceName,
        servicePrice: svc?.price ?? 0,
        itemsCount: 0,
        totalSupplyCost: 0,
      };
      current.itemsCount += 1;
      current.totalSupplyCost =
        Math.round((current.totalSupplyCost + lineTotal) * 100) / 100;
      grouped.set(item.serviceId, current);
    }

    return Array.from(grouped.values()).sort(
      (a, b) => b.totalSupplyCost - a.totalSupplyCost
    );
  }, [config.items, serviceById]);

  const handleUpdatePolicy = async (
    patch: Partial<
      Pick<ServiceSuppliesConfig, 'enabled' | 'allocationMode' | 'sourceSafeId'>
    >
  ) => {
    setSavingPolicy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/specialties/supplies', {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          enabled: patch.enabled ?? config.enabled,
          allocationMode: patch.allocationMode ?? config.allocationMode,
          sourceSafeId:
            patch.sourceSafeId !== undefined
              ? patch.sourceSafeId
              : config.sourceSafeId ?? null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر حفظ إعدادات التوريد');
      }
      if (data?.config) setConfig(data.config);
      if (data?.storeSafe) setStoreSafe(data.storeSafe);
      if (Array.isArray(data?.sourceSafes)) setSourceSafes(data.sourceSafes);
      if (data?.effectiveSourceSafe !== undefined) {
        setEffectiveSourceSafe(data.effectiveSourceSafe);
      }
      setFeedback({
        type: 'success',
        text: 'تم تحديث إعدادات الإيداع التلقائي في خزينة المخزن بنجاح',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث الإعدادات',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServiceId || !itemName.trim()) return;
    setAddingItem(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/specialties/supplies', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          serviceId: selectedServiceId,
          itemName: itemName.trim(),
          quantity: Number(quantity || 1),
          unitCost: Number(unitCost || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر حفظ مستلزم الخدمة');
      }
      if (data?.config) setConfig(data.config);
      setItemName('');
      setQuantity('1');
      setUnitCost('');
      setFeedback({
        type: 'success',
        text: 'تم حفظ المستلزم وربطه بالخدمة — ستُودَع قيمته تلقائياً في خزينة المخزن عند سداد كل فاتورة',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ البند',
      });
    } finally {
      setAddingItem(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setDeletingId(id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/specialties/supplies?id=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر حذف البند');
      }
      if (data?.config) setConfig(data.config);
      setFeedback({
        type: 'success',
        text: 'تم حذف بند المستلزم من الخدمة',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حذف البند',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const activeModeMeta =
    ALLOCATION_MODES.find((m) => m.value === config.allocationMode) ||
    ALLOCATION_MODES[0];

  const previewLineTotal =
    Math.max(0, Number(quantity || 0)) * Math.max(0, Number(unitCost || 0));

  return (
    <div className="p-4 sm:p-6 w-full space-y-6">
      {/* Header & Store Safe Live Summary */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Link2 className="w-6 h-6 text-teal-600" />
              مستلزمات الخدمات والإيداع التلقائي في خزينة المخزن
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              حدّد قيمة المستلزمات لكل خدمة طبية؛ وعند سداد أي فاتورة تحتوي على هذه الخدمة، يقوم النظام تلقائياً بـ
              <strong className="text-slate-800">
                {' '}
                خصم قيمة المستلزمات دائماً من {effectiveSourceSafe?.name || 'الخزنة النقدية الرئيسية'} وإيداعها في خزينة المخزن بدون خصم أي أصناف من جرد المخزن
              </strong>{' '}
              (بصرف النظر عن خزينة تحصيل الفاتورة)، ويعكس التحويل تلقائياً عند إلغاء أو استرداد الفاتورة.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                <Vault className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-teal-800">
                  رصيد {storeSafe.name} الحالي
                </div>
                <div className="text-sm font-black text-teal-950 font-mono">
                  {formatMoney(storeSafe.currentBalance)}
                </div>
              </div>
              <Link
                href="/dashboard/inventory/safe"
                title="فتح خزينة المخزن"
                className="p-1.5 rounded-lg text-teal-700 hover:bg-teal-100"
              >
                <ArrowUpLeft className="w-4 h-4" />
              </Link>
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={refreshData}
              title="تحديث البيانات"
              className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Policy Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 border-t border-slate-100 pt-5">
          <label className="lg:col-span-5 flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              disabled={savingPolicy}
              checked={config.enabled}
              onChange={(e) => handleUpdatePolicy({ enabled: e.target.checked })}
              className="mt-1 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                تفعيل الإيداع المالي التلقائي في خزينة المخزن (بدون خصم مخزني)
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {config.enabled
                  ? 'مفعّل: كل فاتورة مسددة تحوّل قيمة مستلزمات خدماتها تلقائياً إلى خزينة المخزن دون المساس بكميات جرد المخزن.'
                  : 'متوقف حالياً: لن يتم تحويل قيمة المستلزمات تلقائياً عند سداد الفواتير حتى إعادة التفعيل.'}
              </p>
            </div>
          </label>

          <div className="lg:col-span-7 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                طريقة احتساب قيمة المستلزمات مع نسبة الطبيب:
              </label>
              <select
                disabled={savingPolicy}
                value={config.allocationMode}
                onChange={(e) =>
                  handleUpdatePolicy({
                    allocationMode: e.target.value as ServiceSupplyAllocationMode,
                  })
                }
                className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold bg-white text-slate-800 outline-none focus:border-teal-600"
              >
                {ALLOCATION_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {activeModeMeta.description}
            </p>

            <div className="pt-2 border-t border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                خزينة خصم المستلزمات الثابتة:
              </label>
              <select
                disabled={savingPolicy}
                value={config.sourceSafeId || ''}
                onChange={(e) =>
                  handleUpdatePolicy({
                    sourceSafeId: e.target.value || null,
                  })
                }
                className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold bg-white text-slate-800 outline-none focus:border-teal-600"
              >
                <option value="">
                  {effectiveSourceSafe
                    ? `${effectiveSourceSafe.name} (افتراضي دائم)`
                    : 'الخزنة النقدية الرئيسية (افتراضي دائم)'}
                </option>
                {sourceSafes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Add Supply Rule Form */}
        <form
          onSubmit={handleAddItem}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-50 p-4 rounded-xl border border-slate-200/80"
        >
          <div className="md:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الخدمة الطبية *
            </label>
            <select
              required
              value={selectedServiceId}
              onChange={(e) => setSelectedServiceId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white outline-none focus:border-teal-600"
            >
              {servicesList.length === 0 ? (
                <option value="">لا توجد خدمات مسجلة بعد</option>
              ) : (
                servicesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.specialty} — {s.price} ج.م)
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              بيان المستلزم / الحزمة *
            </label>
            <input
              type="text"
              required
              placeholder="مثال: مستلزمات جلسة / قفازات / حشو..."
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white outline-none focus:border-teal-600"
            />
          </div>

          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الكمية
            </label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs bg-white font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              القيمة للوحدة (ج.م) *
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              required
              placeholder="مثال: 50"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={addingItem || !selectedServiceId}
              className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px] cursor-pointer"
            >
              {addingItem ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PlusCircle className="w-4 h-4" />
              )}
              حفظ وربط
            </button>
          </div>

          {previewLineTotal > 0 && (
            <div className="md:col-span-12 text-[11px] text-teal-800 font-semibold">
              المبلغ الذي سيُودَع تلقائياً في خزينة المخزن لهذا البند عند كل جلسة:{' '}
              <span className="font-mono font-bold">
                {formatMoney(previewLineTotal)}
              </span>
            </div>
          )}
        </form>

        {/* Configured Supply Lines Table */}
        <div className="border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="p-3">الخدمة الطبية</th>
                <th className="p-3">بيان المستلزم</th>
                <th className="p-3">الكمية / جلسة</th>
                <th className="p-3">تكلفة الوحدة</th>
                <th className="p-3">المُودَع لخزينة المخزن / جلسة</th>
                <th className="p-3 text-center">حذف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {config.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-xs text-slate-500"
                  >
                    لم يتم ربط أي مستلزمات بالخدمات بعد. أضف أول خدمة وحدد قيمة مستلزماتها بالأعلى لتُودَع تلقائياً في خزينة المخزن مع كل فاتورة مسددة.
                  </td>
                </tr>
              ) : (
                config.items.map((item) => {
                  const svc = serviceById.get(item.serviceId);
                  const lineTotal = item.quantity * item.unitCost;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="p-3">
                        <div className="font-bold text-teal-800 text-xs">
                          {svc?.name || item.serviceName}
                        </div>
                        {svc && (
                          <div className="text-[11px] text-slate-400">
                            {svc.specialty} · سعر الخدمة: {svc.price} ج.م
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-xs font-bold text-slate-800">
                        {item.itemName}
                      </td>
                      <td className="p-3 text-xs font-mono text-slate-700">
                        {item.quantity}
                      </td>
                      <td className="p-3 text-xs font-mono text-slate-700">
                        {formatMoney(item.unitCost)}
                      </td>
                      <td className="p-3 text-xs font-black text-emerald-700 font-mono">
                        {formatMoney(lineTotal)}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                          title="حذف البند"
                        >
                          {deletingId === item.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Grid: Per-Service Totals + Recent Automatic Store Safe Deposits */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Per-Service Summary */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            ملخص الإيداع التلقائي لكل خدمة
          </h2>
          {serviceSummaries.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              سيظهر هنا ملخص قيمة المستلزمات لكل خدمة فور إضافتها.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {serviceSummaries.map((s) => {
                const netAfterSupplies = Math.max(
                  0,
                  s.servicePrice - s.totalSupplyCost
                );
                return (
                  <div
                    key={s.serviceId}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-800">
                        {s.serviceName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        سعر الخدمة: {formatMoney(s.servicePrice)} · الصافي بعد المستلزمات:{' '}
                        <strong className="text-slate-700">
                          {formatMoney(netAfterSupplies)}
                        </strong>
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="font-black text-teal-700 font-mono">
                        {formatMoney(s.totalSupplyCost)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        تُودَع لخزينة المخزن
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Automatic Store Safe Transfers */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              أحدث الإيداعات التلقائية في خزينة المخزن من الفواتير
            </h2>
            <Link
              href="/dashboard/inventory/safe"
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              عرض كل الحركات
            </Link>
          </div>
          {recentTransfers.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              لم تُنفَّذ إيداعات تلقائية من فواتير الخدمات بعد. ستظهر هنا كل عملية إيداع فور سداد أي فاتورة تحتوي على خدمة مرتبطة بمستلزمات.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              {recentTransfers.map((tr) => (
                <div
                  key={tr.id}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-white text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 leading-snug">
                      {tr.notes}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{formatDateAr(tr.createdAt)}</span>
                      <span className="font-mono">{tr.referenceId}</span>
                    </div>
                  </div>
                  <div className="font-black text-emerald-700 font-mono shrink-0">
                    +{formatMoney(tr.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
