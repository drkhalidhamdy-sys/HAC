'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { filterAndRankByName } from "@/lib/name-search";
import {
  AlertCircle,
  Banknote,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronLeft,
  Fingerprint,
  LayoutGrid,
  Mail,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import {
  canManageUsers,
  getDefaultPermissionsForRole,
  getRoleMeta,
  resolveEffectivePermissions,
  ROLE_DEFINITIONS,
  type UserPermissions,
} from "@/lib/permissions";
import { formatEGP } from "@/lib/safes";
import { useAuth } from "@/components/AuthProvider";
import EmployeePermissionsSection from "@/components/hr/EmployeePermissionsSection";

interface EmployeeItem {
  id: string;
  name: string;
  fullName?: string;
  email?: string;
  phone?: string;
  role: string;
  permissions?: UserPermissions | null;
  department?: string;
  jobTitle?: string;
  biometricId?: string;
  baseSalary?: number;
  salary?: number;
  avatarUrl?: string | null;
  isActive?: boolean;
  createdAt?: string | null;
}

function getEmployeeInitials(name?: string): string {
  const clean = (name || "").trim();
  if (!clean) return "م";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.trim();
}

interface DepartmentOption {
  id: string;
  name: string;
}

interface JobPositionOption {
  id: string;
  title: string;
  departmentName: string;
}

const FALLBACK_DEPARTMENTS: DepartmentOption[] = [
  { id: "1", name: "الاستقبال وخدمة العملاء" },
  { id: "2", name: "العيادات والتمريض" },
  { id: "3", name: "الحسابات والخزينة" },
  { id: "4", name: "الصيدلية والمخازن" },
  { id: "5", name: "الإدارة والشؤون الإدارية" },
];

export default function EmployeesClient({
  employees = [],
  departments = [],
  jobPositions = [],
}: {
  employees: EmployeeItem[];
  departments: DepartmentOption[];
  jobPositions: JobPositionOption[];
}) {
  const router = useRouter();
  const { dbUser, refreshDbUser } = useAuth();
  const canEditUserRoles = useMemo(
    () => Boolean(dbUser && canManageUsers(dbUser.role, dbUser.permissions, "edit")),
    [dbUser]
  );
  const [employeesList, setEmployeesList] = useState<EmployeeItem[]>(employees);

  // Filters & view mode (default: cards)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("hr_employees_view_mode");
      if (saved === "cards" || saved === "table") {
        setViewMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const changeViewMode = (mode: "cards" | "table") => {
    setViewMode(mode);
    try {
      window.localStorage.setItem("hr_employees_view_mode", mode);
    } catch {
      // ignore storage errors
    }
  };

  // Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);
  const effectiveDepartments =
    departments.length > 0 ? departments : FALLBACK_DEPARTMENTS;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState(effectiveDepartments[0]?.name || "");
  const [jobTitle, setJobTitle] = useState("");
  const [baseSalary, setBaseSalary] = useState("5000");
  const [role, setRole] = useState("EMPLOYEE");
  const [permissionsDraft, setPermissionsDraft] = useState<UserPermissions>(() =>
    getDefaultPermissionsForRole("EMPLOYEE")
  );
  const [biometricId, setBiometricId] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [loading, setLoading] = useState(false);
  const [modalError, setModalError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setEmployeesList(employees);
  }, [employees]);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const formDepartmentOptions = useMemo(() => {
    const list = [...effectiveDepartments];
    if (department && !list.some((d) => d.name === department)) {
      list.unshift({ id: `current-${department}`, name: department });
    }
    return list;
  }, [effectiveDepartments, department]);

  const availableJobsForForm = useMemo(
    () => jobPositions.filter((p) => p.departmentName === department),
    [jobPositions, department]
  );

  const closeModal = () => {
    setShowAddModal(false);
    setEditingEmployee(null);
    setModalError("");
  };

  const openAddModal = () => {
    const defaultDept =
      deptFilter !== "ALL"
        ? deptFilter
        : effectiveDepartments[0]?.name || "";
    const nextJobs = jobPositions.filter((p) => p.departmentName === defaultDept);
    setEditingEmployee(null);
    setName("");
    setPhone("");
    setEmail("");
    setDepartment(defaultDept);
    setJobTitle(nextJobs[0]?.title || "");
    setBaseSalary("5000");
    setRole("EMPLOYEE");
    setPermissionsDraft(getDefaultPermissionsForRole("EMPLOYEE"));
    setBiometricId("");
    setIsActive(true);
    setModalError("");
    setShowAddModal(true);
  };

  const openEditModal = (emp: EmployeeItem) => {
    const empRole = emp.role || "EMPLOYEE";
    setEditingEmployee(emp);
    setName(emp.name || emp.fullName || "");
    setPhone(emp.phone || "");
    setEmail(emp.email || "");
    setDepartment(emp.department || effectiveDepartments[0]?.name || "");
    setJobTitle(emp.jobTitle || "");
    setBaseSalary(String(Number(emp.baseSalary ?? emp.salary ?? 0)));
    setRole(empRole);
    setPermissionsDraft(resolveEffectivePermissions(empRole, emp.permissions));
    setBiometricId(emp.biometricId || "");
    setIsActive(emp.isActive !== false);
    setModalError("");
    setShowAddModal(true);
  };

  const handleRoleChange = (nextRole: string) => {
    setRole(nextRole);
    setPermissionsDraft(getDefaultPermissionsForRole(nextRole));
  };

  // Support direct ?modal=employee or ?new=1
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("modal") === "employee" || params.get("new") === "1") {
      const defaultDept = effectiveDepartments[0]?.name || "";
      const nextJobs = jobPositions.filter((p) => p.departmentName === defaultDept);
      setEditingEmployee(null);
      setDepartment(defaultDept);
      setJobTitle(nextJobs[0]?.title || "");
      setShowAddModal(true);
    }
  }, [effectiveDepartments, jobPositions]);

  const handleDeptChange = (nextDept: string) => {
    setDepartment(nextDept);
    const nextJobs = jobPositions.filter((p) => p.departmentName === nextDept);
    if (!editingEmployee) {
      setJobTitle(nextJobs[0]?.title || "");
    } else if (nextJobs.length > 0 && !nextJobs.some((p) => p.title === jobTitle)) {
      setJobTitle(nextJobs[0]?.title || jobTitle);
    }
  };

  // Dynamic filter dropdown options combining configured + existing employee values
  const filterDepartmentOptions = useMemo(() => {
    const set = new Set<string>();
    effectiveDepartments.forEach((d) => {
      if (d.name) set.add(d.name);
    });
    employeesList.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set);
  }, [effectiveDepartments, employeesList]);

  const filterJobOptions = useMemo(() => {
    const set = new Set<string>();
    jobPositions.forEach((p) => {
      if (deptFilter === "ALL" || p.departmentName === deptFilter) {
        if (p.title) set.add(p.title);
      }
    });
    employeesList.forEach((e) => {
      if (deptFilter === "ALL" || e.department === deptFilter) {
        if (e.jobTitle) set.add(e.jobTitle);
      }
    });
    return Array.from(set);
  }, [jobPositions, employeesList, deptFilter]);

  const filteredEmployees = useMemo(() => {
    const base = employeesList.filter((emp) => {
      if (deptFilter !== "ALL" && (emp.department || "") !== deptFilter) {
        return false;
      }
      if (jobFilter !== "ALL" && (emp.jobTitle || "") !== jobFilter) {
        return false;
      }
      if (roleFilter !== "ALL" && (emp.role || "") !== roleFilter) {
        return false;
      }
      const isEmpActive = emp.isActive !== false;
      if (statusFilter === "ACTIVE" && !isEmpActive) return false;
      if (statusFilter === "INACTIVE" && isEmpActive) return false;
      return true;
    });

    return filterAndRankByName(
      base,
      searchQuery,
      (emp) => [emp.name || emp.fullName],
      (emp) => [emp.phone, emp.email, emp.jobTitle, emp.department]
    );
  }, [employeesList, searchQuery, deptFilter, jobFilter, roleFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    deptFilter !== "ALL" ||
    jobFilter !== "ALL" ||
    roleFilter !== "ALL" ||
    statusFilter !== "ALL";

  const resetFilters = () => {
    setSearchQuery("");
    setDeptFilter("ALL");
    setJobFilter("ALL");
    setRoleFilter("ALL");
    setStatusFilter("ALL");
  };

  const stats = useMemo(() => {
    const activeCount = employeesList.filter((e) => e.isActive !== false).length;
    const deptsCount = new Set(
      employeesList.map((e) => e.department).filter(Boolean)
    ).size;
    const totalSalaries = filteredEmployees.reduce(
      (sum, e) => sum + Number(e.baseSalary ?? e.salary ?? 0),
      0
    );
    return {
      total: employeesList.length,
      activeCount,
      deptsCount,
      totalSalaries,
    };
  }, [employeesList, filteredEmployees]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setModalError("يرجى إدخال اسم الموظف بالكامل");
      return;
    }
    if (!department) {
      setModalError("يرجى اختيار القسم");
      return;
    }
    if (!editingEmployee && !jobTitle.trim()) {
      setModalError("يرجى إدخال أو اختيار الوظيفة / المسمى الوظيفي");
      return;
    }

    setLoading(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      if (editingEmployee) {
        const res = await fetch("/api/hr/employees", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            id: editingEmployee.id,
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            jobTitle: jobTitle.trim(),
            department,
            biometricId: biometricId.trim(),
            baseSalary: Number(baseSalary || 0),
            isActive,
            ...(canEditUserRoles
              ? { role, permissions: permissionsDraft }
              : {}),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "فشل تعديل بيانات الموظف");

        const updatedEmp: EmployeeItem = json.employee
          ? {
              ...editingEmployee,
              ...json.employee,
              name: json.employee.fullName || json.employee.name || name.trim(),
              fullName: json.employee.fullName || name.trim(),
              baseSalary: Number(json.employee.baseSalary ?? baseSalary ?? 0),
              permissions:
                json.employee.permissions ??
                (canEditUserRoles ? permissionsDraft : editingEmployee.permissions),
              isActive: json.employee.isActive !== false,
            }
          : {
              ...editingEmployee,
              name: name.trim(),
              fullName: name.trim(),
              phone: phone.trim(),
              email: email.trim() || editingEmployee.email,
              department,
              jobTitle: jobTitle.trim(),
              biometricId: biometricId.trim(),
              baseSalary: Number(baseSalary || 0),
              role: canEditUserRoles ? role : editingEmployee.role,
              permissions: canEditUserRoles ? permissionsDraft : editingEmployee.permissions,
              isActive,
            };

        setEmployeesList((prev) =>
          prev.map((item) => (item.id === editingEmployee.id ? updatedEmp : item))
        );
        const savedName = name.trim();
        const editedSelf = editingEmployee.id === dbUser?.id;
        closeModal();
        if (editedSelf) {
          await refreshDbUser();
        }
        router.refresh();
        showFeedback("success", `تم تعديل بيانات وصلاحيات الموظف «${savedName}» بنجاح`);
      } else {
        const res = await fetch("/api/hr/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            jobTitle: jobTitle.trim(),
            department,
            biometricId: biometricId.trim(),
            baseSalary: Number(baseSalary || 0),
            ...(canEditUserRoles
              ? { role, permissions: permissionsDraft }
              : { role: "EMPLOYEE" }),
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "فشل حفظ الموظف");

        if (json.employee) {
          setEmployeesList((prev) => [
            {
              ...json.employee,
              name: json.employee.fullName || json.employee.name || name.trim(),
              baseSalary: Number(json.employee.baseSalary ?? baseSalary ?? 0),
              permissions: json.employee.permissions ?? permissionsDraft,
              isActive: json.employee.isActive !== false,
            },
            ...prev,
          ]);
        }
        const addedName = name.trim();
        setBiometricId("");
        closeModal();
        router.refresh();
        showFeedback("success", `تمت إضافة الموظف «${addedName}» بنجاح`);
      }
    } catch (err: any) {
      setModalError(
        err?.message ||
          (editingEmployee ? "حدث خطأ أثناء تعديل بيانات الموظف" : "حدث خطأ أثناء إضافة الموظف")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (emp: EmployeeItem) => {
    setLoading(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/hr/employees?id=${encodeURIComponent(emp.id)}`, {
        method: "DELETE",
        headers: { ...authHeaders },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "فشل حذف الموظف");

      setConfirmDeleteId(null);
      setEmployeesList((prev) => prev.filter((item) => item.id !== emp.id));
      router.refresh();
      showFeedback(
        "success",
        `تم حذف الموظف «${emp.name || emp.fullName || emp.email}» بنجاح`
      );
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر حذف الموظف");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">إدارة فريق العمل والموظفين</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              استعراض وتصفية بيانات الموظفين، الأقسام، المسميات الوظيفية، والرواتب الأساسية
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة موظف جديد
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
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
          <span className="text-xs font-semibold text-slate-500">إجمالي الموظفين</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.total}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الموظفون النشطون</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1.5">
            {stats.activeCount}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الأقسام الفعّالة</span>
          <p className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1.5">
            {stats.deptsCount}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">
            إجمالي الرواتب (المعروضين)
          </span>
          <p
            className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5 text-right"
            dir="ltr"
          >
            {formatEGP(stats.totalSalaries)}
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search */}
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم أو الهاتف أو البريد أو الوظيفة..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          {/* Department Filter */}
          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setJobFilter("ALL");
            }}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الأقسام</option>
            {filterDepartmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          {/* Job Title Filter */}
          <select
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الوظائف</option>
            {filterJobOptions.map((job) => (
              <option key={job} value={job}>
                {job}
              </option>
            ))}
          </select>

          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الصلاحيات</option>
            {ROLE_DEFINITIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: "ALL" as const, label: "الكل" },
              { id: "ACTIVE" as const, label: "نشط" },
              { id: "INACTIVE" as const, label: "معطّل" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500 font-semibold">
              المعروض:{" "}
              <strong className="font-mono text-slate-900 tabular-nums">
                {filteredEmployees.length}
              </strong>{" "}
              من{" "}
              <strong className="font-mono text-slate-900 tabular-nums">
                {employeesList.length}
              </strong>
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
      </div>

      {/* Employees List (Cards / Table) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0284c7] shrink-0" />
            <span className="font-black text-sm text-slate-900">
              قائمة الموظفين المسجلين ({filteredEmployees.length})
            </span>
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
            role="tablist"
            aria-label="طريقة عرض الموظفين"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "cards"}
              onClick={() => changeViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "cards"
                  ? "bg-white text-[#0284c7] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              بطاقات
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "table"}
              onClick={() => changeViewMode("table")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "table"
                  ? "bg-white text-[#0284c7] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              جدول
            </button>
          </div>
        </div>

        {filteredEmployees.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-bold text-slate-600">
              {employeesList.length === 0
                ? "لا يوجد موظفون مسجلون حالياً"
                : "لا يوجد موظفون مطابقون للفلاتر المحددة"}
            </p>
            {employeesList.length === 0 ? (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة أول موظف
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
        ) : viewMode === "cards" ? (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 bg-slate-50/40">
            {filteredEmployees.map((emp) => {
              const roleMeta = getRoleMeta(emp.role);
              const active = emp.isActive !== false;
              const displayName = emp.name || emp.fullName || emp.email || "موظف";
              const subtitle = [emp.jobTitle || roleMeta.label, emp.department]
                .filter(Boolean)
                .join(" · ");
              const salaryValue = Number(emp.baseSalary ?? emp.salary ?? 0);

              return (
                <article
                  key={emp.id}
                  className="group bg-white rounded-2xl border border-slate-200/90 hover:border-[#0284c7] hover:shadow-md transition-all duration-150 flex flex-col justify-between overflow-hidden"
                >
                  {/* Clickable Card Surface */}
                  <Link
                    href={`/dashboard/hr/employees/${emp.id}`}
                    className="block p-5 space-y-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] focus-visible:ring-inset flex-1"
                  >
                    {/* Header: Avatar + Name + Status */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-[#dff0fc] text-[#0284c7] border border-sky-100 flex items-center justify-center font-black text-sm shrink-0 overflow-hidden">
                          {emp.avatarUrl ? (
                            <img
                              src={emp.avatarUrl}
                              alt={displayName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{getEmployeeInitials(displayName)}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 group-hover:text-[#0284c7] transition-colors truncate">
                            {displayName}
                          </h3>
                          <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                            {subtitle || "غير مصنف"}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-bold shrink-0 whitespace-nowrap pt-0.5 ${
                          active ? "text-emerald-700" : "text-slate-400"
                        }`}
                      >
                        {active ? "نشط" : "معطّل"}
                      </span>
                    </div>

                    {/* Key Details (clean hairline rows, zero pill clutter) */}
                    <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 text-slate-600">
                        <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          الهاتف
                        </span>
                        <span
                          className="font-mono font-semibold text-slate-800 tabular-nums truncate"
                          dir="ltr"
                        >
                          {emp.phone || "—"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-slate-600">
                        <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                          <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                          الصلاحية
                        </span>
                        <span className="font-semibold text-slate-700 truncate">
                          {roleMeta.label}
                        </span>
                      </div>

                      {emp.email && (
                        <div className="flex items-center justify-between gap-2 text-slate-600">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                            <Mail className="w-3.5 h-3.5 text-slate-400" />
                            البريد
                          </span>
                          <span
                            className="font-mono text-[11px] text-slate-500 truncate max-w-[180px]"
                            dir="ltr"
                            title={emp.email}
                          >
                            {emp.email}
                          </span>
                        </div>
                      )}

                      {emp.biometricId && (
                        <div className="flex items-center justify-between gap-2 text-slate-600">
                          <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                            <Fingerprint className="w-3.5 h-3.5 text-teal-600" />
                            رقم البصمة
                          </span>
                          <span className="font-mono font-bold text-teal-700 tabular-nums">
                            {emp.biometricId}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Salary Highlight */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">
                        الراتب الأساسي
                      </span>
                      <span
                        className="text-sm font-black font-mono text-slate-900 tabular-nums"
                        dir="ltr"
                      >
                        {salaryValue.toLocaleString()} EGP
                      </span>
                    </div>
                  </Link>

                  {/* Card Footer Actions */}
                  <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                    <Link
                      href={`/dashboard/hr/employees/${emp.id}`}
                      className="inline-flex items-center gap-1 text-xs font-black text-[#0284c7] hover:text-[#0369a1] whitespace-nowrap"
                    >
                      <span>فتح ملف الموظف</span>
                      <ChevronLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
                    </Link>

                    {confirmDeleteId === emp.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleDelete(emp)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 hover:text-[#0284c7] text-slate-700 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                          title="تعديل بيانات الموظف"
                        >
                          <Pencil className="w-3 h-3" />
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(emp.id)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                          title="حذف الموظف"
                          aria-label={`حذف ${displayName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                <tr>
                  <th className="p-4">اسم الموظف</th>
                  <th className="p-4">الهاتف</th>
                  <th className="p-4">القسم</th>
                  <th className="p-4">الوظيفة / المسمى</th>
                  <th className="p-4">دور الصلاحية</th>
                  <th className="p-4">الراتب الأساسي</th>
                  <th className="p-4">الحالة</th>
                  <th className="p-4">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp) => {
                  const roleMeta = getRoleMeta(emp.role);
                  const active = emp.isActive !== false;
                  const displayName = emp.name || emp.fullName || emp.email || "موظف";
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="p-4">
                        <Link
                          href={`/dashboard/hr/employees/${emp.id}`}
                          className="group inline-flex items-center gap-2.5"
                        >
                          <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center font-black text-xs shrink-0 overflow-hidden">
                            {emp.avatarUrl ? (
                              <img
                                src={emp.avatarUrl}
                                alt={displayName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span>{getEmployeeInitials(displayName)}</span>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-sm group-hover:text-[#0284c7] group-hover:underline">
                              {displayName}
                            </div>
                            {emp.email && (
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                {emp.email}
                              </div>
                            )}
                            {emp.biometricId && (
                              <div className="text-[11px] text-teal-700 font-mono font-bold mt-0.5">
                                رقم البصمة: {emp.biometricId}
                              </div>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className="p-4 text-slate-600 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {emp.phone || "—"}
                        </span>
                      </td>
                      <td className="p-4 text-slate-700 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#0284c7]" />
                          {emp.department || "—"}
                        </span>
                      </td>
                      <td className="p-4 font-semibold text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                          {emp.jobTitle || "—"}
                        </span>
                      </td>
                      <td className="p-4 font-semibold text-slate-600">
                        {roleMeta.label}
                      </td>
                      <td className="p-4 font-mono font-black text-slate-900 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                          {Number(emp.baseSalary ?? emp.salary ?? 0).toLocaleString()} ج.م
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`text-xs font-bold ${
                            active ? "text-emerald-700" : "text-slate-400"
                          }`}
                        >
                          {active ? "نشط" : "معطّل"}
                        </span>
                      </td>
                      <td className="p-4">
                        {confirmDeleteId === emp.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => handleDelete(emp)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/dashboard/hr/employees/${emp.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 hover:text-[#0284c7] text-slate-700 text-[11px] font-bold transition whitespace-nowrap"
                            >
                              الملف
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => openEditModal(emp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 hover:text-[#0284c7] text-slate-700 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                              title="تعديل بيانات الموظف"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(emp.id)}
                              className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 cursor-pointer"
                              title="حذف الموظف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Employee Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                  {editingEmployee ? (
                    <Pencil className="w-4 h-4" />
                  ) : (
                    <UserPlus className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    {editingEmployee ? "تعديل بيانات الموظف" : "إضافة موظف جديد"}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {editingEmployee
                      ? "تحديث بيانات الموظف، القسم، المسمى الوظيفي، الراتب الأساسي، وحالة الحساب"
                      : "يُربط الموظف تلقائياً بسجل الحضور والانصراف وكشوف الرواتب والسلف"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اسم الموظف بالكامل *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="الاسم الثلاثي"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    رقم الهاتف
                  </label>
                  <input
                    type="text"
                    placeholder="01xxxxxxxxx"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-right focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    القسم *
                  </label>
                  <select
                    required
                    value={department}
                    onChange={(e) => handleDeptChange(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- اختر القسم (إجباري) --</option>
                    {formDepartmentOptions.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الوظيفة / المسمى الوظيفي *
                  </label>
                  {availableJobsForForm.length > 0 ? (
                    <select
                      required={!editingEmployee}
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      disabled={!department}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold disabled:opacity-60 focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الوظيفة --</option>
                      {jobTitle &&
                        !availableJobsForForm.some((pos) => pos.title === jobTitle) && (
                          <option value={jobTitle}>{jobTitle}</option>
                        )}
                      {availableJobsForForm.map((pos) => (
                        <option key={pos.id} value={pos.title}>
                          {pos.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required={!editingEmployee}
                      placeholder="اكتب المسمى الوظيفي"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold focus:outline-none focus:border-[#0284c7]"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الراتب الأساسي (ج.م)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={baseSalary}
                    onChange={(e) => setBaseSalary(e.target.value)}
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    دور الصلاحية في النظام
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChange(e.target.value)}
                    disabled={editingEmployee?.role === "SUPER_ADMIN" || !canEditUserRoles}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:opacity-60 focus:outline-none focus:border-[#0284c7]"
                  >
                    {ROLE_DEFINITIONS.filter(
                      (r) =>
                        r.id !== "SUPER_ADMIN" ||
                        editingEmployee?.role === "SUPER_ADMIN" ||
                        dbUser?.role === "SUPER_ADMIN"
                    ).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    رقم الموظف على جهاز البصمة (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="مثال: 101"
                    value={biometricId}
                    onChange={(e) => setBiometricId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-right focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                {editingEmployee && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      حالة الموظف
                    </label>
                    <select
                      value={isActive ? "ACTIVE" : "INACTIVE"}
                      onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
                      disabled={editingEmployee.role === "SUPER_ADMIN"}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold disabled:opacity-60 focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="ACTIVE">نشط</option>
                      <option value="INACTIVE">معطّل</option>
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    البريد الإلكتروني (اختياري)
                  </label>
                  <input
                    type="email"
                    placeholder="يُنشأ تلقائياً إذا تُرك فارغاً"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <EmployeePermissionsSection
                  role={role}
                  permissions={permissionsDraft}
                  onChangePermissions={setPermissionsDraft}
                  onResetToRoleDefaults={() =>
                    setPermissionsDraft(getDefaultPermissionsForRole(role))
                  }
                  canEditPermissions={canEditUserRoles}
                  isSuperAdminTarget={editingEmployee?.role === "SUPER_ADMIN"}
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  {editingEmployee ? (
                    <Pencil className="w-3.5 h-3.5" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  {loading
                    ? "جاري الحفظ..."
                    : editingEmployee
                      ? "حفظ التعديلات"
                      : "حفظ الموظف"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
