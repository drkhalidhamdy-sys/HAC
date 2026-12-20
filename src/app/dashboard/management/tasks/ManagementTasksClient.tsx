'use client';

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Loader2,
  PlusCircle,
  RotateCcw,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import EmployeeSearchSelect from "@/components/EmployeeSearchSelect";
import {
  normalizeDepartmentMatch,
  todayYmd,
  type HrDailyTaskDepartment,
  type HrDailyTaskEmployee,
  type HrDailyTaskRecord,
} from "@/lib/hr-daily-tasks";

export default function ManagementTasksClient({
  initialTasks,
  initialDepartments,
  initialEmployees,
}: {
  initialTasks: HrDailyTaskRecord[];
  initialDepartments: HrDailyTaskDepartment[];
  initialEmployees: HrDailyTaskEmployee[];
}) {
  const router = useRouter();

  const [tasks, setTasks] = useState<HrDailyTaskRecord[]>(initialTasks);
  const [departments, setDepartments] =
    useState<HrDailyTaskDepartment[]>(initialDepartments);
  const [employees, setEmployees] =
    useState<HrDailyTaskEmployee[]>(initialEmployees);

  // Mandatory task form states
  const [title, setTitle] = useState("");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedDirectManagerId, setSelectedDirectManagerId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const selectedDepartment = useMemo(
    () => departments.find((d) => d.id === selectedDepartmentId) || null,
    [departments, selectedDepartmentId]
  );

  // Filter employees belonging to the chosen department
  const departmentEmployees = useMemo(() => {
    if (!selectedDepartment) return [];
    const targetNorm = normalizeDepartmentMatch(selectedDepartment.name);
    return employees.filter(
      (emp) => normalizeDepartmentMatch(emp.department) === targetNorm
    );
  }, [employees, selectedDepartment]);

  const hasDepartmentEmployees = departmentEmployees.length > 0;
  const selectableEmployees = hasDepartmentEmployees
    ? departmentEmployees
    : selectedDepartment
    ? employees
    : [];

  const handleDepartmentChange = (deptId: string) => {
    setSelectedDepartmentId(deptId);
    setSelectedEmployeeId("");
    setFeedback(null);
  };

  const applyServerPayload = (data: {
    tasks?: HrDailyTaskRecord[];
    departments?: HrDailyTaskDepartment[];
    employees?: HrDailyTaskEmployee[];
  }) => {
    if (Array.isArray(data.tasks)) setTasks(data.tasks);
    if (Array.isArray(data.departments)) setDepartments(data.departments);
    if (Array.isArray(data.employees)) setEmployees(data.employees);
  };

  const handleAssignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!title.trim() || title.trim().length < 2) {
      setFeedback({ type: "error", text: "يرجى كتابة وصف المهمة المطلوبة" });
      return;
    }
    if (!selectedDepartmentId) {
      setFeedback({
        type: "error",
        text: "اختيار القسم إجباري من القائمة المنسدلة",
      });
      return;
    }
    if (!selectedEmployeeId) {
      setFeedback({
        type: "error",
        text: "اختيار الموظف إجباري من القائمة المنسدلة",
      });
      return;
    }
    if (!selectedDirectManagerId) {
      setFeedback({
        type: "error",
        text: "اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)",
      });
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/hr/daily-tasks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          title: title.trim(),
          targetType: "EMPLOYEE",
          departmentId: selectedDepartmentId,
          assignedToId: selectedEmployeeId,
          directManagerId: selectedDirectManagerId,
          priority: "MEDIUM",
          taskDate: todayYmd(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر إسناد المهمة الإدارية",
        });
        return;
      }

      applyServerPayload(data);
      setTitle("");
      setSelectedDepartmentId("");
      setSelectedEmployeeId("");
      setSelectedDirectManagerId("");
      setFeedback({
        type: "success",
        text: "تم إسناد المهمة بنجاح وربطها بحساب الموظف والمدير المباشر",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ في الاتصال أثناء إسناد المهمة",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateTaskStatus = async (
    taskId: string,
    status: "COMPLETED" | "PENDING"
  ) => {
    setBusyTaskId(taskId);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/hr/daily-tasks", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          id: taskId,
          status,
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
      applyServerPayload(data);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء تحديث المهمة" });
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setBusyTaskId(taskId);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/daily-tasks?id=${encodeURIComponent(taskId)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حذف المهمة",
        });
        return;
      }
      applyServerPayload(data);
      setConfirmDeleteId(null);
      router.refresh();
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء حذف المهمة" });
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2.5">
            <CheckSquare className="w-6 h-6 text-[#0284c7]" />
            تكليف المهام الإدارية ومتابعة التأكيد
          </h1>
          <span className="text-xs font-bold text-slate-500">
            إجمالي المهام المسجلة: {tasks.length}
          </span>
        </div>

        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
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
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Task Assignment Form: Mandatory Department -> Mandatory Employee -> Mandatory Direct Manager */}
        <form
          onSubmit={handleAssignTask}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-50 p-4 rounded-2xl border border-slate-200/70"
        >
          <div className="md:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              المهمة المطلوبة *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="وصف المهمة المطلوب إنجازها..."
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white font-semibold text-slate-800 focus:border-[#0284c7] outline-none"
              required
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              القسم *
            </label>
            <select
              value={selectedDepartmentId}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              required
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs bg-white font-bold text-slate-800 focus:border-[#0284c7] outline-none"
            >
              <option value="">— اختر القسم —</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              الموظف المكلف *
            </label>
            <select
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              disabled={!selectedDepartmentId}
              required
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-xs bg-white font-bold text-slate-800 focus:border-[#0284c7] outline-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            >
              <option value="">
                {!selectedDepartmentId
                  ? "— اختر القسم أولاً —"
                  : hasDepartmentEmployees
                  ? "— اختر الموظف —"
                  : "— اختر موظفاً —"}
              </option>
              {selectableEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName}
                  {emp.jobTitle ? ` — ${emp.jobTitle}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              المدير المباشر لتأكيد التنفيذ *
            </label>
            <EmployeeSearchSelect
              employees={employees}
              value={selectedDirectManagerId}
              onChange={(empId) => setSelectedDirectManagerId(empId)}
              placeholder="أي مستخدم من أي قسم..."
            />
          </div>

          <div className="md:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={
                submitting ||
                !title.trim() ||
                !selectedDepartmentId ||
                !selectedEmployeeId ||
                !selectedDirectManagerId
              }
              className="bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PlusCircle className="w-4 h-4" />
              )}
              إسناد المهمة
            </button>
          </div>
        </form>

        {/* Persisted Tasks List */}
        {tasks.length === 0 ? (
          <div className="p-10 text-center border border-dashed border-slate-200 rounded-2xl text-xs font-bold text-slate-400">
            لا توجد مهام إدارية مسجلة حالياً. اختر القسم والموظف والمدير المباشر لإسناد أول مهمة.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
            {tasks.map((t) => {
              const isDone = t.status === "COMPLETED";
              const isPendingManager =
                t.status === "PENDING_MANAGER_CONFIRMATION";
              const isBusy = busyTaskId === t.id;
              return (
                <div key={t.id} className="p-4 space-y-3 text-xs bg-white">
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div
                        className={`font-black text-sm ${
                          isDone
                            ? "line-through text-slate-400"
                            : "text-slate-900"
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-slate-500">
                        {t.departmentName && (
                          <span className="px-2 py-0.5 rounded-md bg-[#dff0fc] text-[#0284c7] font-bold">
                            القسم: {t.departmentName}
                          </span>
                        )}
                        {t.assignedToName && (
                          <span>
                            الموظف المكلف:{" "}
                            <strong className="text-slate-800">
                              {t.assignedToName}
                            </strong>
                          </span>
                        )}
                        {t.directManagerName && (
                          <span className="inline-flex items-center gap-1 text-teal-700 font-bold">
                            <UserCheck className="w-3.5 h-3.5" />
                            المدير المباشر: {t.directManagerName}
                          </span>
                        )}
                        <span>•</span>
                        <span className="font-mono">{t.taskDate}</span>
                      </div>
                      {isPendingManager && (
                        <div className="mt-1 text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 font-bold">
                          <Clock className="w-3.5 h-3.5" />
                          في انتظار تأكيد المدير المباشر
                        </div>
                      )}
                      {isDone && t.confirmedByName && (
                        <div className="mt-1 text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2.5 py-1 rounded-lg inline-block font-bold">
                          ✓ تم التأكيد بواسطة: {t.confirmedByName}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isDone ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdateTaskStatus(t.id, "COMPLETED")
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isPendingManager ? "تأكيد التنفيذ" : "اعتماد الإنجاز"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdateTaskStatus(t.id, "PENDING")
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold flex items-center gap-1 transition cursor-pointer"
                          title="إعادة فتح المهمة"
                        >
                          <RotateCcw className="w-3 h-3" />
                          مكتملة
                        </button>
                      )}

                      {confirmDeleteId === t.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteTask(t.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            تأكيد
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            تراجع
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(t.id)}
                          title="حذف المهمة"
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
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
    </div>
  );
}
