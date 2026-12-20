'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  DEFAULT_HR_POINTS_CONFIG,
  type EmployeeMonthlyPointsRow,
  type HrPointsConfig,
  type HrPointTransactionItem,
} from '@/lib/hr-points';
import { formatEGP } from '@/lib/safes';
import HrPointsPanel from './HrPointsPanel';

export interface IncentiveItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  employeeJobTitle: string;
  type: string;
  title: string;
  amount: number;
  month: string;
  status: string;
  notes: string;
  createdAt: string;
}

export interface SimpleEmployeeOption {
  id: string;
  fullName: string;
  department: string;
  jobTitle: string;
}

const TYPE_META: Record<
  string,
  { label: string; isPositive: boolean; badgeClass: string }
> = {
  BONUS: {
    label: 'مكافأة تشجيعية',
    isPositive: true,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  ALLOWANCE: {
    label: 'بدل إضافي',
    isPositive: true,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  PENALTY: {
    label: 'جزاء إداري',
    isPositive: false,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  DEDUCTION: {
    label: 'خصم مالي',
    isPositive: false,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  PENDING: {
    label: 'قيد الاعتماد',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  APPROVED: {
    label: 'معتمد',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  APPLIED: {
    label: 'مرحّل للراتب',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function IncentivesClient({
  initialItems = [],
  employees = [],
  departments = [],
  initialPointsData,
}: {
  initialItems: IncentiveItem[];
  employees: SimpleEmployeeOption[];
  departments: string[];
  initialPointsData?: {
    config: HrPointsConfig;
    month: string;
    summary: EmployeeMonthlyPointsRow[];
    transactions: HrPointTransactionItem[];
  };
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'RECORDS' | 'POINTS'>('RECORDS');
  const [items, setItems] = useState<IncentiveItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'POSITIVE' | 'NEGATIVE'>('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [type, setType] = useState('BONUS');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(getCurrentMonth());
  const [status, setStatus] = useState('APPROVED');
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
      const meta = TYPE_META[item.type] || TYPE_META.BONUS;
      if (groupFilter === 'POSITIVE' && !meta.isPositive) return false;
      if (groupFilter === 'NEGATIVE' && meta.isPositive) return false;
      if (deptFilter !== 'ALL' && item.employeeDepartment !== deptFilter) return false;
      if (monthFilter && item.month !== monthFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.employeeName,
          item.employeeDepartment,
          item.title,
          item.notes,
          meta.label,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, groupFilter, deptFilter, monthFilter, statusFilter]);

  const stats = useMemo(() => {
    let totalPositive = 0;
    let totalNegative = 0;
    let pendingCount = 0;
    let pendingAmount = 0;

    for (const item of filteredItems) {
      const meta = TYPE_META[item.type] || TYPE_META.BONUS;
      if (meta.isPositive) {
        totalPositive += Number(item.amount || 0);
      } else {
        totalNegative += Number(item.amount || 0);
      }
      if (item.status === 'PENDING') {
        pendingCount += 1;
        pendingAmount += Number(item.amount || 0);
      }
    }

    return {
      totalPositive,
      totalNegative,
      net: totalPositive - totalNegative,
      pendingCount,
      pendingAmount,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    groupFilter !== 'ALL' ||
    deptFilter !== 'ALL' ||
    Boolean(monthFilter) ||
    statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setGroupFilter('ALL');
    setDeptFilter('ALL');
    setMonthFilter('');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingId(null);
    setEmployeeId(employees[0]?.id || '');
    setType('BONUS');
    setTitle('');
    setAmount('');
    setMonth(monthFilter || getCurrentMonth());
    setStatus('APPROVED');
    setNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: IncentiveItem) => {
    setEditingId(item.id);
    setEmployeeId(item.employeeId);
    setType(item.type);
    setTitle(item.title);
    setAmount(String(item.amount));
    setMonth(item.month);
    setStatus(item.status);
    setNotes(item.notes || '');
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
      setModalError('يرجى إدخال عنوان أو سبب الإجراء');
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setModalError('يرجى إدخال مبلغ صحيح أكبر من صفر');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/incentives', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          employeeId,
          type,
          title: title.trim(),
          amount: parsedAmount,
          month,
          status,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ السجل');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث سجل الحافز/الجزاء بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم تسجيل الحافز/الجزاء بنجاح');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (item: IncentiveItem, nextStatus: string) => {
    setBusyId(item.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/incentives', {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر تحديث الحالة');
        return;
      }
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? data.item : row))
      );
      showFeedback(
        'success',
        nextStatus === 'APPROVED'
          ? 'تم اعتماد السجل بنجاح'
          : 'تم ترحيل السجل لكشف الرواتب'
      );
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
      const res = await fetch(`/api/hr/incentives?id=${encodeURIComponent(id)}`, {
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
      showFeedback('success', 'تم حذف السجل بنجاح');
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
            الحوافز والجزاءات
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            إدارة المكافآت والخصومات الإدارية ونظام النقاط التحفيزي للمهام والفواتير والربط بكشوف الرواتب
          </p>
        </div>

        {activeTab === 'RECORDS' && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            تسجيل حافز أو جزاء
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('RECORDS')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'RECORDS'
              ? 'border-sky-600 text-sky-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4" />
          سجل الحوافز والجزاءات
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('POINTS')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'POINTS'
              ? 'border-sky-600 text-sky-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Coins className="w-4 h-4" />
          نظام النقاط (المهام والفواتير)
        </button>
      </div>

      {activeTab === 'POINTS' ? (
        <HrPointsPanel
          initialConfig={initialPointsData?.config || DEFAULT_HR_POINTS_CONFIG}
          initialMonth={initialPointsData?.month || getCurrentMonth()}
          initialSummary={initialPointsData?.summary || []}
          initialTransactions={initialPointsData?.transactions || []}
          employees={employees}
          onIncentivePosted={() => router.refresh()}
        />
      ) : (
        <>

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
              إجمالي الحوافز والبدلات
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            +{formatEGP(stats.totalPositive)}
          </div>
          <div className="mt-1 text-xs text-slate-500">مكافآت تشجيعية وبدلات</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي الجزاءات والخصومات
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            -{formatEGP(stats.totalNegative)}
          </div>
          <div className="mt-1 text-xs text-slate-500">جزاءات إدارية وخصومات</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              صافي الأثر المالي
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div
            className={`mt-3 text-2xl font-bold font-mono tabular-nums ${
              stats.net >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {stats.net >= 0 ? '+' : ''}
            {formatEGP(stats.net)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            إجمالي {filteredItems.length} سجل مطابق للفلتر
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              بانتظار الاعتماد
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {stats.pendingCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            بقيمة {formatEGP(stats.pendingAmount)}
          </div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'POSITIVE', label: 'الحوافز والبدلات' },
              { id: 'NEGATIVE', label: 'الجزاءات والخصومات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroupFilter(tab.id as any)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  groupFilter === tab.id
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الموظف، البند، الملاحظات..."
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

          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل حالات الاعتماد</option>
            <option value="PENDING">قيد الاعتماد</option>
            <option value="APPROVED">معتمد</option>
            <option value="APPLIED">مرحّل للراتب</option>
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
                <th className="py-3.5 px-4">النوع</th>
                <th className="py-3.5 px-4">البند والسبب</th>
                <th className="py-3.5 px-4">الشهر</th>
                <th className="py-3.5 px-4">القيمة</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <Award className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد سجلات مطابقة لمعايير البحث الحالية'
                          : 'لا توجد حوافز أو جزاءات مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;تسجيل حافز أو جزاء&quot; لإضافة أول سجل
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const typeMeta = TYPE_META[item.type] || TYPE_META.BONUS;
                  const statusMeta = STATUS_META[item.status] || STATUS_META.APPROVED;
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

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-medium text-slate-800">{item.title}</div>
                        {item.notes && (
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {item.notes}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.month}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                        <span
                          className={
                            typeMeta.isPositive ? 'text-emerald-700' : 'text-rose-700'
                          }
                        >
                          {typeMeta.isPositive ? '+' : '-'}
                          {formatEGP(item.amount)}
                        </span>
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
                          {item.status === 'PENDING' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(item, 'APPROVED')}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              اعتماد
                            </button>
                          )}
                          {item.status === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(item, 'APPLIED')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              ترحيل للراتب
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

      {/* Add / Edit Popup Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  {TYPE_META[type]?.isPositive ? (
                    <Award className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-rose-600" />
                  )}
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل سجل حافز أو جزاء' : 'تسجيل حافز أو جزاء جديد'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    يُربط السجل بالموظف والشهر المحدد لمتابعة الاستحقاقات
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
                    الموظف *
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

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نوع الإجراء *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="BONUS">مكافأة تشجيعية (+)</option>
                    <option value="ALLOWANCE">بدل إضافي (+)</option>
                    <option value="PENALTY">جزاء إداري (-)</option>
                    <option value="DEDUCTION">خصم مالي (-)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    القيمة (ج.م) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="مثال: 500"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عنوان / سبب الإجراء *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: مكافأة الالتزام الشهري / خصم تأخير متكرر"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    شهر الاستحقاق *
                  </label>
                  <input
                    type="month"
                    required
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    حالة الاعتماد
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="PENDING">قيد الاعتماد</option>
                    <option value="APPROVED">معتمد</option>
                    <option value="APPLIED">مرحّل للراتب</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ملاحظات إضافية
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تفاصيل إضافية أو رقم القرار الإداري..."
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
                    : 'حفظ السجل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
