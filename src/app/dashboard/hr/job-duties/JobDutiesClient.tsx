'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  DUTY_FREQUENCY_LABELS,
  DUTY_PRIORITY_LABELS,
  type DepartmentJobPosition,
  type DutyFrequency,
  type DutyPriority,
  type JobDescriptionRecord,
  type JobDutyItem,
} from "@/lib/job-duties";
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  AlertCircle,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import EmployeeSearchSelect from "@/components/EmployeeSearchSelect";

interface EmployeeSummary {
  id: string;
  fullName: string;
  email: string | null;
  department: string | null;
  jobTitle: string | null;
  role: string;
  isActive: boolean;
}

function createEmptyDuty(): JobDutyItem {
  return {
    id: crypto.randomUUID(),
    title: "",
    details: "",
    frequency: "daily",
    priority: "medium",
    points: 1,
  };
}

export default function JobDutiesClient() {
  const [jobDescriptions, setJobDescriptions] = useState<JobDescriptionRecord[]>(
    []
  );
  const [jobPositions, setJobPositions] = useState<DepartmentJobPosition[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Filters
  const [selectedDepartment, setSelectedDepartment] = useState<string>("all");
  const [search, setSearch] = useState<string>("");

  // Feedback banner
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDept, setFormDept] = useState<string>("");
  const [formJobTitle, setFormJobTitle] = useState<string>("");
  const [formSummary, setFormSummary] = useState<string>("");
  const [formResponsibilities, setFormResponsibilities] = useState<string>("");
  const [formDuties, setFormDuties] = useState<JobDutyItem[]>([
    createEmptyDuty(),
  ]);
  const [formEmployeeIds, setFormEmployeeIds] = useState<string[]>([]);
  const [formDirectManagerId, setFormDirectManagerId] = useState<string>("");
  const [showAllEmployees, setShowAllEmployees] = useState<boolean>(false);
  const [syncEmployeeProfiles, setSyncEmployeeProfiles] =
    useState<boolean>(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/hr/job-duties", { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحميل بيانات المهام الوظيفية",
        });
        return;
      }
      setJobDescriptions(
        Array.isArray(data?.jobDescriptions) ? data.jobDescriptions : []
      );
      setJobPositions(
        Array.isArray(data?.jobPositions) ? data.jobPositions : []
      );
      setDepartments(Array.isArray(data?.departments) ? data.departments : []);
      setEmployees(Array.isArray(data?.employees) ? data.employees : []);
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء الاتصال بالخادم",
      });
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

  const employeeMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const getJobsForDept = useCallback(
    (deptName: string) =>
      jobPositions.filter((p) => p.departmentName === deptName),
    [jobPositions]
  );

  const openCreateModal = (defaultDept?: string) => {
    setEditingId(null);
    const initialDept =
      defaultDept && defaultDept !== "all"
        ? defaultDept
        : departments[0] || "";
    const deptJobs = getJobsForDept(initialDept);
    setFormDept(initialDept);
    setFormJobTitle(deptJobs[0]?.title || "");
    setFormSummary("");
    setFormResponsibilities("");
    setFormDuties([createEmptyDuty()]);
    setFormEmployeeIds([]);
    setFormDirectManagerId("");
    setShowAllEmployees(false);
    setSyncEmployeeProfiles(true);
    setEditorOpen(true);
  };

  const openEditModal = (job: JobDescriptionRecord) => {
    setEditingId(job.id);
    setFormDept(job.departmentName);
    setFormJobTitle(job.jobTitle);
    setFormSummary(job.summary);
    setFormResponsibilities(job.responsibilities);
    setFormDuties(
      job.duties.length > 0
        ? job.duties.map((d) => ({ ...d }))
        : [createEmptyDuty()]
    );
    setFormEmployeeIds([...job.assignedEmployeeIds]);
    setFormDirectManagerId(job.directManagerId || "");
    setShowAllEmployees(false);
    setSyncEmployeeProfiles(true);
    setEditorOpen(true);
  };

  const resolvedFormDept = formDept.trim();

  const availableJobsForSelectedDept = useMemo(() => {
    const list = jobPositions
      .filter((p) => p.departmentName === resolvedFormDept)
      .map((p) => p.title);
    // Keep current editing job title visible if it was saved prior to deletion
    if (editingId && formJobTitle && !list.includes(formJobTitle)) {
      return [formJobTitle, ...list];
    }
    return list;
  }, [jobPositions, resolvedFormDept, editingId, formJobTitle]);

  const handleFormDeptChange = (nextDept: string) => {
    setFormDept(nextDept);
    const deptJobs = jobPositions.filter((p) => p.departmentName === nextDept);
    setFormJobTitle(deptJobs[0]?.title || "");
  };

  const departmentEmployees = useMemo(() => {
    if (!resolvedFormDept) return employees;
    const inDept = employees.filter(
      (e) => (e.department || "").trim() === resolvedFormDept
    );
    if (showAllEmployees || inDept.length === 0) return employees;
    // Always also include already-assigned employees so none get hidden
    const assignedSet = new Set(formEmployeeIds);
    const extras = employees.filter(
      (e) =>
        assignedSet.has(e.id) &&
        (e.department || "").trim() !== resolvedFormDept
    );
    return [...inDept, ...extras];
  }, [employees, resolvedFormDept, showAllEmployees, formEmployeeIds]);

  const toggleEmployeeSelection = (empId: string) => {
    setFormEmployeeIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const updateDutyField = (
    index: number,
    field: keyof JobDutyItem,
    value: string | number
  ) => {
    setFormDuties((prev) =>
      prev.map((d, i) => (i === index ? { ...d, [field]: value } : d))
    );
  };

  const addDutyRow = () => {
    setFormDuties((prev) => [...prev, createEmptyDuty()]);
  };

  const removeDutyRow = (index: number) => {
    setFormDuties((prev) =>
      prev.length <= 1 ? [createEmptyDuty()] : prev.filter((_, i) => i !== index)
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const deptName = resolvedFormDept;
    const cleanedDuties = formDuties
      .map((d) => ({ ...d, title: d.title.trim(), details: d.details.trim() }))
      .filter((d) => d.title.length > 0);

    if (!deptName || !formJobTitle.trim()) {
      setFeedback({
        type: "error",
        text: "يرجى اختيار القسم وإدخال المسمى الوظيفي",
      });
      return;
    }

    if (!formDirectManagerId) {
      setFeedback({
        type: "error",
        text: "اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)",
      });
      return;
    }

    if (!formSummary.trim() && cleanedDuties.length === 0) {
      setFeedback({
        type: "error",
        text: "يرجى إدخال التوصيف الوظيفي أو مهمة وظيفية واحدة على الأقل",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const method = editingId ? "PUT" : "POST";
      const res = await fetch("/api/hr/job-duties", {
        method,
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          id: editingId || undefined,
          departmentName: deptName,
          jobTitle: formJobTitle.trim(),
          summary: formSummary.trim(),
          responsibilities: formResponsibilities.trim(),
          duties: cleanedDuties,
          assignedEmployeeIds: formEmployeeIds,
          directManagerId: formDirectManagerId,
          syncEmployeeProfiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ التوصيف الوظيفي",
        });
        return;
      }

      setEditorOpen(false);
      setFeedback({
        type: "success",
        text: editingId
          ? "تم تحديث التوصيف الوظيفي ومزامنة المهام مع مساحات الموظفين المرتبطين"
          : "تم إنشاء التوصيف الوظيفي وربط المهام بمساحة الموظفين المختارين بنجاح",
      });
      await loadData();
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حفظ البيانات",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/job-duties?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حذف التوصيف الوظيفي",
        });
        return;
      }
      setConfirmDeleteId(null);
      setJobDescriptions((prev) => prev.filter((item) => item.id !== id));
      setFeedback({
        type: "success",
        text: "تم حذف التوصيف الوظيفي بنجاح",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حذف التوصيف الوظيفي",
      });
    } finally {
      setBusyId(null);
    }
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobDescriptions.filter((job) => {
      if (
        selectedDepartment !== "all" &&
        job.departmentName !== selectedDepartment
      ) {
        return false;
      }
      if (!q) return true;
      const empNames = job.assignedEmployeeIds
        .map((id) => employeeMap.get(id)?.fullName || "")
        .join(" ");
      const dutyTitles = job.duties.map((d) => d.title).join(" ");
      return (
        job.jobTitle.toLowerCase().includes(q) ||
        job.departmentName.toLowerCase().includes(q) ||
        job.summary.toLowerCase().includes(q) ||
        dutyTitles.toLowerCase().includes(q) ||
        empNames.toLowerCase().includes(q)
      );
    });
  }, [jobDescriptions, selectedDepartment, search, employeeMap]);

  const stats = useMemo(() => {
    const totalJobs = jobDescriptions.length;
    const totalDuties = jobDescriptions.reduce(
      (sum, j) => sum + j.duties.length,
      0
    );
    const linkedEmployeeSet = new Set<string>();
    for (const j of jobDescriptions) {
      for (const eid of j.assignedEmployeeIds) linkedEmployeeSet.add(eid);
    }
    return {
      totalJobs,
      totalDuties,
      linkedEmployees: linkedEmployeeSet.size,
    };
  }, [jobDescriptions]);

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الموارد البشرية</span>
            <span aria-hidden="true">/</span>
            <span>المهام الوظيفية</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-[#0284c7]" />
            <span>المهام الوظيفية والتوصيف الوظيفي</span>
          </h1>
          <p className="text-sm text-slate-500">
            إعداد التوصيف الوظيفي والمهام لكل وظيفة داخل كل قسم وربطها بالموظفين لتظهر تلقائياً في مساحتهم الخاصة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openCreateModal(selectedDepartment)}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition shadow-xs whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            توصيف وظيفي جديد
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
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

      {/* Job Descriptions List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm font-bold text-slate-400">
          جاري تحميل التوصيفات والمهام الوظيفية...
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-800">
            لا يوجد توصيف وظيفي مسجل في هذا القسم حتى الآن
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            أضف التوصيف الوظيفي لكل وظيفة داخل كل قسم واربطه بالموظف المختص لتظهر المهام الوظيفية مباشرة في مساحته الخاصة.
          </p>
          <button
            type="button"
            onClick={() => openCreateModal(selectedDepartment)}
            className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black transition"
          >
            <Plus className="w-4 h-4" />
            إضافة أول توصيف وظيفي
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredJobs.map((job) => {
            const linkedEmps = job.assignedEmployeeIds
              .map((id) => employeeMap.get(id))
              .filter((e): e is EmployeeSummary => Boolean(e));

            return (
              <div
                key={job.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
              >
                {/* Job Header */}
                <div className="p-5 border-b border-slate-100 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-bold text-[#0284c7]">
                        {job.departmentName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {job.duties.length} مهام وظيفية
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {linkedEmps.length} موظفين مرتبطين
                      </span>
                      {job.directManagerId && employeeMap.get(job.directManagerId) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-bold text-teal-700">
                            <UserCheck className="w-3.5 h-3.5" />
                            المدير المباشر:{" "}
                            {employeeMap.get(job.directManagerId)?.fullName}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-base font-black text-slate-900">
                      {job.jobTitle}
                    </h2>
                    {job.summary && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {job.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(job)}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-[#dff0fc] text-slate-700 hover:text-[#0284c7] text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      تعديل وربط الموظفين
                    </button>

                    {confirmDeleteId === job.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => handleDelete(job.id)}
                          className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition disabled:opacity-50 whitespace-nowrap"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-bold"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => setConfirmDeleteId(job.id)}
                        title="حذف التوصيف الوظيفي"
                        className="p-2 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Responsibilities (if provided) */}
                {job.responsibilities && (
                  <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100">
                    <div className="text-xs font-bold text-slate-700 mb-1">
                      المسؤوليات والصلاحيات ومؤشرات الأداء
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                      {job.responsibilities}
                    </p>
                  </div>
                )}

                {/* Duties + Linked Employees 2-column body */}
                <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-100">
                  {/* Duties list */}
                  <div className="lg:col-span-2 p-5 space-y-3">
                    <div className="text-xs font-black text-slate-800">
                      المهام الوظيفية المسندة لهذه الوظيفة
                    </div>
                    {job.duties.length === 0 ? (
                      <div className="text-xs text-slate-400">
                        لم يتم إدراج مهام تفصيلية بعد.
                      </div>
                    ) : (
                      <ol className="divide-y divide-slate-100">
                        {job.duties.map((duty, idx) => (
                          <li
                            key={duty.id}
                            className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-xs font-bold text-slate-900">
                                <span className="text-slate-400 ml-1.5 tabular-nums">
                                  {idx + 1}.
                                </span>
                                {duty.title}
                              </div>
                              {duty.details && (
                                <p className="text-xs text-slate-500 leading-relaxed">
                                  {duty.details}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0 whitespace-nowrap">
                              <span className="font-semibold text-slate-700">
                                {DUTY_FREQUENCY_LABELS[duty.frequency]}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-bold ${
                                  duty.priority === "high"
                                    ? "text-rose-600"
                                    : duty.priority === "medium"
                                    ? "text-amber-700"
                                    : "text-slate-500"
                                }`}
                              >
                                {DUTY_PRIORITY_LABELS[duty.priority]}
                              </span>
                              {Number(duty.points || 0) > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold font-mono tabular-nums text-emerald-700">
                                    +{duty.points} نقطة
                                  </span>
                                </>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  {/* Assigned Employees */}
                  <div className="p-5 space-y-3 bg-slate-50/40">
                    <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#0284c7]" />
                      <span>الموظفون المرتبطون بهذه الوظيفة</span>
                    </div>

                    {linkedEmps.length === 0 ? (
                      <div className="text-xs text-slate-500 space-y-2">
                        <p>لم يتم ربط أي موظف بهذه الوظيفة بعد.</p>
                        <button
                          type="button"
                          onClick={() => openEditModal(job)}
                          className="text-[#0284c7] hover:underline font-bold"
                        >
                          ربط موظفين الآن
                        </button>
                      </div>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {linkedEmps.map((emp) => (
                          <li
                            key={emp.id}
                            className="py-2 first:pt-0 last:pb-0 space-y-0.5"
                          >
                            <div className="text-xs font-bold text-slate-900">
                              {emp.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                              <span>{emp.department || job.departmentName}</span>
                              {emp.email && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span dir="ltr">{emp.email}</span>
                                </>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl shadow-xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                {editingId
                  ? "تعديل التوصيف والمهام الوظيفية"
                  : "إضافة توصيف ومهام وظيفية جديدة"}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="p-6 space-y-5 max-h-[80vh] overflow-y-auto"
            >
              {/* Department & Predefined Job Title Dropdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    القسم *
                  </label>
                  <select
                    value={formDept}
                    onChange={(e) => handleFormDeptChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800"
                    required
                  >
                    <option value="">اختر القسم...</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      الوظيفة / المسمى الوظيفي *
                    </label>
                    <Link
                      href="/dashboard/hr/departments"
                      className="text-[11px] font-bold text-[#0284c7] hover:underline"
                    >
                      إدارة الوظائف
                    </Link>
                  </div>
                  <select
                    value={formJobTitle}
                    onChange={(e) => setFormJobTitle(e.target.value)}
                    disabled={
                      !resolvedFormDept ||
                      availableJobsForSelectedDept.length === 0
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-bold text-slate-800 disabled:opacity-60"
                    required
                  >
                    {availableJobsForSelectedDept.length === 0 ? (
                      <option value="">
                        لا توجد وظائف مسجلة في هذا القسم
                      </option>
                    ) : (
                      <>
                        <option value="">اختر الوظيفة من القائمة...</option>
                        {availableJobsForSelectedDept.map((title) => (
                          <option key={title} value={title}>
                            {title}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {resolvedFormDept &&
                    availableJobsForSelectedDept.length === 0 && (
                      <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
                        يرجى إضافة وظائف لهذا القسم أولاً من{" "}
                        <Link
                          href="/dashboard/hr/departments"
                          className="underline font-bold"
                        >
                          شاشة الأقسام والوظائف
                        </Link>
                        .
                      </p>
                    )}
                </div>
              </div>

              {/* Mandatory Direct Manager (Any user from any department) */}
              <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-1.5">
                <label className="block text-xs font-black text-slate-800">
                  المدير المباشر لتأكيد تنفيذ المهام *
                </label>
                <EmployeeSearchSelect
                  employees={employees.filter((e) => e.isActive !== false)}
                  value={formDirectManagerId}
                  onChange={(empId) => setFormDirectManagerId(empId)}
                  placeholder="اختر المدير المباشر (أي مستخدم من أي قسم)..."
                  size="md"
                />
                <p className="text-[11px] text-slate-500">
                  اختيار إجباري — يمكن اختيار أي مستخدم من أي قسم ولا يشترط أن يكون من قسم الإدارة. عند تنفيذ الموظف للمهمة تُنشأ مهمة تأكيد تلقائية للمدير المباشر.
                </p>
              </div>

              {/* Job Description Summary */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  التوصيف الوظيفي العام *
                </label>
                <textarea
                  rows={2}
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  placeholder="وصف الدور الوظيفي والهدف الرئيسي للوظيفة داخل القسم..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800 resize-none"
                />
              </div>

              {/* Responsibilities & KPIs */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  المسؤوليات والصلاحيات ومؤشرات الأداء (اختياري)
                </label>
                <textarea
                  rows={2}
                  value={formResponsibilities}
                  onChange={(e) => setFormResponsibilities(e.target.value)}
                  placeholder="الصلاحيات الممنوحة، معايير الجودة، وحدود المسؤولية..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800 resize-none"
                />
              </div>

              {/* Structured Duties List */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black text-slate-800">
                    المهام الوظيفية التفصيلية (تظهر مباشرة في مساحة الموظف)
                  </label>
                  <button
                    type="button"
                    onClick={addDutyRow}
                    className="text-xs font-bold text-[#0284c7] hover:underline flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة مهمة أخرى
                  </button>
                </div>

                <div className="space-y-3">
                  {formDuties.map((duty, index) => (
                    <div
                      key={duty.id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                        <div className="md:col-span-5">
                          <input
                            type="text"
                            value={duty.title}
                            onChange={(e) =>
                              updateDutyField(index, "title", e.target.value)
                            }
                            placeholder={`عنوان المهمة رقم ${index + 1}...`}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
                          />
                        </div>

                        <div className="md:col-span-2">
                          <select
                            value={duty.frequency}
                            onChange={(e) =>
                              updateDutyField(
                                index,
                                "frequency",
                                e.target.value as DutyFrequency
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700"
                          >
                            <option value="daily">يومية</option>
                            <option value="weekly">أسبوعية</option>
                            <option value="monthly">شهرية</option>
                            <option value="as_needed">عند الحاجة</option>
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <select
                            value={duty.priority}
                            onChange={(e) =>
                              updateDutyField(
                                index,
                                "priority",
                                e.target.value as DutyPriority
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700"
                          >
                            <option value="high">قصوى</option>
                            <option value="medium">متوسطة</option>
                            <option value="normal">عادية</option>
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <div className="relative">
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              value={duty.points ?? 0}
                              onChange={(e) =>
                                updateDutyField(
                                  index,
                                  "points",
                                  Math.max(0, Number(e.target.value) || 0)
                                )
                              }
                              title="عدد نقاط الحافز عند تنفيذ هذه المهمة"
                              placeholder="النقاط"
                              className="w-full pl-10 pr-2.5 py-2 rounded-lg border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs font-mono tabular-nums font-bold text-emerald-700"
                            />
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                              نقطة
                            </span>
                          </div>
                        </div>

                        <div className="md:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeDutyRow(index)}
                            title="حذف المهمة"
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={duty.details}
                        onChange={(e) =>
                          updateDutyField(index, "details", e.target.value)
                        }
                        placeholder="تفاصيل وتعليمات تنفيذ المهمة (اختياري)..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white focus:border-[#0284c7] outline-none text-xs text-slate-700"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Employee Linking Section */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-slate-800">
                      ربط الموظفين بهذه الوظيفة ({formEmployeeIds.length} محدد)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      ستظهر المهام والتوصيف الوظيفي تلقائياً في شاشة «مساحتي» لكل موظف محدد
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllEmployees((v) => !v)}
                    className="text-xs font-bold text-[#0284c7] hover:underline whitespace-nowrap"
                  >
                    {showAllEmployees
                      ? "عرض موظفي القسم فقط"
                      : "عرض جميع موظفي المركز"}
                  </button>
                </div>

                {departmentEmployees.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    لا يوجد موظفون مسجلون حالياً. يمكنك إضافة موظفين من شاشة «الموظفين» ثم ربطهم هنا.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                    {departmentEmployees.map((emp) => {
                      const selected = formEmployeeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className={`p-3 rounded-xl border cursor-pointer transition flex items-start gap-2.5 ${
                            selected
                              ? "bg-[#dff0fc]/50 border-[#0284c7]"
                              : "bg-slate-50 border-slate-200 hover:bg-white"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleEmployeeSelection(emp.id)}
                            className="mt-0.5 accent-[#0284c7] w-4 h-4 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {emp.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {emp.department || "بدون قسم محدد"}
                              {emp.jobTitle ? ` · ${emp.jobTitle}` : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={syncEmployeeProfiles}
                    onChange={(e) => setSyncEmployeeProfiles(e.target.checked)}
                    className="accent-[#0284c7] w-4 h-4"
                  />
                  <span>
                    تحديث القسم والمسمى الوظيفي تلقائياً في ملف الموظفين المختارين
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black transition disabled:opacity-50"
                >
                  {saving
                    ? "جاري الحفظ والربط..."
                    : editingId
                    ? "حفظ التعديلات"
                    : "حفظ التوصيف وربط المهام"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
