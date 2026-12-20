'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';
import { calculateStraightLineDepreciation } from '@/lib/finance-utils';

export interface FixedAssetItem {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  location: string;
  purchaseDate: string;
  purchaseCost: number;
  salvageValue: number;
  usefulLifeYears: number;
  depreciationMethod: string;
  status: string;
  serialNumber: string;
  notes: string;
  createdAt: string;
}

const CATEGORY_META: Record<string, { label: string; badgeClass: string }> = {
  MEDICAL_EQUIPMENT: {
    label: 'أجهزة ومعدات طبية',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  CLINIC_FURNITURE: {
    label: 'أثاث وتجهيزات عيادات',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  IT_HARDWARE: {
    label: 'حاسبات وأنظمة تقنية',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  BUILDING_FITOUT: {
    label: 'تجهيزات وتشطيبات',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  VEHICLES: {
    label: 'سيارات ونقل',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  OTHER: {
    label: 'أصول أخرى',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  ACTIVE: {
    label: 'نشط بالخدمة',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MAINTENANCE: {
    label: 'تحت الصيانة',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  FULLY_DEPRECIATED: {
    label: 'مهلك بالكامل',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  DISPOSED: {
    label: 'مستبعد / مباع',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function FixedAssetsClient({
  initialItems = [],
}: {
  initialItems: FixedAssetItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<FixedAssetItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('MEDICAL_EQUIPMENT');
  const [location, setLocation] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [purchaseCost, setPurchaseCost] = useState('');
  const [salvageValue, setSalvageValue] = useState('0');
  const [usefulLifeYears, setUsefulLifeYears] = useState('5');
  const [status, setStatus] = useState('ACTIVE');
  const [serialNumber, setSerialNumber] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const showFeedback = (kind: 'success' | 'error', text: string) => {
    setFeedback({ type: kind, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const enrichedItems = useMemo(() => {
    return items.map((item) => ({
      ...item,
      dep: calculateStraightLineDepreciation(item),
    }));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedItems.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.name,
          item.assetCode,
          item.location,
          item.serialNumber,
          item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedItems, searchQuery, categoryFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = filteredItems.filter((i) => i.status !== 'DISPOSED');
    const totalCost = active.reduce((acc, i) => acc + i.purchaseCost, 0);
    const totalAccumulated = active.reduce(
      (acc, i) => acc + i.dep.accumulatedDepreciation,
      0
    );
    const totalNetBookValue = active.reduce(
      (acc, i) => acc + i.dep.netBookValue,
      0
    );
    const monthlyDepreciation = active.reduce(
      (acc, i) => acc + i.dep.monthlyDepreciation,
      0
    );
    return {
      totalCost,
      totalAccumulated,
      totalNetBookValue,
      monthlyDepreciation,
    };
  }, [filteredItems]);

  const livePreview = useMemo(() => {
    return calculateStraightLineDepreciation({
      purchaseCost: Number(purchaseCost || 0),
      salvageValue: Number(salvageValue || 0),
      usefulLifeYears: Number(usefulLifeYears || 5),
      purchaseDate: purchaseDate || new Date(),
      status,
    });
  }, [purchaseCost, salvageValue, usefulLifeYears, purchaseDate, status]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingId(null);
    setAssetCode('');
    setName('');
    setCategory('MEDICAL_EQUIPMENT');
    setLocation('');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPurchaseCost('');
    setSalvageValue('0');
    setUsefulLifeYears('5');
    setStatus('ACTIVE');
    setSerialNumber('');
    setNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: FixedAssetItem) => {
    setEditingId(item.id);
    setAssetCode(item.assetCode);
    setName(item.name);
    setCategory(item.category);
    setLocation(item.location);
    setPurchaseDate(item.purchaseDate);
    setPurchaseCost(String(item.purchaseCost));
    setSalvageValue(String(item.salvageValue));
    setUsefulLifeYears(String(item.usefulLifeYears));
    setStatus(item.status);
    setSerialNumber(item.serialNumber);
    setNotes(item.notes);
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!name.trim()) {
      setModalError('يرجى إدخال اسم الأصل الثابت');
      return;
    }
    const costNum = Number(purchaseCost);
    if (!Number.isFinite(costNum) || costNum <= 0) {
      setModalError('يرجى إدخال تكلفة شراء صحيحة أكبر من صفر');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/assets', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          assetCode: assetCode.trim(),
          name: name.trim(),
          category,
          location: location.trim(),
          purchaseDate,
          purchaseCost: costNum,
          salvageValue: Number(salvageValue || 0),
          usefulLifeYears: Number(usefulLifeYears || 5),
          status,
          serialNumber: serialNumber.trim(),
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ الأصل الثابت');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث بيانات الأصل الثابت بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم تسجيل الأصل الثابت وإدراجه في حساب الإهلاك');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/finance/assets?id=${encodeURIComponent(id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف الأصل');
        return;
      }
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف الأصل الثابت بنجاح');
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
            <Layers className="w-6 h-6 text-sky-600" />
            سجل الأصول الثابتة والإهلاك
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            متابعة الأجهزة والمعدات والتجهيزات واحتساب الإهلاك الشهري والسنوي والقيمة الدفترية تلقائياً
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          إضافة أصل ثابت
        </button>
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
              التكلفة التاريخية للأصول
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatEGP(stats.totalCost)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            عدد {filteredItems.length} أصل مسجل
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              مجمع الإهلاك
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {formatEGP(stats.totalAccumulated)}
          </div>
          <div className="mt-1 text-xs text-slate-500">طريقة القسط الثابت</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              صافي القيمة الدفترية
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {formatEGP(stats.totalNetBookValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">تظهر تلقائياً بالميزانية</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              قسط الإهلاك الشهري
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {formatEGP(stats.monthlyDepreciation)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            سنوياً: {formatEGP(stats.monthlyDepreciation * 12)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'ACTIVE', label: 'نشط' },
              { id: 'MAINTENANCE', label: 'صيانة' },
              { id: 'FULLY_DEPRECIATED', label: 'مهلك بالكامل' },
              { id: 'DISPOSED', label: 'مستبعد' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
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
              placeholder="بحث باسم الأصل، الكود، الموقع، الرقم التسلسلي..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل تصنيفات الأصول</option>
            {Object.entries(CATEGORY_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">الأصل والموقع</th>
                <th className="py-3.5 px-4">التصنيف</th>
                <th className="py-3.5 px-4">تاريخ الشراء والعمر</th>
                <th className="py-3.5 px-4">تكلفة الشراء</th>
                <th className="py-3.5 px-4">مجمع الإهلاك</th>
                <th className="py-3.5 px-4">القيمة الدفترية</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <Layers className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد أصول مطابقة للفلتر الحالي'
                          : 'لا توجد أصول ثابتة مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;إضافة أصل ثابت&quot; لبدء سجل الأصول وحساب الإهلاك تلقائياً
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const catMeta = CATEGORY_META[item.category] || CATEGORY_META.OTHER;
                  const stMeta = STATUS_META[item.status] || STATUS_META.ACTIVE;
                  const isBusy = busyId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-2">
                          <span className="font-mono text-sky-700">
                            {item.assetCode}
                          </span>
                          {item.location && <span>• {item.location}</span>}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-mono text-slate-700">
                          {item.purchaseDate}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          العمر: {item.usefulLifeYears} سنوات
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        {formatEGP(item.purchaseCost)}
                      </td>

                      <td className="py-3.5 px-4 min-w-36">
                        <div className="flex items-center justify-between text-xs font-mono text-rose-700 font-semibold mb-1">
                          <span>{formatEGP(item.dep.accumulatedDepreciation)}</span>
                          <span>{item.dep.depreciationPercent}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-rose-500"
                            style={{ width: `${item.dep.depreciationPercent}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-emerald-700">
                        {formatEGP(item.dep.netBookValue)}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${stMeta.badgeClass}`}
                        >
                          {stMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(item)}
                            title="تعديل"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(item.id)}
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
                              onClick={() => setConfirmDeleteId(item.id)}
                              title="حذف"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل أصل ثابت' : 'إضافة أصل ثابت جديد'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    يتم احتساب الإهلاك الشهري والسنوي والقيمة الدفترية تلقائياً
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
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

              {/* Live Depreciation Preview */}
              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <div className="text-slate-500">الإهلاك الشهري</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {formatEGP(livePreview.monthlyDepreciation)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">مجمع الإهلاك حتى اليوم</div>
                  <div className="font-mono font-bold text-rose-700 mt-0.5">
                    {formatEGP(livePreview.accumulatedDepreciation)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">صافي القيمة الدفترية</div>
                  <div className="font-mono font-bold text-emerald-700 mt-0.5">
                    {formatEGP(livePreview.netBookValue)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم الأصل الثابت *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: جهاز سونار رباعي الأبعاد / وحدة أسنان كاملة"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    التصنيف *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    {Object.entries(CATEGORY_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    كود الأصل (اختياري - ينشأ تلقائياً)
                  </label>
                  <input
                    type="text"
                    value={assetCode}
                    onChange={(e) => setAssetCode(e.target.value)}
                    placeholder="مثال: AST-1001"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تاريخ الشراء *
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تكلفة الشراء (ج.م) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(e.target.value)}
                    placeholder="مثال: 150000"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    القيمة التخريدية (ج.م)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salvageValue}
                    onChange={(e) => setSalvageValue(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    العمر الإنتاجي (بالسنوات) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    required
                    value={usefulLifeYears}
                    onChange={(e) => setUsefulLifeYears(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الموقع / العيادة
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="مثال: الدور الثاني - عيادة النساء"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الحالة
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="ACTIVE">نشط بالخدمة</option>
                    <option value="MAINTENANCE">تحت الصيانة</option>
                    <option value="FULLY_DEPRECIATED">مهلك بالكامل</option>
                    <option value="DISPOSED">مستبعد / مباع</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الرقم التسلسلي (اختياري)
                  </label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="Serial Number"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ملاحظات
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تفاصيل الضمان، المورد، أو الصيانة..."
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none resize-none"
                  />
                </div>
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
                  {saving
                    ? 'جاري الحفظ...'
                    : editingId
                    ? 'حفظ التعديلات'
                    : 'حفظ الأصل الثابت'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
