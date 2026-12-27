'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Target,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface PerformanceItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment: string;
  employeeJobTitle: string;
  period: string;
  attendanceScore: number;
  qualityScore: number;
  productivityScore: number;
  teamworkScore: number;
  overallScore: number;
  grade: string;
  goals: string;
  reviewerNotes: string;
  createdAt: string;
}

export interface SimpleEmployeeOption {
  id: string;
  fullName: string;
  department: string;
  jobTitle: string;
}

const GRADE_META: Record<
  string,
  { label: string; badgeClass: string; barClass: string }
> = {
  EXCELLENT: {
    label: 'ممتاز',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barClass: 'bg-emerald-500',
  },
  VERY_GOOD: {
    label: 'جيد جداً',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    barClass: 'bg-sky-500',
  },
  GOOD: {
    label: 'جيد',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    barClass: 'bg-amber-500',
  },
  NEEDS_IMPROVEMENT: {
    label: 'يحتاج تطوير',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    barClass: 'bg-rose-500',
  },
};

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function previewGrade(score: number): string {
  if (score >= 90) return 'EXCELLENT';
  if (score >= 80) return 'VERY_GOOD';
  if (score >= 65) return 'GOOD';
  return 'NEEDS_IMPROVEMENT';
}

export interface EmployeePeriodPointsSummary {
  totalPoints: number;
  jobDutyPoints: number;
  dailyTaskPoints: number;
  invoicePoints: number;
  appointmentPoints?: number;
  managerConfirmationPoints?: number;
  estimatedAmountEgp: number;
}

export default function PerformanceClient({
  initialItems = [],
  employees = [],
  departments = [],
  pointsByEmployeePeriod = {},
  pointValueEgp = 1,
}: {
  initialItems: PerformanceItem[];
  employees: SimpleEmployeeOption[];
  departments: string[];
  pointsByEmployeePeriod?: Record<string, EmployeePeriodPointsSummary>;
  pointValueEgp?: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<PerformanceItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState(employees[0]?.id || '');
  const [period, setPeriod] = useState(getCurrentMonth());
  const [attendanceScore, setAttendanceScore] = useState('90');
  const [qualityScore, setQualityScore] = useState('85');
  const [productivityScore, setProductivityScore] = useState('85');
  const [teamworkScore, setTeamworkScore] = useState('90');
  const [goals, setGoals] = useState('');
  const [reviewerNotes, setReviewerNotes] = useState('');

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
      if (periodFilter && item.period !== periodFilter) return false;
      if (gradeFilter !== 'ALL' && item.grade !== gradeFilter) return false;
      if (q) {
        const hay = [
          item.employeeName,
          item.employeeDepartment,
          item.goals,
          item.reviewerNotes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, deptFilter, periodFilter, gradeFilter]);

  const stats = useMemo(() => {
    const total = filteredItems.length;
    const avgOverall =
      total > 0
        ? Math.round(
            (filteredItems.reduce((acc, r) => acc + Number(r.overallScore || 0), 0) /
              total) *
              10
          ) / 10
        : 0;
    const excellentCount = filteredItems.filter((r) => r.grade === 'EXCELLENT').length;
    const needsImprovementCount = filteredItems.filter(
      (r) => r.grade === 'NEEDS_IMPROVEMENT'
    ).length;

    return {
      total,
      avgOverall,
      excellentCount,
      needsImprovementCount,
    };
  }, [filteredItems]);

  const livePreviewScore = useMemo(() => {
    const a = Math.min(100, Math.max(0, Number(attendanceScore) || 0));
    const q = Math.min(100, Math.max(0, Number(qualityScore) || 0));
    const p = Math.min(100, Math.max(0, Number(productivityScore) || 0));
    const t = Math.min(100, Math.max(0, Number(teamworkScore) || 0));
    return Math.round(((a + q + p + t) / 4) * 10) / 10;
  }, [attendanceScore, qualityScore, productivityScore, teamworkScore]);

  const livePreviewGradeMeta = GRADE_META[previewGrade(livePreviewScore)];
  const modalEmployeePoints = employeeId && period
    ? pointsByEmployeePeriod[`${employeeId}::${period}`] || null
    : null;

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    deptFilter !== 'ALL' ||
    Boolean(periodFilter) ||
    gradeFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setDeptFilter('ALL');
    setPeriodFilter('');
    setGradeFilter('ALL');
  };

  const openCreateModal = () => {
    setEditingId(null);
    setEmployeeId(employees[0]?.id || '');
    setPeriod(periodFilter || getCurrentMonth());
    setAttendanceScore('90');
    setQualityScore('85');
    setProductivityScore('85');
    setTeamworkScore('90');
    setGoals('');
    setReviewerNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: PerformanceItem) => {
    setEditingId(item.id);
    setEmployeeId(item.employeeId);
    setPeriod(item.period);
    setAttendanceScore(String(item.attendanceScore));
    setQualityScore(String(item.qualityScore));
    setProductivityScore(String(item.productivityScore));
    setTeamworkScore(String(item.teamworkScore));
    setGoals(item.goals);
    setReviewerNotes(item.reviewerNotes);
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

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/performance', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          employeeId,
          period,
          attendanceScore: Number(attendanceScore),
          qualityScore: Number(qualityScore),
          productivityScore: Number(productivityScore),
          teamworkScore: Number(teamworkScore),
          goals: goals.trim(),
          reviewerNotes: reviewerNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ تقييم الأداء');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث تقييم الأداء بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم تسجيل تقييم الأداء بنجاح');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/hr/performance?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف التقييم');
        return;
      }
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف تقييم الأداء بنجاح');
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
            <Activity className="w-6 h-6 text-sky-600" />
            معدلات الأداء (KPIs)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            قياس مؤشرات الأداء الشهرية للموظفين وفق الحضور، جودة العمل، الإنتاجية، والعمل الجماعي
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          تسجيل تقييم أداء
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
              متوسط الأداء العام
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.avgOverall}%
          </div>
          <div className="mt-1 text-xs text-slate-500">
            متوسط التقييمات المطابقة للفلتر
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              تقدير ممتاز (90%+)
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.excellentCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            أداء متميز ومستحق للتحفيز
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي التقييمات
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ClipboardCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">تقييمات موثقة في السجل</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              يحتاجون خطة تطوير
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Target className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {stats.needsImprovementCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">تقييم أقل من 65%</div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'EXCELLENT', label: 'ممتاز' },
              { id: 'VERY_GOOD', label: 'جيد جداً' },
              { id: 'GOOD', label: 'جيد' },
              { id: 'NEEDS_IMPROVEMENT', label: 'يحتاج تطوير' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGradeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  gradeFilter === tab.id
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
              placeholder="بحث باسم الموظف، القسم، الأهداف..."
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
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">الموظف والقسم</th>
                <th className="py-3.5 px-4">الفترة</th>
                <th className="py-3.5 px-4">الحضور</th>
                <th className="py-3.5 px-4">الجودة</th>
                <th className="py-3.5 px-4">الإنتاجية</th>
                <th className="py-3.5 px-4">العمل الجماعي</th>
                <th className="py-3.5 px-4">المعدل العام</th>
                <th className="py-3.5 px-4">التقدير</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <Activity className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد تقييمات مطابقة للفلتر الحالي'
                          : 'لا توجد تقييمات أداء مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;تسجيل تقييم أداء&quot; لتقييم أداء فريق العمل
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const gradeMeta = GRADE_META[item.grade] || GRADE_META.GOOD;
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
                        {item.goals && (
                          <div className="text-xs text-slate-500 mt-1 max-w-xs truncate">
                            الهدف: {item.goals}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.period}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.attendanceScore}%
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.qualityScore}%
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        <div>{item.productivityScore}%</div>
                        {pointsByEmployeePeriod[
                          `${item.employeeId}::${item.period}`
                        ] && (
                          <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                            {
                              pointsByEmployeePeriod[
                                `${item.employeeId}::${item.period}`
                              ].totalPoints
                            }{' '}
                            نقطة
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                        {item.teamworkScore}%
                      </td>

                      <td className="py-3.5 px-4 min-w-36">
                        <div className="flex items-center justify-between text-xs font-mono font-bold text-slate-800 mb-1">
                          <span>{item.overallScore}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${gradeMeta.barClass}`}
                            style={{ width: `${Math.min(100, item.overallScore)}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${gradeMeta.badgeClass}`}
                        >
                          {gradeMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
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
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Activity className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل تقييم الأداء' : 'تسجيل تقييم أداء شهري'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    يُحسب المعدل العام والتقدير تلقائياً من مؤشرات الأداء الأربعة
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

              {/* Live Score Preview */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-500">
                    المعدل العام المحتسب
                  </div>
                  <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {livePreviewScore}%
                  </div>
                </div>
                <span
                  className={`inline-flex items-center px-3 py-1.5 rounded-xl border text-xs font-bold ${livePreviewGradeMeta.badgeClass}`}
                >
                  التقدير: {livePreviewGradeMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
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
                    فترة التقييم (الشهر) *
                  </label>
                  <input
                    type="month"
                    required
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                {modalEmployeePoints && (
                  <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      مؤشر نقاط الموظف خلال {period}:{' '}
                      <span className="font-mono tabular-nums">
                        {modalEmployeePoints.totalPoints} نقطة
                      </span>{' '}
                      (ما يعادل{' '}
                      <span className="font-mono tabular-nums">
                        {modalEmployeePoints.estimatedAmountEgp} ج.م
                      </span>{' '}
                      بسعر {pointValueEgp} ج.م/نقطة)
                    </span>
                    <span className="text-[11px] text-emerald-800 font-mono tabular-nums">
                      وظيفية: {modalEmployeePoints.jobDutyPoints} · يومية:{' '}
                      {modalEmployeePoints.dailyTaskPoints} · فواتير:{' '}
                      {modalEmployeePoints.invoicePoints}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الالتزام والحضور (0 - 100) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    required
                    value={attendanceScore}
                    onChange={(e) => setAttendanceScore(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    جودة العمل والدقة (0 - 100) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    required
                    value={qualityScore}
                    onChange={(e) => setQualityScore(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الإنتاجية وسرعة الإنجاز (0 - 100) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    required
                    value={productivityScore}
                    onChange={(e) => setProductivityScore(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    العمل الجماعي والتواصل (0 - 100) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    required
                    value={teamworkScore}
                    onChange={(e) => setTeamworkScore(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الأهداف المستهدفة للفترة القادمة
                  </label>
                  <input
                    type="text"
                    value={goals}
                    onChange={(e) => setGoals(e.target.value)}
                    placeholder="مثال: تقليل وقت انتظار المرضى بنسبة 15%"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ملاحظات المشرف / المقيّم
                  </label>
                  <textarea
                    rows={2}
                    value={reviewerNotes}
                    onChange={(e) => setReviewerNotes(e.target.value)}
                    placeholder="نقاط القوة وتوصيات التطوير المهني..."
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
                    : 'حفظ التقييم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
