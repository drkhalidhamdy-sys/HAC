'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Edit3,
  Phone,
  PlayCircle,
  Plus,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface ReceptionTaskItem {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  shift: string;
  dueDate: string;
  dueTime: string;
  assignedToId: string;
  assignedToName: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  completionProof: string;
  completedAt: string | null;
  completedByName: string;
  createdByName: string;
  createdAt: string;
}

export interface StaffOption {
  id: string;
  fullName: string;
  jobTitle: string;
  department: string;
}

export interface PatientOption {
  id: string;
  fullName: string;
  phone: string;
  fileNumber: string;
}

const CATEGORY_OPTIONS = [
  { value: 'CONFIRMATION', label: 'تأكيد حجوزات' },
  { value: 'FOLLOW_UP', label: 'متابعة مرضى' },
  { value: 'COLLECTION', label: 'تحصيل ومتبقيات' },
  { value: 'FILES', label: 'ملفات وموافقات' },
  { value: 'SHIFT_HANDOVER', label: 'تسليم شفت' },
  { value: 'GENERAL', label: 'مهام عامة' },
] as const;

const PRIORITY_OPTIONS = [
  { value: 'URGENT', label: 'عاجل', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  { value: 'HIGH', label: 'مرتفع', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'MEDIUM', label: 'متوسط', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  { value: 'LOW', label: 'منخفض', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
] as const;

const SHIFT_OPTIONS = [
  { value: 'ALL', label: 'طوال اليوم' },
  { value: 'MORNING', label: 'شفت صباحي' },
  { value: 'EVENING', label: 'شفت مسائي' },
] as const;

const STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: 'قيد الانتظار',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  IN_PROGRESS: {
    label: 'قيد التنفيذ',
    cls: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  COMPLETED: {
    label: 'مكتملة',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CANCELLED: {
    label: 'ملغاة',
    cls: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

function getTodayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCategoryLabel(value: string): string {
  return CATEGORY_OPTIONS.find((c) => c.value === value)?.label || 'مهام عامة';
}

function getPriorityMeta(value: string) {
  return (
    PRIORITY_OPTIONS.find((p) => p.value === value) || PRIORITY_OPTIONS[2]
  );
}

function getShiftLabel(value: string): string {
  return SHIFT_OPTIONS.find((s) => s.value === value)?.label || 'طوال اليوم';
}

interface TaskFormState {
  title: string;
  description: string;
  category: string;
  priority: string;
  shift: string;
  dueDate: string;
  dueTime: string;
  assignedToId: string;
  patientId: string;
}

function makeEmptyForm(): TaskFormState {
  return {
    title: '',
    description: '',
    category: 'CONFIRMATION',
    priority: 'MEDIUM',
    shift: 'ALL',
    dueDate: getTodayYMD(),
    dueTime: '',
    assignedToId: '',
    patientId: '',
  };
}

export default function ReceptionTasksClient({
  initialTasks = [],
  staff = [],
  patients = [],
}: {
  initialTasks: ReceptionTaskItem[];
  staff: StaffOption[];
  patients: PatientOption[];
}) {
  const [tasks, setTasks] = useState<ReceptionTaskItem[]>(initialTasks);
  const today = useMemo(() => getTodayYMD(), []);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ReceptionTaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState>(makeEmptyForm);
  const [saving, setSaving] = useState(false);

  // Delete confirmation & busy state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isOverdue = (t: ReceptionTaskItem) =>
    t.status !== 'COMPLETED' &&
    t.status !== 'CANCELLED' &&
    Boolean(t.dueDate) &&
    t.dueDate < today;

  // KPI metrics (2 summary cards)
  const metrics = useMemo(() => {
    const total = tasks.length;
    const todayCount = tasks.filter((t) => t.dueDate === today).length;
    const openCount = tasks.filter(
      (t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS'
    ).length;
    const completed = tasks.filter((t) => t.status === 'COMPLETED').length;
    const overdue = tasks.filter((t) => isOverdue(t)).length;
    const completionRate =
      total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      todayCount,
      openCount,
      completed,
      overdue,
      completionRate,
    };
  }, [tasks, today]);

  const openCreateModal = () => {
    setEditingTask(null);
    setForm(makeEmptyForm());
    setFeedback(null);
    setModalOpen(true);
  };

  const openEditModal = (task: ReceptionTaskItem) => {
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description || '',
      category: task.category || 'GENERAL',
      priority: task.priority || 'MEDIUM',
      shift: task.shift || 'ALL',
      dueDate: task.dueDate || today,
      dueTime: task.dueTime || '',
      assignedToId: task.assignedToId || '',
      patientId: task.patientId || '',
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

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const isEdit = Boolean(editingTask);
      const res = await fetch('/api/appointments/tasks', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(
          isEdit ? { id: editingTask!.id, ...form } : form
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ المهمة',
        });
        return;
      }
      if (Array.isArray(data?.tasks)) {
        setTasks(data.tasks);
      }
      setModalOpen(false);
      setEditingTask(null);
      setFeedback({
        type: 'success',
        text: isEdit ? 'تم تحديث المهمة بنجاح' : 'تمت إضافة المهمة لقائمة الاستقبال',
      });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    taskId: string,
    newStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED',
    completionProof?: string
  ) => {
    setBusyId(taskId);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/appointments/tasks', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          id: taskId,
          status: newStatus,
          ...(completionProof !== undefined ? { completionProof } : {}),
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
      if (Array.isArray(data?.tasks)) {
        setTasks(data.tasks);
      }
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء تحديث الحالة' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setBusyId(taskId);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/appointments/tasks?id=${encodeURIComponent(taskId)}`,
        {
          method: 'DELETE',
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حذف المهمة',
        });
        return;
      }
      if (Array.isArray(data?.tasks)) {
        setTasks(data.tasks);
      }
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'تم حذف المهمة بنجاح' });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء حذف المهمة' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <CheckSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">
              قائمة مهام الاستقبال
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تنظيم ومتابعة المهام اليومية لفريق الاستقبال وتأكيد الحجوزات وتسليم الشفتات
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black shadow-xs transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة مهمة جديدة
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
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
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-600">
              قيد الانتظار والتنفيذ
            </div>
            <div className="mt-1.5 text-2xl font-black text-amber-700 tabular-nums">
              {metrics.openCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              مهام اليوم:{' '}
              <span className="font-bold text-slate-700 tabular-nums">
                {metrics.todayCount}
              </span>
              {metrics.overdue > 0 && (
                <>
                  {' '}
                  • متأخرة:{' '}
                  <span className="font-bold text-rose-600 tabular-nums">
                    {metrics.overdue}
                  </span>
                </>
              )}
            </div>
          </div>
          <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-600">
              المهام المكتملة
            </div>
            <div className="mt-1.5 text-2xl font-black text-emerald-700 tabular-nums">
              {metrics.completed}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              من إجمالي{' '}
              <span className="font-bold text-slate-700 tabular-nums">
                {metrics.total}
              </span>{' '}
              مهمة • نسبة الإنجاز:{' '}
              <span className="font-bold text-emerald-700 tabular-nums">
                {metrics.completionRate}%
              </span>
            </div>
          </div>
          <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Tasks List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-800">
            المهام المسجلة ({tasks.length})
          </span>
        </div>

        {tasks.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <CheckSquare className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا توجد مهام مسجلة لفريق الاستقبال بعد
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              ابدأ بإضافة المهام اليومية مثل تأكيد حجوزات الغد، متابعة المرضى، أو تسليم الشفت.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              إضافة أول مهمة
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {tasks.map((task) => {
              const pr = getPriorityMeta(task.priority);
              const st = STATUS_META[task.status] || STATUS_META.PENDING;
              const overdue = isOverdue(task);
              const isBusy = busyId === task.id;

              return (
                <div
                  key={task.id}
                  className={`p-4 sm:p-5 transition-colors ${
                    task.status === 'COMPLETED'
                      ? 'bg-slate-50/40'
                      : overdue
                        ? 'bg-rose-50/25 hover:bg-rose-50/40'
                        : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    {/* Task Main Info */}
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${pr.cls}`}
                        >
                          {pr.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {getCategoryLabel(task.category)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          {getShiftLabel(task.shift)}
                        </span>
                        {overdue && (
                          <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-bold">
                            متأخرة
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-sm font-bold ${
                          task.status === 'COMPLETED'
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

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 pt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 tabular-nums ${
                            overdue ? 'text-rose-600 font-semibold' : ''
                          }`}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          {task.dueDate}
                          {task.dueTime ? ` • ${task.dueTime}` : ''}
                        </span>

                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {task.assignedToName ? (
                            <strong className="text-slate-700 font-semibold">
                              {task.assignedToName}
                            </strong>
                          ) : (
                            <span>فريق الاستقبال (عام)</span>
                          )}
                        </span>

                        {task.patientName && (
                          <span className="inline-flex items-center gap-1 text-teal-700 bg-teal-50 px-2 py-0.5 rounded-lg font-medium">
                            <span>المريض: {task.patientName}</span>
                            {task.patientPhone && (
                              <span
                                className="inline-flex items-center gap-0.5 tabular-nums text-[11px]"
                                dir="ltr"
                              >
                                <Phone className="w-3 h-3" />
                                {task.patientPhone}
                              </span>
                            )}
                          </span>
                        )}
                      </div>

                      {task.status === 'COMPLETED' && task.completedByName && (
                        <div className="mt-1.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-xl inline-flex flex-wrap items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold">تم التنفيذ بواسطة:</span>
                          <span>{task.completedByName}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {task.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(task.id, 'IN_PROGRESS')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          بدء التنفيذ
                        </button>
                      )}

                      {task.status !== 'COMPLETED' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleStatusChange(task.id, 'COMPLETED')
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          تم التنفيذ
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(task.id, 'PENDING')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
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
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-teal-700 hover:border-teal-200 hover:bg-teal-50/50 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === task.id ? (
                        <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 px-2 py-1 rounded-xl">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteTask(task.id)}
                            className="text-[11px] font-bold text-rose-700 hover:underline px-1 cursor-pointer"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[11px] text-slate-500 hover:text-slate-800 px-1 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(task.id)}
                          title="حذف المهمة"
                          className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Task Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-teal-600" />
                {editingTask ? 'تعديل مهمة استقبال' : 'إضافة مهمة استقبال جديدة'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان المهمة *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: تأكيد مواعيد عيادة الجلدية ليوم غد"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    التصنيف
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-semibold"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الأولوية
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-semibold"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الشفت
                  </label>
                  <select
                    value={form.shift}
                    onChange={(e) =>
                      setForm({ ...form, shift: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-semibold"
                  >
                    {SHIFT_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ الاستحقاق *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.dueDate}
                    onChange={(e) =>
                      setForm({ ...form, dueDate: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الوقت (اختياري)
                  </label>
                  <input
                    type="time"
                    value={form.dueTime}
                    onChange={(e) =>
                      setForm({ ...form, dueTime: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الموظف المكلف (اختياري)
                  </label>
                  <select
                    value={form.assignedToId}
                    onChange={(e) =>
                      setForm({ ...form, assignedToId: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                  >
                    <option value="">فريق الاستقبال بالكامل</option>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                        {u.jobTitle ? ` — ${u.jobTitle}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ربط بمريض (اختياري)
                  </label>
                  <select
                    value={form.patientId}
                    onChange={(e) =>
                      setForm({ ...form, patientId: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs"
                  >
                    <option value="">بدون ربط بمريض</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} — {p.phone}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تفاصيل وملاحظات (اختياري)
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="أي تعليمات إضافية أو ملاحظات لفريق الاستقبال..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs leading-relaxed"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {saving
                    ? 'جاري الحفظ...'
                    : editingTask
                      ? 'حفظ التعديلات'
                      : 'إضافة المهمة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
