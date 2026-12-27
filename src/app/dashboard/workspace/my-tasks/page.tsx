"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import {
  DUTY_FREQUENCY_LABELS,
  DUTY_PRIORITY_LABELS,
  type DutyApprovalStatus,
  type DutyFrequency,
  type DutyPriority,
  type JobDescriptionRecord,
  type PersonalTaskRecord,
} from "@/lib/job-duties";
import {
  HR_TASK_PRIORITY_LABELS,
  HR_TASK_TARGET_LABELS,
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from "@/lib/hr-daily-tasks";
import {
  CheckSquare,
  PlusCircle,
  CheckCircle2,
  ClipboardList,
  ClipboardCheck,
  RotateCcw,
  Trash2,
  RefreshCw,
  AlertCircle,
  Award,
  X,
  Clock,
  UserCheck,
} from "lucide-react";

interface AssignedDutyItem {
  periodKey: string;
  jobId: string;
  departmentName: string;
  jobTitle: string;
  dutyId: string;
  title: string;
  details: string;
  frequency: DutyFrequency;
  priority: DutyPriority;
  points?: number;
  done: boolean;
  approvalStatus?: DutyApprovalStatus;
  directManagerId?: string;
  directManagerName?: string;
  executedAt?: string | null;
  confirmedAt?: string | null;
  confirmedByName?: string;
  completedAt: string | null;
}

interface AssignedSpecialTaskItem {
  id: string;
  title: string;
  description: string;
  targetType: HrTaskTargetType;
  departmentName: string;
  priority: HrTaskPriority;
  status: HrTaskStatus;
  taskKind?: "STANDARD" | "MANAGER_CONFIRMATION";
  directManagerId?: string;
  directManagerName?: string;
  confirmationRefType?: "DAILY_TASK" | "JOB_DUTY" | null;
  confirmationEmployeeName?: string;
  points?: number;
  taskDate: string;
  dueTime: string;
  completedAt: string | null;
  completedByName: string;
  confirmedAt?: string | null;
  confirmedByName?: string;
  createdByName: string;
}

interface MyPointsSummary {
  enabled: boolean;
  month: string;
  pointValueEgp: number;
  totalPoints: number;
  taskPoints: number;
  invoicePoints: number;
  appointmentPoints?: number;
  managerConfirmationPoints?: number;
  estimatedAmountEgp: number;
}

export default function MyTasksPage() {
  const { dbUser } = useAuth();
  const [jobDescriptions, setJobDescriptions] = useState<JobDescriptionRecord[]>(
    []
  );
  const [assignedDuties, setAssignedDuties] = useState<AssignedDutyItem[]>([]);
  const [specialTasks, setSpecialTasks] = useState<AssignedSpecialTaskItem[]>(
    []
  );
  const [managerConfirmationTasks, setManagerConfirmationTasks] = useState<
    AssignedSpecialTaskItem[]
  >([]);
  const [myPoints, setMyPoints] = useState<MyPointsSummary | null>(null);
  const [personalTasks, setPersonalTasks] = useState<PersonalTaskRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [freqFilter, setFreqFilter] = useState<
    "all" | "pending" | "pending_confirmation" | "done" | DutyFrequency
  >("all");
  const [showPointsModal, setShowPointsModal] = useState(false);
  const [selectedTaskModal, setSelectedTaskModal] = useState<
    | { kind: "duty"; item: AssignedDutyItem }
    | { kind: "special"; item: AssignedSpecialTaskItem }
    | { kind: "personal"; item: PersonalTaskRecord }
    | null
  >(null);

  // Add personal task form
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<"عاجل" | "متوسط" | "عادي">("عاجل");
  const [addingPersonal, setAddingPersonal] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/workspace/job-duties", { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحميل المهام الوظيفية",
        });
        return;
      }
      setJobDescriptions(
        Array.isArray(data?.jobDescriptions) ? data.jobDescriptions : []
      );
      setAssignedDuties(
        Array.isArray(data?.assignedDuties) ? data.assignedDuties : []
      );
      setSpecialTasks(
        Array.isArray(data?.assignedSpecialTasks)
          ? data.assignedSpecialTasks
          : []
      );
      setManagerConfirmationTasks(
        Array.isArray(data?.managerConfirmationTasks)
          ? data.managerConfirmationTasks
          : []
      );
      setPersonalTasks(
        Array.isArray(data?.personalTasks) ? data.personalTasks : []
      );
      if (data?.myPointsSummary) {
        setMyPoints(data.myPointsSummary);
      }
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء الاتصال بالخادم" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        loadData();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadData]);

  const filteredDuties = useMemo(() => {
    return assignedDuties.filter((d) => {
      if (freqFilter === "pending") {
        return (
          !d.done && d.approvalStatus !== "PENDING_MANAGER_CONFIRMATION"
        );
      }
      if (freqFilter === "pending_confirmation") {
        return (
          !d.done && d.approvalStatus === "PENDING_MANAGER_CONFIRMATION"
        );
      }
      if (freqFilter === "done") return d.done;
      if (
        freqFilter === "daily" ||
        freqFilter === "weekly" ||
        freqFilter === "monthly" ||
        freqFilter === "as_needed"
      ) {
        return d.frequency === freqFilter;
      }
      return true;
    });
  }, [assignedDuties, freqFilter]);

  const toggleJobDuty = async (duty: AssignedDutyItem, done: boolean) => {
    setBusyId(duty.periodKey);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/job-duties", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          kind: "job_duty",
          periodKey: duty.periodKey,
          jobId: duty.jobId,
          dutyId: duty.dutyId,
          frequency: duty.frequency,
          done,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحديث حالة المهمة",
        });
        return;
      }
      if (data?.message) {
        setFeedback({ type: "success", text: data.message });
      }
      await loadData();
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء الحفظ" });
    } finally {
      setBusyId(null);
    }
  };

  const addPersonalTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAddingPersonal(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/job-duties", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ title: title.trim(), priority }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر إضافة المهمة",
        });
        return;
      }
      if (Array.isArray(data?.personalTasks)) {
        setPersonalTasks(data.personalTasks);
      } else if (data?.task) {
        setPersonalTasks((prev) => [data.task, ...prev]);
      }
      setTitle("");
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء إضافة المهمة" });
    } finally {
      setAddingPersonal(false);
    }
  };

  const togglePersonalTask = async (task: PersonalTaskRecord, done: boolean) => {
    setBusyId(task.id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/job-duties", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          kind: "personal_task",
          taskId: task.id,
          done,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحديث المهمة",
        });
        return;
      }
      if (Array.isArray(data?.personalTasks)) {
        setPersonalTasks(data.personalTasks);
      }
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء التحديث" });
    } finally {
      setBusyId(null);
    }
  };

  const deletePersonalTask = async (taskId: string) => {
    setBusyId(taskId);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/workspace/job-duties?taskId=${encodeURIComponent(taskId)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data?.personalTasks)) {
        setPersonalTasks(data.personalTasks);
      }
    } finally {
      setBusyId(null);
    }
  };

  const toggleSpecialTask = async (
    task: AssignedSpecialTaskItem,
    done: boolean
  ) => {
    setBusyId(task.id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/job-duties", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          kind: "hr_daily_task",
          taskId: task.id,
          done,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحديث حالة المهمة",
        });
        return;
      }
      if (data?.message) {
        setFeedback({ type: "success", text: data.message });
      }
      await loadData();
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء الحفظ" });
    } finally {
      setBusyId(null);
    }
  };

  const completedDutiesCount = assignedDuties.filter((d) => d.done).length;
  const completedSpecialCount = specialTasks.filter(
    (t) => t.status === "COMPLETED"
  ).length;
  const pendingManagerConfirmationCount = managerConfirmationTasks.filter(
    (t) => t.status !== "COMPLETED"
  ).length;

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>مساحتي</span>
            <span aria-hidden="true">/</span>
            <span>المهام اليومية والوظيفية</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <CheckSquare className="w-6 h-6 text-[#0284c7]" />
            <span>مهامي الوظيفية والشخصية</span>
          </h1>
          <p className="text-sm text-slate-500">
            التوصيف الوظيفي والمهام المسندة إليك من الموارد البشرية بالإضافة إلى مهامك الشخصية ومتابعة تأكيد المدير المباشر
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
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
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* My Monthly Points Summary Strip */}
      {myPoints?.enabled && (
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="text-lg font-black text-teal-700 tabular-nums">
              {myPoints.totalPoints} نقطة
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPointsModal(true)}
            className="px-4 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-700 text-xs font-bold transition cursor-pointer shrink-0"
          >
            التفاصيل
          </button>
        </div>
      )}

      {/* Section -1: Auto-Created Direct Manager Confirmation Tasks */}
      {managerConfirmationTasks.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-amber-950 flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-700" />
                مهام بانتظار تأكيدك كمدير مباشر
              </h2>
              <p className="text-xs text-amber-800 mt-0.5 tabular-nums">
                مطلوب تأكيدها الآن: {pendingManagerConfirmationCount} /{" "}
                {managerConfirmationTasks.length} مهمة تلقائية
              </p>
            </div>
          </div>

          <div className="divide-y divide-amber-100/70">
            {managerConfirmationTasks.map((task) => {
              const isConfirmed = task.status === "COMPLETED";
              return (
                <div key={task.id} className="px-6 py-4">
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTaskModal({ kind: "special", item: task })
                        }
                        className={`text-right text-sm font-bold transition cursor-pointer hover:text-[#0284c7] ${
                          isConfirmed
                            ? "line-through text-slate-400"
                            : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </button>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        {task.confirmationEmployeeName && (
                          <span className="font-semibold text-slate-700">
                            الموظف: {task.confirmationEmployeeName}
                          </span>
                        )}
                        {task.description && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{task.description}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isConfirmed ? (
                        <button
                          type="button"
                          disabled={busyId === task.id}
                          onClick={() => toggleSpecialTask(task, true)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {busyId === task.id
                            ? "جاري التأكيد..."
                            : "تأكيد تنفيذ الموظف"}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          تم التأكيد
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 0: Special Daily Tasks Assigned by HR */}
      {specialTasks.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-[#0284c7]" />
                المهام اليومية الخاصة المكلف بها (من الموارد البشرية)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                المنجز والمؤكد: {completedSpecialCount} / {specialTasks.length} مهمة خاصة
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {specialTasks.map((task) => {
              const isDone = task.status === "COMPLETED";
              const isPendingConfirm =
                task.status === "PENDING_MANAGER_CONFIRMATION";
              const canUndoCompleted =
                isDone &&
                (!task.directManagerId || task.directManagerId === dbUser?.id);

              return (
                <div key={task.id} className="px-6 py-4">
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTaskModal({ kind: "special", item: task })
                        }
                        className={`text-right text-sm font-bold transition cursor-pointer hover:text-[#0284c7] ${
                          isDone
                            ? "line-through text-slate-400"
                            : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </button>
                      {task.directManagerName && (
                        <div className="text-[11px] text-slate-500">
                          المدير المباشر: {task.directManagerName}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isPendingConfirm ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            في انتظار تأكيد المدير المباشر
                            {task.directManagerName
                              ? ` (${task.directManagerName})`
                              : ""}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === task.id}
                            onClick={() => toggleSpecialTask(task, false)}
                            className="bg-white border border-slate-200 hover:border-slate-300 text-slate-600 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            تراجع
                          </button>
                        </>
                      ) : isDone ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            مكتملة ومؤكدة
                          </span>
                          {canUndoCompleted && (
                            <button
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => toggleSpecialTask(task, false)}
                              className="bg-white border border-slate-200 hover:border-slate-300 text-slate-600 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              تراجع
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === task.id}
                          onClick={() => toggleSpecialTask(task, true)}
                          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {busyId === task.id ? "جاري الحفظ..." : "تم التنفيذ"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 1: Linked Job Descriptions & Duties from HR */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#0284c7]" />
              التوصيف الوظيفي والمهام المسندة إليك
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              المنجز والمؤكد: {completedDutiesCount} / {assignedDuties.length} مهمة وظيفية
            </p>
          </div>

          {assignedDuties.length > 0 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="duties-filter-select"
                className="text-xs font-bold text-slate-500 whitespace-nowrap"
              >
                تصفية المهام:
              </label>
              <select
                id="duties-filter-select"
                value={freqFilter}
                onChange={(e) =>
                  setFreqFilter(
                    e.target.value as
                      | "all"
                      | "pending"
                      | "pending_confirmation"
                      | "done"
                      | DutyFrequency
                  )
                }
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white focus:bg-white focus:border-teal-500 focus:outline-none text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="all">الكل</option>
                <option value="pending">قيد التنفيذ</option>
                <option value="pending_confirmation">
                  في انتظار تأكيد المدير المباشر
                </option>
                <option value="done">مكتملة ومؤكدة</option>
                <option value="daily">يومية</option>
                <option value="weekly">أسبوعية</option>
                <option value="monthly">شهرية</option>
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-400">
            جاري تحميل المهام الوظيفية...
          </div>
        ) : jobDescriptions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ClipboardList className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا يوجد توصيف وظيفي مرتبط بحسابك حالياً
            </div>
            <p className="text-xs text-slate-500">
              بمجرد ربط حسابك بوظيفة من قسم الموارد البشرية (المهام الوظيفية)، ستظهر هنا جميع مهامك الوظيفية وتوصيفك الوظيفي الكامل.
            </p>
            <Link
              href="/dashboard/hr/job-duties"
              className="inline-block text-xs font-bold text-[#0284c7] hover:underline pt-1"
            >
              فتح المهام الوظيفية في الموارد البشرية
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredDuties.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                {assignedDuties.length === 0
                  ? "لا توجد مهام مسندة حالياً."
                  : "لا توجد مهام مطابقة للفلتر المختار."}
              </div>
            ) : (
              filteredDuties.map((duty) => {
                const isPendingConfirm =
                  !duty.done &&
                  duty.approvalStatus === "PENDING_MANAGER_CONFIRMATION";
                const canUndoCompleted =
                  duty.done &&
                  (!duty.directManagerId ||
                    duty.directManagerId === dbUser?.id);

                return (
                  <div key={duty.periodKey} className="px-6 py-4">
                    <div className="flex flex-wrap justify-between items-center gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTaskModal({ kind: "duty", item: duty })
                          }
                          className={`text-right text-sm font-bold transition cursor-pointer hover:text-[#0284c7] ${
                            duty.done
                              ? "line-through text-slate-400"
                              : "text-slate-900"
                          }`}
                        >
                          {duty.title}
                        </button>
                        {duty.directManagerName && (
                          <div className="text-[11px] text-slate-500">
                            المدير المباشر: {duty.directManagerName}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isPendingConfirm ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              في انتظار تأكيد المدير المباشر
                              {duty.directManagerName
                                ? ` (${duty.directManagerName})`
                                : ""}
                            </span>
                            <button
                              type="button"
                              disabled={busyId === duty.periodKey}
                              onClick={() => toggleJobDuty(duty, false)}
                              className="bg-white border border-slate-200 hover:border-slate-300 text-slate-600 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              تراجع
                            </button>
                          </>
                        ) : duty.done ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              مكتملة ومؤكدة
                            </span>
                            {canUndoCompleted && (
                              <button
                                type="button"
                                disabled={busyId === duty.periodKey}
                                onClick={() => toggleJobDuty(duty, false)}
                                className="bg-white border border-slate-200 hover:border-slate-300 text-slate-600 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                تراجع
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === duty.periodKey}
                            onClick={() => toggleJobDuty(duty, true)}
                            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {busyId === duty.periodKey
                              ? "جاري الحفظ..."
                              : "تم التنفيذ"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Section 2: Additional Personal Tasks */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-5">
        <div>
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-slate-700" />
            مهامي الشخصية الإضافية
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مهامك الخاصة تكتمل مباشرة دون الحاجة لتأكيد المدير المباشر
          </p>
        </div>

        <form
          onSubmit={addPersonalTask}
          className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl border border-slate-100"
        >
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              عنوان المهمة *
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="أضف مهمة شخصية جديدة لقائمتك..."
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white outline-none focus:border-[#0284c7]"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الأولوية
            </label>
            <select
              value={priority}
              onChange={(e) =>
                setPriority(e.target.value as "عاجل" | "متوسط" | "عادي")
              }
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white font-bold"
            >
              <option value="عاجل">عاجل</option>
              <option value="متوسط">متوسط</option>
              <option value="عادي">عادي</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={addingPersonal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px] disabled:opacity-50 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            {addingPersonal ? "جاري الإضافة..." : "إضافة مهمة"}
          </button>
        </form>

        {personalTasks.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 border border-slate-100 rounded-xl">
            لا توجد مهام شخصية إضافية حالياً.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {personalTasks.map((t) => (
              <div key={t.id} className="p-4 text-xs">
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedTaskModal({ kind: "personal", item: t })
                      }
                      className={`text-right font-bold text-sm transition cursor-pointer hover:text-[#0284c7] ${
                        t.done
                          ? "line-through text-slate-400"
                          : "text-slate-900"
                      }`}
                    >
                      {t.title}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!t.done ? (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => togglePersonalTask(t, true)}
                        className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {busyId === t.id ? "جاري الحفظ..." : "تم التنفيذ"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => togglePersonalTask(t, false)}
                        className="bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 px-3 py-2 rounded-xl font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> مكتملة (تراجع)
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => deletePersonalTask(t.id)}
                      title="حذف المهمة"
                      className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Points Details Popup Modal */}
      {showPointsModal && myPoints?.enabled && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowPointsModal(false)}
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    تفاصيل نقاط الحافز
                  </h3>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    الفترة: {myPoints.month}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPointsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200/80 text-center">
                  <div className="text-[11px] font-bold text-slate-600">
                    إجمالي النقاط
                  </div>
                  <div className="text-xl font-black text-teal-700 tabular-nums mt-1">
                    {myPoints.totalPoints} نقطة
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-center">
                  <div className="text-[11px] font-bold text-slate-600">
                    الحافز التقديري
                  </div>
                  <div className="text-xl font-black text-emerald-700 tabular-nums mt-1">
                    {myPoints.estimatedAmountEgp} ج.م
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">نقاط المهام</span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {myPoints.taskPoints} نقطة
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">نقاط الفواتير</span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {myPoints.invoicePoints} نقطة
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">
                    نقاط حجز المواعيد
                  </span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {myPoints.appointmentPoints ?? 0} نقطة
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">
                    نقاط تأكيد المهام (المدير المباشر)
                  </span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {myPoints.managerConfirmationPoints ?? 0} نقطة
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-600 font-semibold">قيمة النقطة</span>
                  <span className="font-black text-slate-900 tabular-nums">
                    {myPoints.pointValueEgp} ج.م
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowPointsModal(false)}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Task Details Popup Modal */}
      {selectedTaskModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedTaskModal(null)}
          dir="rtl"
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0 mt-0.5">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 leading-snug">
                    {selectedTaskModal.item.title}
                  </h3>
                  <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                    {selectedTaskModal.kind === "duty"
                      ? selectedTaskModal.item.done
                        ? "مهمة وظيفية · مكتملة ومؤكدة"
                        : selectedTaskModal.item.approvalStatus ===
                          "PENDING_MANAGER_CONFIRMATION"
                        ? "مهمة وظيفية · في انتظار تأكيد المدير المباشر"
                        : "مهمة وظيفية · قيد التنفيذ"
                      : selectedTaskModal.kind === "special"
                      ? selectedTaskModal.item.taskKind ===
                        "MANAGER_CONFIRMATION"
                        ? selectedTaskModal.item.status === "COMPLETED"
                          ? "مهمة تأكيد مدير مباشر · تم التأكيد"
                          : "مهمة تأكيد مدير مباشر · بانتظار تأكيدك"
                        : selectedTaskModal.item.status === "COMPLETED"
                        ? "مهمة يومية خاصة · مكتملة ومؤكدة"
                        : selectedTaskModal.item.status ===
                          "PENDING_MANAGER_CONFIRMATION"
                        ? "مهمة يومية خاصة · في انتظار تأكيد المدير المباشر"
                        : "مهمة يومية خاصة · قيد التنفيذ"
                      : selectedTaskModal.item.done
                      ? "مهمة شخصية · مكتملة"
                      : "مهمة شخصية · قيد التنفيذ"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTaskModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              {selectedTaskModal.kind === "duty" && (() => {
                const duty = selectedTaskModal.item;
                const linkedJob = jobDescriptions.find(
                  (job) => job.id === duty.jobId
                );
                return (
                  <>
                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {duty.departmentName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">القسم</span>
                          <span className="font-bold text-slate-900">
                            {duty.departmentName}
                          </span>
                        </div>
                      )}
                      {duty.jobTitle && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            المسمى الوظيفي
                          </span>
                          <span className="font-bold text-slate-900">
                            {duty.jobTitle}
                          </span>
                        </div>
                      )}
                      {duty.directManagerName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            المدير المباشر
                          </span>
                          <span className="font-bold text-slate-900">
                            {duty.directManagerName}
                          </span>
                        </div>
                      )}
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">التكرار</span>
                        <span className="font-bold text-slate-900">
                          {DUTY_FREQUENCY_LABELS[duty.frequency]}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">الأولوية</span>
                        <span
                          className={`font-bold ${
                            duty.priority === "high"
                              ? "text-rose-600"
                              : duty.priority === "medium"
                              ? "text-amber-700"
                              : "text-slate-700"
                          }`}
                        >
                          {DUTY_PRIORITY_LABELS[duty.priority]}
                        </span>
                      </div>
                      {typeof duty.points === "number" && duty.points > 0 && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            نقاط الحافز
                          </span>
                          <span className="font-black text-emerald-700 tabular-nums">
                            +{duty.points} نقطة
                          </span>
                        </div>
                      )}
                    </div>

                    {duty.details && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                        <div className="font-bold text-slate-700">تفاصيل المهمة</div>
                        <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                          {duty.details}
                        </p>
                      </div>
                    )}

                    {(linkedJob?.summary || linkedJob?.responsibilities) && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                        <div className="font-bold text-slate-700">
                          التوصيف الوظيفي
                        </div>
                        {linkedJob.summary && (
                          <p className="text-slate-600 leading-relaxed">
                            {linkedJob.summary}
                          </p>
                        )}
                        {linkedJob.responsibilities && (
                          <div className="pt-1 border-t border-slate-200/70">
                            <span className="font-bold text-slate-700">
                              المسؤوليات ومؤشرات الأداء:{" "}
                            </span>
                            <span className="text-slate-600">
                              {linkedJob.responsibilities}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {duty.approvalStatus === "PENDING_MANAGER_CONFIRMATION" &&
                      !duty.done && (
                        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                          <div className="font-bold text-amber-900">
                            في انتظار تأكيد المدير المباشر
                          </div>
                          {duty.directManagerName && (
                            <p className="text-amber-800">
                              المدير المباشر: {duty.directManagerName}
                            </p>
                          )}
                          {duty.executedAt && (
                            <div className="text-[11px] text-amber-700 tabular-nums">
                              وقت التنفيذ:{" "}
                              {new Date(duty.executedAt).toLocaleString("ar-EG")}
                            </div>
                          )}
                        </div>
                      )}

                    {duty.done && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-1">
                        <div className="font-bold text-emerald-800">
                          حالة التأكيد والإنجاز
                        </div>
                        {duty.confirmedByName && (
                          <p className="text-emerald-700">
                            تم التأكيد بواسطة: {duty.confirmedByName}
                          </p>
                        )}
                        {(duty.confirmedAt || duty.completedAt) && (
                          <div className="text-[11px] text-emerald-600 tabular-nums">
                            وقت الإنجاز:{" "}
                            {new Date(
                              duty.confirmedAt || duty.completedAt!
                            ).toLocaleString("ar-EG")}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {selectedTaskModal.kind === "special" && (() => {
                const task = selectedTaskModal.item;
                const isDone = task.status === "COMPLETED";
                return (
                  <>
                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">
                          نطاق التكليف
                        </span>
                        <span className="font-bold text-slate-900">
                          {HR_TASK_TARGET_LABELS[task.targetType]}
                        </span>
                      </div>
                      {task.departmentName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">القسم</span>
                          <span className="font-bold text-slate-900">
                            {task.departmentName}
                          </span>
                        </div>
                      )}
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">الأولوية</span>
                        <span
                          className={`font-bold ${
                            task.priority === "URGENT" || task.priority === "HIGH"
                              ? "text-rose-600"
                              : task.priority === "MEDIUM"
                              ? "text-amber-700"
                              : "text-slate-700"
                          }`}
                        >
                          {HR_TASK_PRIORITY_LABELS[task.priority]}
                        </span>
                      </div>
                      {task.taskDate && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">التاريخ</span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {task.taskDate}
                            {task.dueTime ? ` · ${task.dueTime}` : ""}
                          </span>
                        </div>
                      )}
                      {task.directManagerName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            المدير المباشر
                          </span>
                          <span className="font-bold text-slate-900">
                            {task.directManagerName}
                          </span>
                        </div>
                      )}
                      {task.confirmationEmployeeName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            الموظف المنفذ
                          </span>
                          <span className="font-bold text-slate-900">
                            {task.confirmationEmployeeName}
                          </span>
                        </div>
                      )}
                      {task.createdByName && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            مسندة بواسطة
                          </span>
                          <span className="font-bold text-slate-900">
                            {task.createdByName}
                          </span>
                        </div>
                      )}
                      {typeof task.points === "number" && task.points > 0 && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            نقاط الحافز
                          </span>
                          <span className="font-black text-emerald-700 tabular-nums">
                            +{task.points} نقطة
                          </span>
                        </div>
                      )}
                    </div>

                    {task.description && (
                      <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                        <div className="font-bold text-slate-700">تفاصيل المهمة</div>
                        <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                          {task.description}
                        </p>
                      </div>
                    )}

                    {task.status === "PENDING_MANAGER_CONFIRMATION" && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                        <div className="font-bold text-amber-900">
                          في انتظار تأكيد المدير المباشر
                        </div>
                        {task.directManagerName && (
                          <div className="text-amber-800">
                            المدير المباشر: {task.directManagerName}
                          </div>
                        )}
                        {task.completedAt && (
                          <div className="text-[11px] text-amber-700 tabular-nums">
                            وقت التنفيذ:{" "}
                            {new Date(task.completedAt).toLocaleString("ar-EG")}
                          </div>
                        )}
                      </div>
                    )}

                    {isDone && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-1">
                        <div className="font-bold text-emerald-800">
                          حالة التأكيد والإنجاز
                        </div>
                        {task.confirmedByName && (
                          <div className="text-emerald-700">
                            تم التأكيد بواسطة: {task.confirmedByName}
                          </div>
                        )}
                        {task.completedByName && (
                          <div className="text-[11px] text-emerald-700">
                            تم التنفيذ بواسطة: {task.completedByName}
                          </div>
                        )}
                        {(task.confirmedAt || task.completedAt) && (
                          <div className="text-[11px] text-emerald-600 tabular-nums">
                            وقت الإنجاز:{" "}
                            {new Date(
                              task.confirmedAt || task.completedAt!
                            ).toLocaleString("ar-EG")}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {selectedTaskModal.kind === "personal" && (() => {
                const task = selectedTaskModal.item;
                return (
                  <>
                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">الأولوية</span>
                        <span
                          className={`font-bold ${
                            task.priority === "عاجل"
                              ? "text-rose-600"
                              : task.priority === "متوسط"
                              ? "text-amber-700"
                              : "text-slate-700"
                          }`}
                        >
                          {task.priority}
                        </span>
                      </div>
                      {task.createdAt && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-slate-500 font-semibold">
                            تاريخ الإضافة
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {new Date(task.createdAt).toLocaleString("ar-EG")}
                          </span>
                        </div>
                      )}
                    </div>

                    {task.done && task.completedAt && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-1">
                        <div className="font-bold text-emerald-800">
                          مكتملة مباشرة
                        </div>
                        <div className="text-[11px] text-emerald-600 tabular-nums">
                          وقت الإنجاز:{" "}
                          {new Date(task.completedAt).toLocaleString("ar-EG")}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedTaskModal(null)}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
