'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createDepartmentAction,
  createJobPositionAction,
  deleteJobPositionAction,
} from "./actions";
import type { DepartmentJobPosition } from "@/lib/job-duties";
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";

interface DepartmentRecord {
  id: string;
  name: string;
  managerName?: string;
  description?: string;
}

interface SimpleEmployee {
  id: string;
  name: string;
  department?: string;
}

export default function DepartmentsClient({
  departments = [],
  jobPositions = [],
  employees = [],
}: {
  departments: DepartmentRecord[];
  jobPositions: DepartmentJobPosition[];
  employees: SimpleEmployee[];
}) {
  const router = useRouter();

  const [departmentsList, setDepartmentsList] =
    useState<DepartmentRecord[]>(departments);
  const [positions, setPositions] =
    useState<DepartmentJobPosition[]>(jobPositions);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState("ALL");
  const [coverageFilter, setCoverageFilter] = useState<
    "ALL" | "WITH_JOBS" | "NO_JOBS" | "WITH_EMPLOYEES"
  >("ALL");

  // Modals
  const [activeModal, setActiveModal] = useState<null | "DEPT" | "JOB">(null);
  const [modalError, setModalError] = useState("");

  // Add department form state
  const [name, setName] = useState("");
  const [managerName, setManagerName] = useState("");
  const [description, setDescription] = useState("");
  const [loadingDept, setLoadingDept] = useState(false);

  // Add job position form state
  const [jobDeptName, setJobDeptName] = useState(departments[0]?.name || "");
  const [jobTitle, setJobTitle] = useState("");
  const [loadingJob, setLoadingJob] = useState(false);

  // Inline delete confirm
  const [confirmDeletePosId, setConfirmDeletePosId] = useState<string | null>(null);
  const [deletingPosId, setDeletingPosId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setDepartmentsList(departments);
  }, [departments]);

  useEffect(() => {
    setPositions(jobPositions);
  }, [jobPositions]);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const openAddDeptModal = () => {
    setName("");
    setManagerName("");
    setDescription("");
    setModalError("");
    setActiveModal("DEPT");
  };

  const openAddJobModal = (preselectedDept?: string) => {
    setJobDeptName(
      preselectedDept ||
        (selectedDeptFilter !== "ALL"
          ? selectedDeptFilter
          : departmentsList[0]?.name || "")
    );
    setJobTitle("");
    setModalError("");
    setActiveModal("JOB");
  };

  const stats = useMemo(() => {
    const totalDepts = departmentsList.length;
    const totalJobs = positions.length;
    const assignedEmployees = employees.filter((e) => Boolean(e.department)).length;
    const emptyDepts = departmentsList.filter(
      (d) => !positions.some((p) => p.departmentName === d.name)
    ).length;
    return { totalDepts, totalJobs, assignedEmployees, emptyDepts };
  }, [departmentsList, positions, employees]);

  const filteredDepartments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return departmentsList.filter((dept) => {
      if (selectedDeptFilter !== "ALL" && dept.name !== selectedDeptFilter) {
        return false;
      }

      const deptJobs = positions.filter((p) => p.departmentName === dept.name);
      const empCount = employees.filter((e) => e.department === dept.name).length;

      if (coverageFilter === "WITH_JOBS" && deptJobs.length === 0) return false;
      if (coverageFilter === "NO_JOBS" && deptJobs.length > 0) return false;
      if (coverageFilter === "WITH_EMPLOYEES" && empCount === 0) return false;

      if (!q) return true;
      return (
        (dept.name || "").toLowerCase().includes(q) ||
        (dept.managerName || "").toLowerCase().includes(q) ||
        (dept.description || "").toLowerCase().includes(q) ||
        deptJobs.some((j) => (j.title || "").toLowerCase().includes(q))
      );
    });
  }, [
    departmentsList,
    positions,
    employees,
    searchQuery,
    selectedDeptFilter,
    coverageFilter,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedDeptFilter !== "ALL" ||
    coverageFilter !== "ALL";

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedDeptFilter("ALL");
    setCoverageFilter("ALL");
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setModalError("يرجى إدخال اسم القسم");
      return;
    }
    setLoadingDept(true);
    setModalError("");
    try {
      await createDepartmentAction({
        name: name.trim(),
        managerName: managerName.trim(),
        description: description.trim(),
      });
      const createdName = name.trim();
      setActiveModal(null);
      setName("");
      setManagerName("");
      setDescription("");
      if (!jobDeptName) setJobDeptName(createdName);
      showFeedback(
        "success",
        `تمت إضافة قسم «${createdName}» بنجاح، يمكنك الآن إضافة الوظائف التابعة له`
      );
      router.refresh();
    } catch (err: any) {
      setModalError(err?.message || "تعذر إضافة القسم");
    } finally {
      setLoadingDept(false);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobDeptName.trim()) {
      setModalError("يرجى اختيار القسم التابع له الوظيفة");
      return;
    }
    if (!jobTitle.trim()) {
      setModalError("يرجى إدخال اسم الوظيفة / المسمى الوظيفي");
      return;
    }
    setLoadingJob(true);
    setModalError("");
    try {
      const res = await createJobPositionAction({
        departmentName: jobDeptName.trim(),
        title: jobTitle.trim(),
      });
      if (res?.position) {
        setPositions((prev) => [res.position, ...prev]);
      }
      setActiveModal(null);
      setJobTitle("");
      showFeedback(
        "success",
        `تمت إضافة وظيفة «${res.position.title}» في قسم «${res.position.departmentName}» بنجاح`
      );
      router.refresh();
    } catch (err: any) {
      setModalError(err?.message || "تعذر إضافة الوظيفة");
    } finally {
      setLoadingJob(false);
    }
  };

  const handleDeleteJob = async (pos: DepartmentJobPosition) => {
    setDeletingPosId(pos.id);
    try {
      await deleteJobPositionAction(pos.id);
      setPositions((prev) => prev.filter((p) => p.id !== pos.id));
      setConfirmDeletePosId(null);
      showFeedback(
        "success",
        `تم حذف وظيفة «${pos.title}» من قسم «${pos.departmentName}»`
      );
      router.refresh();
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر حذف الوظيفة");
    } finally {
      setDeletingPosId(null);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">الأقسام والوظائف</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تنظيم أقسام المركز والمسميات الوظيفية التابعة لكل قسم لتظهر تلقائياً في شاشات الموظفين والمهام
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/hr/recruitment"
            className="bg-sky-50 hover:bg-sky-100 text-[#0284c7] border border-sky-200 px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4" />
            طلبات العمل والمقابلات
          </Link>
          <button
            type="button"
            onClick={() => openAddJobModal()}
            className="bg-slate-900 hover:bg-black text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Briefcase className="w-4 h-4" />
            إضافة وظيفة جديدة
          </button>
          <button
            type="button"
            onClick={openAddDeptModal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            إضافة قسم جديد
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold ${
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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">إجمالي الأقسام</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.totalDepts}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الوظائف المسجلة</span>
          <p className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1.5">
            {stats.totalJobs}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الموظفون المرتبطون بأقسام</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1.5">
            {stats.assignedEmployees}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">أقسام بدون وظائف بعد</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.emptyDepts}
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم القسم أو المشرف أو الوظيفة..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
              />
            </div>

            <select
              value={selectedDeptFilter}
              onChange={(e) => setSelectedDeptFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">جميع الأقسام ({departmentsList.length})</option>
              {departmentsList.map((dept) => (
                <option key={dept.id} value={dept.name}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: "ALL" as const, label: "الكل" },
              { id: "WITH_JOBS" as const, label: "بها وظائف" },
              { id: "NO_JOBS" as const, label: "بدون وظائف" },
              { id: "WITH_EMPLOYEES" as const, label: "بها موظفون" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCoverageFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  coverageFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs pt-0.5">
          <span className="text-slate-500 font-semibold">
            المعروض:{" "}
            <strong className="font-mono text-slate-900 tabular-nums">
              {filteredDepartments.length}
            </strong>{" "}
            من{" "}
            <strong className="font-mono text-slate-900 tabular-nums">
              {departmentsList.length}
            </strong>{" "}
            قسم
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-[#0284c7] hover:underline font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة تعيين الفلاتر
            </button>
          )}
        </div>
      </div>

      {/* Departments & Their Registered Jobs */}
      {filteredDepartments.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-12 text-center space-y-3">
          <p className="text-sm font-bold text-slate-600">
            {departmentsList.length === 0
              ? "لا توجد أقسام مضافة بعد"
              : "لا توجد أقسام مطابقة للفلاتر المحددة"}
          </p>
          {departmentsList.length === 0 ? (
            <button
              type="button"
              onClick={openAddDeptModal}
              className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة أول قسم
            </button>
          ) : (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              مسح الفلاتر
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDepartments.map((dept) => {
            const empCount = employees.filter(
              (e) => e.department === dept.name
            ).length;
            const deptJobs = positions.filter(
              (p) => p.departmentName === dept.name
            );
            const q = searchQuery.trim().toLowerCase();

            return (
              <div
                key={dept.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col"
              >
                <div className="p-5 border-b border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold flex items-center gap-1 tabular-nums">
                      <Users className="w-3.5 h-3.5 text-[#0284c7]" />
                      {empCount} موظف
                    </span>
                    <span className="font-semibold tabular-nums">
                      {deptJobs.length} وظيفة مسجلة
                    </span>
                  </div>
                  <h3 className="font-black text-base text-slate-900">
                    {dept.name}
                  </h3>
                  {dept.managerName && (
                    <p className="text-xs text-slate-500 font-semibold">
                      المشرف: {dept.managerName}
                    </p>
                  )}
                  {dept.description && (
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {dept.description}
                    </p>
                  )}
                </div>

                <div className="p-4 flex-1 space-y-2.5 bg-slate-50/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-600">
                      الوظائف المسجلة في هذا القسم
                    </span>
                    <button
                      type="button"
                      onClick={() => openAddJobModal(dept.name)}
                      className="text-[11px] font-bold text-[#0284c7] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      وظيفة
                    </button>
                  </div>

                  {deptJobs.length === 0 ? (
                    <div className="text-xs text-slate-400 py-2">
                      لم تُضف وظائف لهذا القسم بعد.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {deptJobs.map((pos) => {
                        const isMatch =
                          q.length > 0 &&
                          (pos.title || "").toLowerCase().includes(q);
                        return (
                          <li
                            key={pos.id}
                            className={`py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs ${
                              isMatch ? "text-[#0284c7]" : ""
                            }`}
                          >
                            <span
                              className={`font-bold ${
                                isMatch ? "text-[#0284c7]" : "text-slate-800"
                              }`}
                            >
                              {pos.title}
                            </span>

                            {confirmDeletePosId === pos.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={deletingPosId === pos.id}
                                  onClick={() => handleDeleteJob(pos)}
                                  className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePosId(null)}
                                  className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={deletingPosId === pos.id}
                                onClick={() => setConfirmDeletePosId(pos.id)}
                                title="حذف الوظيفة"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1: Add Department */}
      {activeModal === "DEPT" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <h2 className="text-base font-black text-slate-900">إضافة قسم جديد</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDept} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم القسم *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: قسم الأشعة / المعمل / التمريض..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  مشرف / رئيس القسم
                </label>
                <input
                  type="text"
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  placeholder="اسم المسؤول عن القسم..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  وصف القسم
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="نبذة مختصرة عن مهام القسم..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loadingDept}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {loadingDept ? "جاري الحفظ..." : "حفظ القسم الجديد"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add Job Position Inside a Department */}
      {activeModal === "JOB" && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
                  <Briefcase className="w-5 h-5" />
                </div>
                <h2 className="text-base font-black text-slate-900">
                  إضافة وظيفة جديدة داخل قسم
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateJob} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {departmentsList.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  لا توجد أقسام مضافة بعد. يرجى إضافة قسم جديد أولاً ثم إضافة الوظائف التابعة له.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      القسم التابع له الوظيفة *
                    </label>
                    <select
                      required
                      value={jobDeptName}
                      onChange={(e) => setJobDeptName(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر القسم --</option>
                      {departmentsList.map((dept) => (
                        <option key={dept.id || dept.name} value={dept.name}>
                          {dept.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      المسمى الوظيفي / اسم الوظيفة *
                    </label>
                    <input
                      type="text"
                      required
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="مثال: موظف استقبال أول / ممرضة عيادة / محاسب خزينة..."
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loadingJob || departmentsList.length === 0}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {loadingJob ? "جاري الإضافة..." : "حفظ الوظيفة في القسم"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
