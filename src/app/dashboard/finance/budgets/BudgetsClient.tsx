'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Pencil,
  PieChart,
  Plus,
  RotateCcw,
  Search,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';

export interface BudgetItem {
  id: string;
  title: string;
  period: string;
  type: string; // EXPENSE | REVENUE
  categoryId: string;
  categoryName: string;
  specialtyId: string;
  specialtyName: string;
  plannedAmount: number;
  manualActualAmount: number | null;
  status: string;
  notes: string;
  createdAt: string;
}

export interface ActualExpenseRow {
  categoryId: string;
  amount: number;
  date: string;
}

export interface ActualInvoiceRow {
  specialtyId: string;
  totalAmount: number;
  status: string;
  date: string;
}

export interface SimpleOption {
  id: string;
  name: string;
}

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  DRAFT: {
    label: 'مسودة',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  ACTIVE: {
    label: 'نشطة',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CLOSED: {
    label: 'مغلقة',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function BudgetsClient({
  initialItems = [],
  expenseCategories = [],
  specialties = [],
  actualExpenses = [],
  actualInvoices = [],
}: {
  initialItems: BudgetItem[];
  expenseCategories: SimpleOption[];
  specialties: SimpleOption[];
  actualExpenses: ActualExpenseRow[];
  actualInvoices: ActualInvoiceRow[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<BudgetItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [period, setPeriod] = useState(getCurrentMonth());
  const [type, setType] = useState('EXPENSE');
  const [categoryId, setCategoryId] = useState('');
  const [specialtyId, setSpecialtyId] = useState('');
  const [plannedAmount, setPlannedAmount] = useState('');
  const [manualActualAmount, setManualActualAmount] = useState('');
  const [status, setStatus] = useState('ACTIVE');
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

  // Compute live actuals from PostgreSQL expenses & invoices
  const enrichedItems = useMemo(() => {
    return items.map((item) => {
      let computedActual = 0;
      let isAutoLinked = false;

      if (item.manualActualAmount !== null) {
        computedActual = item.manualActualAmount;
      } else if (item.type === 'EXPENSE' && item.categoryId) {
        isAutoLinked = true;
        computedActual = actualExpenses
          .filter(
            (e) =>
              e.categoryId === item.categoryId &&
              e.date.startsWith(item.period)
          )
          .reduce((acc, e) => acc + e.amount, 0);
      } else if (item.type === 'REVENUE' && item.specialtyId) {
        isAutoLinked = true;
        computedActual = actualInvoices
          .filter(
            (i) =>
              i.status !== 'CANCELLED' &&
              i.specialtyId === item.specialtyId &&
              i.date.startsWith(item.period)
          )
          .reduce((acc, i) => acc + i.totalAmount, 0);
      } else if (item.type === 'EXPENSE') {
        computedActual = actualExpenses
          .filter((e) => e.date.startsWith(item.period))
          .reduce((acc, e) => acc + e.amount, 0);
        isAutoLinked = true;
      } else if (item.type === 'REVENUE') {
        computedActual = actualInvoices
          .filter(
            (i) => i.status !== 'CANCELLED' && i.date.startsWith(item.period)
          )
          .reduce((acc, i) => acc + i.totalAmount, 0);
        isAutoLinked = true;
      }

      const pct =
        item.plannedAmount > 0
          ? Math.round((computedActual / item.plannedAmount) * 100)
          : 0;
      const variance =
        item.type === 'EXPENSE'
          ? item.plannedAmount - computedActual // positive = under budget (good)
          : computedActual - item.plannedAmount; // positive = above target (good)
      const isOverrun = item.type === 'EXPENSE' && computedActual > item.plannedAmount;

      return {
        ...item,
        actualAmount: computedActual,
        isAutoLinked,
        pct,
        variance,
        isOverrun,
      };
    });
  }, [items, actualExpenses, actualInvoices]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedItems.filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (periodFilter && !item.period.startsWith(periodFilter)) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.title,
          item.categoryName,
          item.specialtyName,
          item.period,
          item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedItems, searchQuery, typeFilter, periodFilter, statusFilter]);

  const stats = useMemo(() => {
    const revItems = filteredItems.filter((i) => i.type === 'REVENUE');
    const expItems = filteredItems.filter((i) => i.type === 'EXPENSE');

    const plannedRev = revItems.reduce((acc, i) => acc + i.plannedAmount, 0);
    const actualRev = revItems.reduce((acc, i) => acc + i.actualAmount, 0);
    const plannedExp = expItems.reduce((acc, i) => acc + i.plannedAmount, 0);
    const actualExp = expItems.reduce((acc, i) => acc + i.actualAmount, 0);
    const overrunCount = expItems.filter((i) => i.isOverrun).length;

    return {
      plannedRev,
      actualRev,
      plannedExp,
      actualExp,
      overrunCount,
      plannedNet: plannedRev - plannedExp,
      actualNet: actualRev - actualExp,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    typeFilter !== 'ALL' ||
    Boolean(periodFilter) ||
    statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('ALL');
    setPeriodFilter('');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setPeriod(periodFilter || getCurrentMonth());
    setType('EXPENSE');
    setCategoryId('');
    setSpecialtyId('');
    setPlannedAmount('');
    setManualActualAmount('');
    setStatus('ACTIVE');
    setNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: BudgetItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setPeriod(item.period);
    setType(item.type);
    setCategoryId(item.categoryId);
    setSpecialtyId(item.specialtyId);
    setPlannedAmount(String(item.plannedAmount));
    setManualActualAmount(
      item.manualActualAmount !== null ? String(item.manualActualAmount) : ''
    );
    setStatus(item.status);
    setNotes(item.notes);
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!title.trim()) {
      setModalError('يرجى إدخال عنوان بند الميزانية');
      return;
    }
    const planned = Number(plannedAmount);
    if (!Number.isFinite(planned) || planned <= 0) {
      setModalError('يرجى إدخال قيمة مخططة صحيحة أكبر من صفر');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/budgets', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          title: title.trim(),
          period: period.trim(),
          type,
          categoryId: type === 'EXPENSE' ? categoryId || null : null,
          specialtyId: type === 'REVENUE' ? specialtyId || null : null,
          plannedAmount: planned,
          manualActualAmount:
            manualActualAmount.trim() !== '' ? Number(manualActualAmount) : null,
          status,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ بند الميزانية');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث بند الميزانية بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم إضافة بند الميزانية وربطه بالبيانات الحية');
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
        `/api/finance/budgets?id=${encodeURIComponent(id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف البند');
        return;
      }
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف بند الميزانية بنجاح');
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
            <PieChart className="w-6 h-6 text-sky-600" />
            الميزانيات التقديرية
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تخطيط ميزانيات الإيرادات والمصروفات ومقارنتها تلقائياً بالتحصيل والإنفاق الفعلي
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          إضافة بند ميزانية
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
              ميزانية الإيرادات (مخطط)
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {formatEGP(stats.plannedRev)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            الفعلي: {formatEGP(stats.actualRev)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              ميزانية المصروفات (مخطط)
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatEGP(stats.plannedExp)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            المنصرف فعلياً: {formatEGP(stats.actualExp)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              الفائض المخطط مقابل الفعلي
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Target className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-3 text-2xl font-bold font-mono tabular-nums ${
              stats.actualNet >= 0 ? 'text-sky-700' : 'text-rose-700'
            }`}
          >
            {formatEGP(stats.actualNet)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            المخطط: {formatEGP(stats.plannedNet)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              بنود متجاوزة للميزانية
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-3 text-2xl font-bold font-mono tabular-nums ${
              stats.overrunCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {stats.overrunCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.overrunCount > 0 ? 'تتطلب مراجعة وضبط إنفاق' : 'جميع البنود ضمن الحد'}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'EXPENSE', label: 'ميزانية مصروفات' },
              { id: 'REVENUE', label: 'ميزانية إيرادات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  typeFilter === tab.id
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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم البند، الفئة، التخصص..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <input
            type="month"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل الحالات</option>
            <option value="ACTIVE">نشطة</option>
            <option value="DRAFT">مسودة</option>
            <option value="CLOSED">مغلقة</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">بند الميزانية</th>
                <th className="py-3.5 px-4">النوع والفترة</th>
                <th className="py-3.5 px-4">المخطط</th>
                <th className="py-3.5 px-4">الفعلي</th>
                <th className="py-3.5 px-4">نسبة التنفيذ</th>
                <th className="py-3.5 px-4">الانحراف / المتبقي</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <PieChart className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد بنود ميزانية مطابقة للفلتر الحالي'
                          : 'لا توجد ميزانيات تقديرية مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;إضافة بند ميزانية&quot; لتحديد أهداف الإيرادات وسقوف المصروفات
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const stMeta = STATUS_META[item.status] || STATUS_META.ACTIVE;
                  const isBusy = busyId === item.id;
                  const barColor =
                    item.type === 'EXPENSE'
                      ? item.pct > 100
                        ? 'bg-rose-500'
                        : item.pct >= 80
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                      : item.pct >= 100
                      ? 'bg-emerald-500'
                      : 'bg-sky-500';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.categoryName
                            ? `مربوط ببند مصروف: ${item.categoryName}`
                            : item.specialtyName
                            ? `مربوط بتخصص: ${item.specialtyName}`
                            : item.manualActualAmount !== null
                            ? 'تقييم فعلي يدوي'
                            : 'مربوط بالإجمالي للفترة'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-semibold ${
                            item.type === 'REVENUE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {item.type === 'REVENUE' ? 'إيرادات' : 'مصروفات'}
                        </span>
                        <div className="font-mono text-slate-600 mt-1">
                          {item.period}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        {formatEGP(item.plannedAmount)}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-800">
                        {formatEGP(item.actualAmount)}
                      </td>

                      <td className="py-3.5 px-4 min-w-36">
                        <div className="flex items-center justify-between text-xs font-mono font-bold mb-1">
                          <span
                            className={
                              item.isOverrun ? 'text-rose-700' : 'text-slate-700'
                            }
                          >
                            {item.pct}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${Math.min(100, item.pct)}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                        <span
                          className={
                            item.variance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }
                        >
                          {item.variance >= 0 ? '+' : ''}
                          {formatEGP(item.variance)}
                        </span>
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
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <PieChart className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل بند ميزانية' : 'إضافة بند ميزانية تقديرية'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    يمكن ربط البند بتصنيف مصروف أو تخصص طبي لحساب التنفيذ الفعلي تلقائياً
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عنوان بند الميزانية *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: سقف مصروفات المستلزمات / مستهدف إيرادات الأسنان"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نوع الميزانية *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="EXPENSE">ميزانية مصروفات (سقف إنفاق)</option>
                    <option value="REVENUE">ميزانية إيرادات (مستهدف مبيعات)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الفترة (شهر YYYY-MM) *
                  </label>
                  <input
                    type="month"
                    required
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                {type === 'EXPENSE' ? (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ربط ببند مصروفات (اختياري - للحساب التلقائي)
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                    >
                      <option value="">إجمالي المصروفات في الفترة</option>
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ربط بتخصص طبي (اختياري - للحساب التلقائي)
                    </label>
                    <select
                      value={specialtyId}
                      onChange={(e) => setSpecialtyId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                    >
                      <option value="">إجمالي الإيرادات في الفترة</option>
                      {specialties.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    المبلغ المخطط (ج.م) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={plannedAmount}
                    onChange={(e) => setPlannedAmount(e.target.value)}
                    placeholder="مثال: 50000"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    مبلغ فعلي يدوي (اتركه فارغاً للتلقائي)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={manualActualAmount}
                    onChange={(e) => setManualActualAmount(e.target.value)}
                    placeholder="تلقائي من الحسابات"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الحالة
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="ACTIVE">نشطة</option>
                    <option value="DRAFT">مسودة</option>
                    <option value="CLOSED">مغلقة</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ملاحظات
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تفاصيل أو افتراضات الميزانية..."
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
                    : 'حفظ البند'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
