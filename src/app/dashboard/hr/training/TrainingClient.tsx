'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';

export interface TrainingItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  employeeJobTitle: string;
  title: string;
  provider: string;
  category: string;
  startDate: string;
  endDate: string;
  hours: number;
  cost: number;
  status: string;
  certificateNo: string;
  notes: string;
  createdAt: string;
}

export interface SimpleEmployeeOption {
  id: string;
  fullName: string;
  department: string;
  jobTitle: string;
}

const CATEGORY_META: Record<string, { label: string; badgeClass: string }> = {
  CLINICAL: {
    label: 'طبي وإكلينيكي',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  QUALITY: {
    label: 'جودة ومكافحة عدوى',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ADMIN: {
    label: 'إداري وخدمة عملاء',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  SAFETY: {
    label: 'سلامة مهنية',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  TECH: {
    label: 'تقني وأنظمة',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  PLANNED: {
    label: 'مخطط',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  IN_PROGRESS: {
    label: 'قيد التنفيذ',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  COMPLETED: {
    label: 'مكتمل',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CANCELLED: {
    label: 'ملغى',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function TrainingClient({
  initialItems = [],
  employees = [],
  departments = [],
}: {
  initialItems: TrainingItem[];
  employees: SimpleEmployeeOption[];
  departments: string[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<TrainingItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState('CLINICAL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [hours, setHours] = useState('8');
  const [cost, setCost] = useState('0');
  const [status, setStatus] = useState('PLANNED');
  const [certificateNo, setCertificateNo] = useState('');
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

  const departmentOptions = useMemo(() => {
    const set = new Set<string>(departments.filter(Boolean));
    items.forEach((i) => {
      if (i.employeeDepartment && i.employeeDepartment !== 'غير محدد') {
        set.add(i.employeeDepartment);
      }
    });
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set);
  }, [departments, items, employees]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (deptFilter !== 'ALL' && item.employeeDepartment !== deptFilter) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.employeeName,
          item.employeeDepartment,
          item.title,
          item.provider,
          item.certificateNo,
          item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, deptFilter, categoryFilter, statusFilter]);

  const stats = useMemo(() => {
    let completed = 0;
    let activeOrPlanned = 0;
    let totalHours = 0;
    let totalCost = 0;

    for (const item of filteredItems) {
      if (item.status === 'COMPLETED') completed += 1;
      if (item.status === 'PLANNED' || item.status === 'IN_PROGRESS') {
        activeOrPlanned += 1;
      }
      totalHours += Number(item.hours || 0);
      totalCost += Number(item.cost || 0);
    }

    return {
      total: filteredItems.length,
      completed,
      activeOrPlanned,
      totalHours,
      totalCost,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    deptFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setDeptFilter('ALL');
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingId(null);
    setEmployeeId(employees[0]?.id || '');
    setTitle('');
    setProvider('');
    setCategory('CLINICAL');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
    setHours('8');
    setCost('0');
    setStatus('PLANNED');
    setCertificateNo('');
    setNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: TrainingItem) => {
    setEditingId(item.id);
    setEmployeeId(item.employeeId);
    setTitle(item.title);
    setProvider(item.provider);
    setCategory(item.category);
    setStartDate(item.startDate);
    setEndDate(item.endDate);
    setHours(String(item.hours));
    setCost(String(item.cost));
    setStatus(item.status);
    setCertificateNo(item.certificateNo);
    setNotes(item.notes);
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!employeeId) {
      setModalError('يرجى اختيار الموظف');
      return;
    }
    if (!title.trim()) {
      setModalError('يرجى إدخال اسم الدورة التدريبية');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setModalError('تاريخ النهاية يجب أن يكون بعد أو مساوياً لتاريخ البداية');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/training', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          employeeId,
          title: title.trim(),
          provider: provider.trim(),
          category,
          startDate: startDate || null,
          endDate: endDate || null,
          hours: Number(hours || 0),
          cost: Number(cost || 0),
          status,
          certificateNo: certificateNo.trim(),
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ الدورة التدريبية');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث بيانات الدورة التدريبية بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم تسجيل الدورة التدريبية بنجاح');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkCompleted = async (item: TrainingItem) => {
    setBusyId(item.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/training', {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, status: 'COMPLETED' }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر تحديث الحالة');
        return;
      }
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? data.item : row))
      );
      showFeedback('success', 'تم اعتماد إتمام الدورة التدريبية');
      router.refresh();
    } catch {
      showFeedback('error', 'حدث خطأ أثناء تحديث الحالة');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/hr/training?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف السجل');
        return;
      }
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف السجل التدريبي بنجاح');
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
            <GraduationCap className="w-6 h-6 text-sky-600" />
            التدريب والتطوير
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تخطيط الدورات التدريبية الطبية والإدارية ومتابعة الساعات المعتمدة والشهادات
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          إضافة دورة تدريبية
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
              إجمالي البرامج المسجلة
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            التكلفة: {formatEGP(stats.totalCost)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              دورات مكتملة
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            بنسبة{' '}
            {stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0}%
            إنجاز
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              قيد التنفيذ / مخططة
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {stats.activeOrPlanned}
          </div>
          <div className="mt-1 text-xs text-slate-500">برامج جارية أو قادمة</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي ساعات التدريب
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {stats.totalHours} ساعة
          </div>
          <div className="mt-1 text-xs text-slate-500">ساعات تطوير مهني معتمدة</div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'PLANNED', label: 'مخطط' },
              { id: 'IN_PROGRESS', label: 'قيد التنفيذ' },
              { id: 'COMPLETED', label: 'مكتمل' },
              { id: 'CANCELLED', label: 'ملغى' },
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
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
              placeholder="بحث باسم الموظف، الدورة، الجهة، الشهادة..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل الأقسام</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل التصنيفات التدريبية</option>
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
                <th className="py-3.5 px-4">الموظف والقسم</th>
                <th className="py-3.5 px-4">الدورة والجهة المنفذة</th>
                <th className="py-3.5 px-4">التصنيف</th>
                <th className="py-3.5 px-4">الفترة والساعات</th>
                <th className="py-3.5 px-4">التكلفة</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <GraduationCap className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد برامج تدريبية مطابقة للفلتر الحالي'
                          : 'لا توجد دورات تدريبية مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;إضافة دورة تدريبية&quot; لبدء خطة التدريب
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const catMeta = CATEGORY_META[item.category] || CATEGORY_META.CLINICAL;
                  const statusMeta = STATUS_META[item.status] || STATUS_META.PLANNED;
                  const isBusy = busyId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {item.employeeName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.employeeDepartment}
                          {item.employeeJobTitle ? ` • ${item.employeeJobTitle}` : ''}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-800">{item.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                          {item.provider && <span>{item.provider}</span>}
                          {item.certificateNo && (
                            <span className="font-mono text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded">
                              شهادة: {item.certificateNo}
                            </span>
                          )}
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
                        <div className="font-mono tabular-nums text-slate-700">
                          {item.startDate || '—'}
                          {item.endDate ? ` ← ${item.endDate}` : ''}
                        </div>
                        <div className="text-slate-500 mt-0.5 font-mono tabular-nums">
                          {item.hours} ساعة تدريبية
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-slate-800">
                        {formatEGP(item.cost)}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          {(item.status === 'PLANNED' ||
                            item.status === 'IN_PROGRESS') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkCompleted(item)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              إتمام
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(item)}
                            title="تعديل"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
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
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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
                  <GraduationCap className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل دورة تدريبية' : 'إضافة دورة تدريبية جديدة'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    تسجيل تفاصيل البرنامج التدريبي والساعات والشهادة المعتمدة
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الموظف المستفيد *
                  </label>
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="">اختر الموظف...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName}
                        {emp.department ? ` — ${emp.department}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم الدورة أو البرنامج التدريبي *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: مكافحة العدوى وسلامة المرضى / خدمة عملاء المراكز الطبية"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الجهة التدريبية / المدرب
                  </label>
                  <input
                    type="text"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    placeholder="مثال: هيئة الاعتماد والرقابة الصحية"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    التصنيف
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
                    تاريخ البداية
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تاريخ النهاية
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عدد الساعات
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    التكلفة (ج.م)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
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
                    <option value="PLANNED">مخطط</option>
                    <option value="IN_PROGRESS">قيد التنفيذ</option>
                    <option value="COMPLETED">مكتمل</option>
                    <option value="CANCELLED">ملغى</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    رقم الشهادة (اختياري)
                  </label>
                  <input
                    type="text"
                    value={certificateNo}
                    onChange={(e) => setCertificateNo(e.target.value)}
                    placeholder="مثال: CERT-2026-041"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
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
                    placeholder="أهداف الدورة أو تقييم الاستفادة..."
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
                    : 'حفظ الدورة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
