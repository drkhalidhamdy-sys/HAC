'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Filter,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import EmployeeSearchSelect from '@/components/EmployeeSearchSelect';
import {
  HR_TASK_PRIORITY_LABELS,
  HR_TASK_STATUS_LABELS,
  HR_TASK_TARGET_LABELS,
  normalizeDepartmentMatch,
  todayYmd,
  type HrDailyTaskDepartment,
  type HrDailyTaskEmployee,
  type HrDailyTaskRecord,
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from '@/lib/hr-daily-tasks';

interface HrDailyTasksClientProps {
  initialTasks: HrDailyTaskRecord[];
  initialDepartments: HrDailyTaskDepartment[];
  initialEmployees: HrDailyTaskEmployee[];
}

interface TaskFormState {
  id: string | null;
  title: string;
  description: string;
  targetType: HrTaskTargetType;
  assignedToId: string;
  directManagerId: string;
  departmentId: string;
  priority: HrTaskPriority;
  status: HrTaskStatus;
  points: string;
  taskDate: string;
  dueTime: string;
}

function createEmptyForm(
  defaultDeptId: string,
  defaultEmpId: string
): TaskFormState {
  return {
    id: null,
    title: '',
    description: '',
    targetType: 'EMPLOYEE',
    assignedToId: defaultEmpId,
    directManagerId: '',
    departmentId: defaultDeptId,
    priority: 'MEDIUM',
    status: 'PENDING',
    points: '5',
    taskDate: todayYmd(),
    dueTime: '',
  };
}

export default function HrDailyTasksClient({
  initialTasks,
  initialDepartments,
  initialEmployees,
}: HrDailyTasksClientProps) {
  const [tasks, setTasks] = useState<HrDailyTaskRecord[]>(initialTasks);
  const [departments, setDepartments] =
    useState<HrDailyTaskDepartment[]>(initialDepartments);
  const [employees, setEmployees] =
    useState<HrDailyTaskEmployee[]>(initialEmployees);

  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | HrTaskStatus>('ALL');
  const [targetFilter, setTargetFilter] = useState<'ALL' | HrTaskTargetType>(
    'ALL'
  );
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | HrTaskPriority>(
    'ALL'
  );
  const [dateScope, setDateScope] = useState<'ALL' | 'TODAY' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState(todayYmd());

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDeptFilter, setModalDeptFilter] = useState('ALL');
  const [form, setForm] = useState<TaskFormState>(() =>
    createEmptyForm(
      initialDepartments[0]?.id || '',
      initialEmployees[0]?.id || ''
    )
  );

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<HrDailyTaskRecord | null>(
    null
  );

  const today = useMemo(() => todayYmd(), []);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/daily-tasks', { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تحديث قائمة المهام اليومية',
        });
        return;
      }
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      if (Array.isArray(data.departments)) setDepartments(data.departments);
      if (Array.isArray(data.employees)) setEmployees(data.employees);
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const employeeCountsByDeptName = useMemo(() => {
    const map = new Map<string, number>();
    for (const emp of employees) {
      const key = normalizeDepartmentMatch(emp.department);
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [employees]);

  const modalFilteredEmployees = useMemo(() => {
    if (modalDeptFilter === 'ALL') return employees;
    const selectedDept = departments.find((d) => d.id === modalDeptFilter);
    if (!selectedDept) return employees;
    const targetNorm = normalizeDepartmentMatch(selectedDept.name);
    const matching = employees.filter(
      (e) => normalizeDepartmentMatch(e.department) === targetNorm
    );
    return matching.length > 0 ? matching : employees;
  }, [departments, employees, modalDeptFilter]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const selectedDeptObj =
      departmentFilter !== 'ALL'
        ? departments.find((d) => d.id === departmentFilter)
        : null;
    const selectedDeptNorm = selectedDeptObj
      ? normalizeDepartmentMatch(selectedDeptObj.name)
      : '';

    return tasks.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (targetFilter !== 'ALL' && t.targetType !== targetFilter) return false;
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter)
        return false;
      if (dateScope === 'TODAY' && t.taskDate !== today) return false;
      if (dateScope === 'CUSTOM' && customDate && t.taskDate !== customDate)
        return false;
      if (employeeFilter !== 'ALL' && t.assignedToId !== employeeFilter)
        return false;
      if (selectedDeptObj) {
        const matchesId = t.departmentId === selectedDeptObj.id;
        const matchesName =
          normalizeDepartmentMatch(t.departmentName) === selectedDeptNorm;
        if (!matchesId && !matchesName) return false;
      }
      if (q) {
        const hay = [
          t.title,
          t.description,
          t.assignedToName,
          t.directManagerName,
          t.departmentName,
          t.createdByName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    tasks,
    searchQuery,
    statusFilter,
    targetFilter,
    priorityFilter,
    dateScope,
    customDate,
    today,
    employeeFilter,
    departmentFilter,
    departments,
  ]);

  const metrics = useMemo(() => {
    const total = filteredTasks.length;
    const open = filteredTasks.filter(
      (t) =>
        t.status === 'PENDING' ||
        t.status === 'IN_PROGRESS' ||
        t.status === 'PENDING_MANAGER_CONFIRMATION'
    ).length;
    const completed = filteredTasks.filter(
      (t) => t.status === 'COMPLETED'
    ).length;
    const urgent = filteredTasks.filter(
      (t) =>
        (t.priority === 'URGENT' || t.priority === 'HIGH') &&
        t.status !== 'COMPLETED' &&
        t.status !== 'CANCELLED'
    ).length;
    return { total, open, completed, urgent };
  }, [filteredTasks]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    targetFilter !== 'ALL' ||
    departmentFilter !== 'ALL' ||
    employeeFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    dateScope !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setTargetFilter('ALL');
    setDepartmentFilter('ALL');
    setEmployeeFilter('ALL');
    setPriorityFilter('ALL');
    setDateScope('ALL');
  };

  const openCreateModal = () => {
    setModalDeptFilter('ALL');
    setForm(createEmptyForm(departments[0]?.id || '', employees[0]?.id || ''));
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (task: HrDailyTaskRecord) => {
    setModalDeptFilter('ALL');
    setForm({
      id: task.id,
      title: task.title,
      description: task.description,
      targetType: task.targetType,
      assignedToId: task.assignedToId || employees[0]?.id || '',
      directManagerId: task.directManagerId || '',
      departmentId: task.departmentId || departments[0]?.id || '',
      priority: task.priority,
      status: task.status,
      points: String(task.points ?? 0),
      taskDate: task.taskDate || todayYmd(),
      dueTime: task.dueTime || '',
    });
    setFeedback(null);
    setModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFeedback({ type: 'error', text: 'يرجى إدخال عنوان المهمة' });
      return;
    }
    if (form.targetType === 'EMPLOYEE' && !form.assignedToId) {
      setFeedback({ type: 'error', text: 'يرجى اختيار الموظف المكلف بالمهمة' });
      return;
    }
    if (form.targetType === 'DEPARTMENT' && !form.departmentId) {
      setFeedback({ type: 'error', text: 'يرجى اختيار القسم المكلف بالمهمة' });
      return;
    }
    if (!form.directManagerId) {
      setFeedback({
        type: 'error',
        text: 'اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/hr/daily-tasks', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id, status: form.status } : {}),
          title: form.title.trim(),
          description: form.description.trim(),
          targetType: form.targetType,
          assignedToId:
            form.targetType === 'EMPLOYEE' ? form.assignedToId : '',
          directManagerId: form.directManagerId,
          departmentId:
            form.targetType === 'DEPARTMENT' ? form.departmentId : '',
          priority: form.priority,
          points: Math.max(0, Number(form.points) || 0),
          taskDate: form.taskDate,
          dueTime: form.dueTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ المهمة اليومية',
        });
        return;
      }
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      if (Array.isArray(data.departments)) setDepartments(data.departments);
      if (Array.isArray(data.employees)) setEmployees(data.employees);
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: isEdit
          ? 'تم تحديث بيانات المهمة اليومية بنجاح'
          : 'تم تكليف المهمة اليومية وإظهارها للمكلفين بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSaving(false);
    }
  };

  const updateTaskStatus = async (taskId: string, status: HrTaskStatus) => {
    setBusyTaskId(taskId);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/daily-tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: taskId,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر تحديث حالة المهمة',
        });
        return;
      }
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      setFeedback({
        type: 'success',
        text:
          status === 'COMPLETED'
            ? 'تم اعتماد وتأكيد تنفيذ المهمة اليومية بنجاح'
            : 'تم تحديث حالة المهمة بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء التحديث' });
    } finally {
      setBusyTaskId(null);
    }
  };

  const confirmDeleteTask = async () => {
    if (!deleteTarget) return;
    setBusyTaskId(deleteTarget.id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/daily-tasks?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حذف المهمة',
        });
        return;
      }
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف المهمة اليومية بنجاح' });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الحذف' });
    } finally {
      setBusyTaskId(null);
    }
  };

  const priorityTextClass = (p: HrTaskPriority) => {
    if (p === 'URGENT') return 'text-rose-600 font-bold';
    if (p === 'HIGH') return 'text-amber-700 font-bold';
    if (p === 'MEDIUM') return 'text-[#0284c7] font-semibold';
    return 'text-slate-500 font-medium';
  };

  const statusTextClass = (s: HrTaskStatus) => {
    if (s === 'COMPLETED') return 'text-emerald-700 font-bold';
    if (s === 'PENDING_MANAGER_CONFIRMATION') return 'text-amber-700 font-bold';
    if (s === 'IN_PROGRESS') return 'text-[#0284c7] font-bold';
    if (s === 'CANCELLED') return 'text-slate-400 font-semibold';
    return 'text-slate-600 font-bold';
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-2">
            <span>الموارد البشرية</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-800 font-semibold">المهام اليومية</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-[#0284c7]" />
            <span>المهام اليومية الخاصة (تكليف موظف أو قسم)</span>
          </h1>
          <p className="text-sm text-slate-500">
            إسناد مهام يومية مخصوصة لموظف محدد أو لقسم كامل بشكل منفصل عن المهام الوظيفية الثابتة، مع ظهورها تلقائياً في مساحة الموظف.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/dashboard/hr/job-duties"
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0"
          >
            المهام الوظيفية الثابتة
          </Link>
          <button
            type="button"
            onClick={refreshData}
            disabled={refreshing}
            className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            تكليف مهمة جديدة
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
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
            className="text-current opacity-70 hover:opacity-100"
            aria-label="إغلاق الرسالة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-100">
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            إجمالي التكليفات المعروضة
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1">
            {metrics.total}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            مفتوحة (بانتظار / قيد التنفيذ)
          </div>
          <div className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1">
            {metrics.open}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">مهام مكتملة</div>
          <div className="text-2xl font-black text-emerald-600 font-mono tabular-nums mt-1">
            {metrics.completed}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            مهام عاجلة أو مرتفعة الأولوية
          </div>
          <div className="text-2xl font-black text-rose-600 font-mono tabular-nums mt-1">
            {metrics.urgent}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Status segmented tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'ALL', label: 'الكل' },
                { id: 'PENDING', label: 'بانتظار التنفيذ' },
                { id: 'IN_PROGRESS', label: 'قيد التنفيذ' },
                { id: 'PENDING_MANAGER_CONFIRMATION', label: 'بانتظار تأكيد المدير' },
                { id: 'COMPLETED', label: 'مكتملة ومؤكدة' },
                { id: 'CANCELLED', label: 'ملغاة' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Date scope buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'ALL', label: 'كل التواريخ' },
                  { id: 'TODAY', label: 'مهام اليوم' },
                  { id: 'CUSTOM', label: 'تاريخ محدد' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDateScope(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    dateScope === item.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {dateScope === 'CUSTOM' && (
              <input
                type="date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
              />
            )}
          </div>
        </div>

        {/* Search & Dropdown Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بعنوان المهمة، الموظف، أو القسم..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 outline-none focus:border-[#0284c7]"
            />
          </div>

          <select
            value={targetFilter}
            onChange={(e) =>
              setTargetFilter(e.target.value as 'ALL' | HrTaskTargetType)
            }
            aria-label="تصفية حسب نوع التكليف"
            className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">كل التكليفات (موظف / قسم)</option>
            <option value="EMPLOYEE">تكليف لموظف محدد</option>
            <option value="DEPARTMENT">تكليف لقسم كامل</option>
          </select>

          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="تصفية حسب القسم"
            className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الأقسام</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            aria-label="تصفية حسب الموظف"
            className="border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الموظفين</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'ALL' | HrTaskPriority)
              }
              aria-label="تصفية حسب الأولوية"
              className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-700 outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">كل الأولويات</option>
              <option value="URGENT">عاجل جداً</option>
              <option value="HIGH">مرتفع</option>
              <option value="MEDIUM">متوسط</option>
              <option value="LOW">عادي</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                title="مسح جميع الفلاتر"
                className="px-2.5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold shrink-0"
              >
                <Filter className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tasks List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900">
            سجل المهام اليومية الخاصة
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {filteredTasks.length} مهمة
          </span>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ClipboardCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              {tasks.length === 0
                ? 'لا توجد مهام يومية خاصة مسجلة حتى الآن'
                : 'لا توجد مهام مطابقة للفلاتر المختارة'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              استخدم زر تكليف مهمة جديدة لإسناد مهمة يومية مخصوصة إلى موظف بعينه أو إلى قسم كامل، وستظهر مباشرة للمكلفين لمتابعة التنفيذ.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-4 py-2 rounded-xl text-xs font-bold"
                >
                  إعادة ضبط الفلاتر
                </button>
              )}
              <button
                type="button"
                onClick={openCreateModal}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                تكليف مهمة جديدة
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTasks.map((task) => {
              const isBusy = busyTaskId === task.id;
              const isCompleted = task.status === 'COMPLETED';
              const isCancelled = task.status === 'CANCELLED';

              return (
                <div
                  key={task.id}
                  className="px-6 py-4 hover:bg-slate-50/70 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    {/* Clean unboxed metadata row */}
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-bold text-slate-800 inline-flex items-center gap-1">
                        {task.targetType === 'DEPARTMENT' ? (
                          <Building2 className="w-3.5 h-3.5 text-[#0284c7]" />
                        ) : (
                          <User className="w-3.5 h-3.5 text-[#0284c7]" />
                        )}
                        {task.targetType === 'DEPARTMENT'
                          ? `قسم كامل: ${task.departmentName || 'غير محدد'}`
                          : `موظف: ${task.assignedToName || 'غير محدد'}`}
                      </span>
                      {task.targetType === 'EMPLOYEE' && task.departmentName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{task.departmentName}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        {task.taskDate}
                      </span>
                      {task.dueTime && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {task.dueTime}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className={priorityTextClass(task.priority)}>
                        الأولوية: {HR_TASK_PRIORITY_LABELS[task.priority]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={statusTextClass(task.status)}>
                        {HR_TASK_STATUS_LABELS[task.status]}
                      </span>
                      {Number(task.points || 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold font-mono tabular-nums text-emerald-700">
                            +{task.points} نقطة
                          </span>
                        </>
                      )}
                    </div>

                    {/* Primary task title */}
                    <div
                      className={`text-sm font-bold ${
                        isCompleted || isCancelled
                          ? 'line-through text-slate-400'
                          : 'text-slate-900'
                      }`}
                    >
                      {task.title}
                    </div>

                    {task.description && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {task.description}
                      </p>
                    )}

                    {/* Attribution & direct manager */}
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                      {task.taskKind === 'MANAGER_CONFIRMATION' && (
                        <span className="font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          مهمة تأكيد تلقائية للمدير المباشر
                        </span>
                      )}
                      {task.directManagerName && (
                        <span className="font-bold text-teal-700 inline-flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5" />
                          المدير المباشر: {task.directManagerName}
                        </span>
                      )}
                      {task.createdByName && (
                        <>
                          {task.directManagerName && <span aria-hidden="true">·</span>}
                          <span>المُكلِّف: {task.createdByName}</span>
                        </>
                      )}
                      {task.status === 'PENDING_MANAGER_CONFIRMATION' &&
                        task.completedByName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-bold">
                              نفّذها: {task.completedByName} (في انتظار تأكيد المدير المباشر)
                            </span>
                          </>
                        )}
                      {task.status === 'COMPLETED' && task.confirmedByName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-bold">
                            تم التأكيد بواسطة: {task.confirmedByName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {task.status === 'PENDING' &&
                      task.taskKind !== 'MANAGER_CONFIRMATION' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateTaskStatus(task.id, 'IN_PROGRESS')}
                          className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 text-[#0284c7]" />
                          بدء التنفيذ
                        </button>
                      )}

                    {!isCompleted && !isCancelled && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateTaskStatus(task.id, 'COMPLETED')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {task.status === 'PENDING_MANAGER_CONFIRMATION'
                          ? 'تأكيد واعتماد التنفيذ'
                          : 'إتمام المهمة'}
                      </button>
                    )}

                    {(isCompleted || isCancelled) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updateTaskStatus(task.id, 'PENDING')}
                        className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        إعادة فتح
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(task)}
                      title="تعديل المهمة"
                      className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-[#0284c7] hover:border-sky-200 bg-white transition"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(task)}
                      title="حذف المهمة"
                      className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 bg-white transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Task Popup Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {form.id ? 'تعديل مهمة يومية خاصة' : 'تكليف مهمة يومية خاصة'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر توجيه المهمة لموظف محدد أو لقسم كامل وستصل فوراً إلى قائمة المهام.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="إغلاق النافذة"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4">
              {/* Target Type Toggle */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  نطاق التكليف *
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      { id: 'EMPLOYEE', label: HR_TASK_TARGET_LABELS.EMPLOYEE },
                      {
                        id: 'DEPARTMENT',
                        label: HR_TASK_TARGET_LABELS.DEPARTMENT,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, targetType: opt.id }))
                      }
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                        form.targetType === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.id === 'EMPLOYEE' ? (
                        <User className="w-3.5 h-3.5 text-[#0284c7]" />
                      ) : (
                        <Building2 className="w-3.5 h-3.5 text-[#0284c7]" />
                      )}
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Employee OR Department Selection */}
              {form.targetType === 'EMPLOYEE' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      تصفية الموظفين بالقسم (اختياري)
                    </label>
                    <select
                      value={modalDeptFilter}
                      onChange={(e) => setModalDeptFilter(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-700 outline-none focus:border-[#0284c7]"
                    >
                      <option value="ALL">جميع الأقسام</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      الموظف المكلف *
                    </label>
                    <select
                      value={form.assignedToId}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          assignedToId: e.target.value,
                        }))
                      }
                      required
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                    >
                      <option value="">— اختر الموظف —</option>
                      {modalFilteredEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName}
                          {emp.department ? ` (${emp.department})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    القسم المكلف بالمهمة *
                  </label>
                  <select
                    value={form.departmentId}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        departmentId: e.target.value,
                      }))
                    }
                    required
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  >
                    <option value="">— اختر القسم —</option>
                    {departments.map((d) => {
                      const cnt =
                        employeeCountsByDeptName.get(
                          normalizeDepartmentMatch(d.name)
                        ) || 0;
                      return (
                        <option key={d.id} value={d.id}>
                          {d.name} ({cnt} موظف)
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Mandatory Direct Manager (Any user from any department) */}
              <div className="p-3.5 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-1.5">
                <label className="block text-xs font-black text-slate-800">
                  المدير المباشر لتأكيد التنفيذ *
                </label>
                <EmployeeSearchSelect
                  employees={employees}
                  value={form.directManagerId}
                  onChange={(empId) =>
                    setForm((prev) => ({ ...prev, directManagerId: empId }))
                  }
                  placeholder="اختر المدير المباشر (أي مستخدم من أي قسم)..."
                />
                <p className="text-[11px] text-slate-500">
                  اختيار إجباري — يمكن اختيار أي مستخدم من أي قسم ولا يشترط أن يكون من قسم الإدارة.
                </p>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  عنوان المهمة الخاصة *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="مثال: تجهيز تقرير الزيارات الأسبوعي أو مراجعة جرد العيادة..."
                  required
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-900 outline-none focus:border-[#0284c7]"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تفاصيل وتعليمات التنفيذ
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="أضف أي تعليمات محددة أو مخرجات مطلوبة لإنجاز المهمة..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-900 outline-none focus:border-[#0284c7]"
                />
              </div>

              {/* Date, Time, Priority, Points */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ المهمة *
                  </label>
                  <input
                    type="date"
                    value={form.taskDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, taskDate: e.target.value }))
                    }
                    required
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    وقت التسليم (اختياري)
                  </label>
                  <input
                    type="time"
                    value={form.dueTime}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, dueTime: e.target.value }))
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    الأولوية
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        priority: e.target.value as HrTaskPriority,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  >
                    <option value="URGENT">عاجل جداً</option>
                    <option value="HIGH">مرتفع</option>
                    <option value="MEDIUM">متوسط</option>
                    <option value="LOW">عادي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نقاط الحافز
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.points}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, points: e.target.value }))
                    }
                    placeholder="مثال: 5"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums font-bold text-emerald-700 bg-white outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {/* Edit-only Status */}
              {form.id && (
                <div className="pt-2 border-t border-slate-100">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    حالة المهمة
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        status: e.target.value as HrTaskStatus,
                      }))
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  >
                    <option value="PENDING">بانتظار التنفيذ</option>
                    <option value="IN_PROGRESS">قيد التنفيذ</option>
                    <option value="PENDING_MANAGER_CONFIRMATION">
                      في انتظار تأكيد المدير المباشر
                    </option>
                    <option value="COMPLETED">مكتملة ومؤكدة</option>
                    <option value="CANCELLED">ملغاة</option>
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold disabled:opacity-50"
                >
                  {saving
                    ? 'جاري الحفظ...'
                    : form.id
                    ? 'حفظ التعديلات'
                    : 'إسناد المهمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md shadow-xl p-6 space-y-4">
            <h3 className="text-base font-black text-slate-900">
              تأكيد حذف المهمة اليومية
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف المهمة{' '}
              <span className="font-bold text-slate-900">
                «{deleteTarget.title}»
              </span>
              ؟ سيتم تسجيل الحذف في سجل الرقابة ولن تظهر المهمة للمكلفين بعد ذلك.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={busyTaskId === deleteTarget.id}
                onClick={confirmDeleteTask}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {busyTaskId === deleteTarget.id ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
