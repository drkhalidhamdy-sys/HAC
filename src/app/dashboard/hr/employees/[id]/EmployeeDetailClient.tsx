'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Fingerprint,
  GraduationCap,
  Mail,
  Pencil,
  Phone,
  Printer,
  ScanFace,
  Shield,
  Sparkles,
  TrendingUp,
  UserCheck,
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
import FaceEnrollmentModal from "@/components/hr/FaceEnrollmentModal";
import EmployeePermissionsSection from "@/components/hr/EmployeePermissionsSection";

interface EmployeeProfile {
  id: string;
  name: string;
  fullName: string;
  username?: string;
  email: string;
  phone: string;
  role: string;
  permissions?: UserPermissions | null;
  department: string;
  jobTitle: string;
  biometricId: string;
  faceEnrolled?: boolean;
  faceSampleCount?: number;
  baseSalary: number;
  avatarUrl: string | null;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

interface AttendanceRecord {
  id: string;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
  status: string;
  source: string;
  deviceName?: string | null;
  notes?: string | null;
}

interface IncentiveRecord {
  id: string;
  type: string;
  title: string;
  amount: number;
  month: string;
  status: string;
  notes?: string | null;
  createdAt?: string | null;
}

interface PointRecord {
  id: string;
  sourceType: string;
  title: string;
  points: number;
  pointValueSnapshot: number;
  month: string;
  notes?: string | null;
  createdAt?: string | null;
}

interface TaskRecord {
  id: string;
  title: string;
  description?: string | null;
  priority: string;
  status: string;
  points: number;
  taskDate: string;
  dueTime?: string | null;
}

interface ScheduleRecord {
  id: string;
  day: string;
  shiftType: string;
  startTime: string;
  endTime: string;
  location?: string | null;
  notes?: string | null;
}

interface PerformanceRecord {
  id: string;
  period: string;
  attendanceScore: number;
  qualityScore: number;
  productivityScore: number;
  teamworkScore: number;
  overallScore: number;
  grade: string;
  goals?: string | null;
  reviewerNotes?: string | null;
}

interface TrainingRecord {
  id: string;
  title: string;
  provider?: string | null;
  category: string;
  startDate?: string | null;
  endDate?: string | null;
  hours: number;
  cost: number;
  status: string;
  certificateNo?: string | null;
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

const WEEK_DAYS = [
  { key: "sat", label: "السبت" },
  { key: "sun", label: "الأحد" },
  { key: "mon", label: "الإثنين" },
  { key: "tue", label: "الثلاثاء" },
  { key: "wed", label: "الأربعاء" },
  { key: "thu", label: "الخميس" },
  { key: "fri", label: "الجمعة" },
];

const SHIFT_LABELS: Record<string, string> = {
  morning: "صباحي",
  evening: "مسائي",
  full: "كامل",
  night: "ليلي",
  off: "إجازة أسبوعية",
};

const ATTENDANCE_STATUS: Record<string, { label: string; tone: string }> = {
  PRESENT: { label: "حاضر", tone: "text-emerald-700" },
  LATE: { label: "متأخر", tone: "text-amber-700" },
  INCOMPLETE: { label: "غير مكتمل", tone: "text-slate-600" },
  ABSENT: { label: "غائب", tone: "text-rose-700" },
  LEAVE: { label: "إجازة", tone: "text-[#0284c7]" },
};

const INCENTIVE_TYPE: Record<string, { label: string; isDeduction: boolean }> = {
  BONUS: { label: "مكافأة", isDeduction: false },
  ALLOWANCE: { label: "بدل", isDeduction: false },
  PENALTY: { label: "جزاء", isDeduction: true },
  DEDUCTION: { label: "خصم", isDeduction: true },
};

const TASK_STATUS: Record<string, { label: string; tone: string }> = {
  COMPLETED: { label: "منجزة", tone: "text-emerald-700" },
  IN_PROGRESS: { label: "قيد التنفيذ", tone: "text-[#0284c7]" },
  PENDING_MANAGER_CONFIRMATION: { label: "بانتظار الاعتماد", tone: "text-amber-700" },
  PENDING: { label: "قيد الانتظار", tone: "text-slate-500" },
  CANCELLED: { label: "ملغاة", tone: "text-rose-600" },
};

const GRADE_LABELS: Record<string, string> = {
  EXCELLENT: "ممتاز",
  VERY_GOOD: "جيد جداً",
  GOOD: "جيد",
  NEEDS_IMPROVEMENT: "يحتاج تحسين",
};

const TRAINING_STATUS: Record<string, string> = {
  COMPLETED: "مكتمل",
  IN_PROGRESS: "جارٍ",
  PLANNED: "مجدول",
  CANCELLED: "ملغى",
};

function getInitials(name?: string): string {
  const clean = (name || "").trim();
  if (!clean) return "م";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.trim();
}

function formatDateYMD(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatTimeHM(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatMinutesAsHours(mins: number): string {
  if (!mins || mins <= 0) return "0 س";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} د`;
  if (m === 0) return `${h} س`;
  return `${h} س ${m} د`;
}

export default function EmployeeDetailClient({
  employee: initialEmployee,
  attendance,
  incentives,
  points,
  tasks,
  schedules,
  performances,
  trainings,
  departments,
  jobPositions,
}: {
  employee: EmployeeProfile;
  attendance: AttendanceRecord[];
  incentives: IncentiveRecord[];
  points: PointRecord[];
  tasks: TaskRecord[];
  schedules: ScheduleRecord[];
  performances: PerformanceRecord[];
  trainings: TrainingRecord[];
  departments: DepartmentOption[];
  jobPositions: JobPositionOption[];
}) {
  const router = useRouter();
  const { dbUser, refreshDbUser } = useAuth();
  const canEditUserRoles = useMemo(
    () => Boolean(dbUser && canManageUsers(dbUser.role, dbUser.permissions, "edit")),
    [dbUser]
  );
  const [employee, setEmployee] = useState<EmployeeProfile>(initialEmployee);
  const [activeTab, setActiveTab] = useState<
    "overview" | "attendance" | "incentives" | "tasks"
  >("overview");

  // Edit & Face Enrollment modal states
  const [showEditModal, setShowEditModal] = useState(false);
  const [showFaceModal, setShowFaceModal] = useState(false);
  const [name, setName] = useState(initialEmployee.fullName);
  const [phone, setPhone] = useState(initialEmployee.phone);
  const [email, setEmail] = useState(initialEmployee.email);
  const [department, setDepartment] = useState(initialEmployee.department);
  const [jobTitle, setJobTitle] = useState(initialEmployee.jobTitle);
  const [baseSalary, setBaseSalary] = useState(String(initialEmployee.baseSalary));
  const [role, setRole] = useState(initialEmployee.role);
  const [permissionsDraft, setPermissionsDraft] = useState<UserPermissions>(() =>
    resolveEffectivePermissions(initialEmployee.role, initialEmployee.permissions)
  );
  const [biometricId, setBiometricId] = useState(initialEmployee.biometricId);
  const [isActive, setIsActive] = useState(initialEmployee.isActive);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const roleMeta = getRoleMeta(employee.role);

  const departmentOptions = useMemo(() => {
    const list = [...departments];
    if (department && !list.some((d) => d.name === department)) {
      list.unshift({ id: `current-${department}`, name: department });
    }
    return list;
  }, [departments, department]);

  const availableJobs = useMemo(
    () => jobPositions.filter((p) => p.departmentName === department),
    [jobPositions, department]
  );

  const summary = useMemo(() => {
    const presentDays = attendance.filter(
      (a) => a.status === "PRESENT" || a.status === "LATE"
    ).length;
    const totalWorkedMinutes = attendance.reduce(
      (sum, a) => sum + Number(a.workedMinutes || 0),
      0
    );
    const totalLateMinutes = attendance.reduce(
      (sum, a) => sum + Number(a.lateMinutes || 0),
      0
    );

    const netIncentives = incentives.reduce((sum, item) => {
      const meta = INCENTIVE_TYPE[item.type];
      const amount = Number(item.amount || 0);
      return meta?.isDeduction ? sum - amount : sum + amount;
    }, 0);

    const totalPoints = points.reduce((sum, p) => sum + Number(p.points || 0), 0);
    const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;
    const latestPerformance = performances[0] || null;

    return {
      presentDays,
      totalWorkedMinutes,
      totalLateMinutes,
      netIncentives,
      totalPoints,
      completedTasks,
      totalTasks: tasks.length,
      latestPerformance,
    };
  }, [attendance, incentives, points, tasks, performances]);

  const scheduleByDay = useMemo(() => {
    const map = new Map<string, ScheduleRecord>();
    schedules.forEach((s) => map.set(s.day, s));
    return map;
  }, [schedules]);

  const openEdit = () => {
    const empRole = employee.role || "EMPLOYEE";
    setName(employee.fullName || employee.name);
    setPhone(employee.phone || "");
    setEmail(employee.email || "");
    setDepartment(employee.department || "");
    setJobTitle(employee.jobTitle || "");
    setBaseSalary(String(employee.baseSalary || 0));
    setRole(empRole);
    setPermissionsDraft(resolveEffectivePermissions(empRole, employee.permissions));
    setBiometricId(employee.biometricId || "");
    setIsActive(employee.isActive !== false);
    setModalError("");
    setShowEditModal(true);
  };

  const handleRoleChange = (nextRole: string) => {
    setRole(nextRole);
    setPermissionsDraft(getDefaultPermissionsForRole(nextRole));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setModalError("يرجى إدخال اسم الموظف بالكامل");
      return;
    }
    if (!department) {
      setModalError("يرجى اختيار القسم");
      return;
    }

    setSaving(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/hr/employees", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: employee.id,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          department,
          jobTitle: jobTitle.trim(),
          biometricId: biometricId.trim(),
          baseSalary: Number(baseSalary || 0),
          isActive,
          ...(canEditUserRoles
            ? { role, permissions: permissionsDraft }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "تعذر تحديث بيانات الموظف");

      const updated = json.employee;
      setEmployee((prev) => ({
        ...prev,
        name: updated?.fullName || name.trim(),
        fullName: updated?.fullName || name.trim(),
        phone: updated?.phone ?? phone.trim(),
        email: updated?.email ?? email.trim(),
        department: updated?.department ?? department,
        jobTitle: updated?.jobTitle ?? jobTitle.trim(),
        biometricId: updated?.biometricId ?? biometricId.trim(),
        baseSalary: Number(updated?.baseSalary ?? baseSalary ?? 0),
        role: updated?.role ?? (canEditUserRoles ? role : prev.role),
        permissions:
          updated?.permissions ??
          (canEditUserRoles ? permissionsDraft : prev.permissions),
        isActive: updated?.isActive !== undefined ? updated.isActive !== false : isActive,
      }));
      setShowEditModal(false);
      if (employee.id === dbUser?.id) {
        await refreshDbUser();
      }
      setFeedback({ type: "success", text: "تم تحديث بيانات وصلاحيات الموظف بنجاح" });
      router.refresh();
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ أثناء حفظ التعديلات");
    } finally {
      setSaving(false);
    }
  };

  const subtitle = [employee.jobTitle || roleMeta.label, employee.department]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2 text-xs">
          <Link
            href="/dashboard/hr/employees"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] text-slate-700 font-bold transition whitespace-nowrap"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            العودة لقائمة الموظفين
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFaceModal(true)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              employee.faceEnrolled
                ? "bg-emerald-50 border-emerald-200 hover:bg-emerald-100 text-emerald-800"
                : "bg-teal-50 border-teal-200 hover:bg-teal-100 text-teal-800"
            }`}
          >
            <ScanFace className="w-3.5 h-3.5" />
            {employee.faceEnrolled ? "تحديث بصمة الوجه" : "تسجيل بصمة الوجه"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة الملف
          </button>
          <button
            type="button"
            onClick={openEdit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-black shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            تعديل البيانات
          </button>
        </div>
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

      {/* Employee Profile Header Card */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-[#dff0fc] text-[#0284c7] border border-sky-100 flex items-center justify-center font-black text-xl shrink-0 overflow-hidden">
              {employee.avatarUrl ? (
                <img
                  src={employee.avatarUrl}
                  alt={employee.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{getInitials(employee.fullName)}</span>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-black text-slate-900 truncate">
                  {employee.fullName}
                </h1>
                <span
                  className={`text-xs font-bold ${
                    employee.isActive ? "text-emerald-700" : "text-slate-400"
                  }`}
                >
                  · {employee.isActive ? "نشط" : "معطّل"}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-500 mt-1">
                {subtitle || "غير محدد"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 md:text-left">
            <div>
              <div className="text-[11px] font-semibold text-slate-400">دور الصلاحية</div>
              <div className="font-bold text-slate-800 mt-0.5 inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#0284c7]" />
                {roleMeta.label}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-400">تاريخ التسجيل</div>
              <div className="font-mono font-bold text-slate-800 tabular-nums mt-0.5">
                {formatDateYMD(employee.createdAt)}
              </div>
            </div>
          </div>
        </div>

        {/* Contact & Identity Hairline Bar */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-slate-400" />
            {employee.phone ? (
              <a
                href={`tel:${employee.phone}`}
                dir="ltr"
                className="font-mono font-semibold text-slate-800 hover:text-[#0284c7] tabular-nums"
              >
                {employee.phone}
              </a>
            ) : (
              <span className="text-slate-400">لا يوجد رقم هاتف</span>
            )}
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-slate-400" />
            {employee.email ? (
              <a
                href={`mailto:${employee.email}`}
                dir="ltr"
                className="font-mono text-slate-700 hover:text-[#0284c7]"
              >
                {employee.email}
              </a>
            ) : (
              <span className="text-slate-400">لا يوجد بريد إلكتروني</span>
            )}
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#0284c7]" />
            <span className="font-semibold text-slate-700">
              {employee.department || "بدون قسم"}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Fingerprint className="w-3.5 h-3.5 text-teal-600" />
            <span className="font-mono font-bold text-teal-700 tabular-nums">
              {employee.biometricId ? `بصمة #${employee.biometricId}` : "غير مربوط بالبصمة"}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5">
            <ScanFace
              className={`w-3.5 h-3.5 ${
                employee.faceEnrolled ? "text-emerald-600" : "text-slate-400"
              }`}
            />
            <span
              className={`font-bold ${
                employee.faceEnrolled ? "text-emerald-700" : "text-slate-400"
              }`}
            >
              {employee.faceEnrolled
                ? `بصمة الوجه مسجلة (${employee.faceSampleCount || 3} زوايا)`
                : "بصمة الوجه غير مسجلة"}
            </span>
          </span>
        </div>
      </section>

      {/* 4-Column KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>الراتب الأساسي</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <p
            className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-2 text-right"
            dir="ltr"
          >
            {formatEGP(employee.baseSalary)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">الراتب الشهري المعتمد</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>الحضور (آخر 30 سجل)</span>
            <UserCheck className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-2">
            {summary.presentDays}{" "}
            <span className="text-xs font-bold text-slate-400">يوم</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            ساعات العمل: {formatMinutesAsHours(summary.totalWorkedMinutes)}
            {summary.totalLateMinutes > 0
              ? ` · تأخير ${summary.totalLateMinutes} د`
              : ""}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>صافي الحوافز والنقاط</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <p
            className={`text-2xl font-black font-mono tabular-nums mt-2 text-right ${
              summary.netIncentives >= 0 ? "text-emerald-700" : "text-rose-700"
            }`}
            dir="ltr"
          >
            {summary.netIncentives >= 0 ? "+" : ""}
            {formatEGP(summary.netIncentives)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            رصيد النقاط:{" "}
            <strong className="font-mono text-slate-800 tabular-nums">
              {summary.totalPoints}
            </strong>{" "}
            نقطة
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>المهام والتقييم</span>
            <TrendingUp className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-2">
            {summary.completedTasks}
            <span className="text-sm font-bold text-slate-400">
              {" "}
              / {summary.totalTasks}
            </span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.latestPerformance
              ? `آخر تقييم: ${summary.latestPerformance.overallScore}% (${
                  GRADE_LABELS[summary.latestPerformance.grade] ||
                  summary.latestPerformance.grade
                })`
              : "مهام منجزة من إجمالي المهام"}
          </p>
        </div>
      </section>

      {/* Tabs Container */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl"
            role="tablist"
          >
            {[
              { id: "overview" as const, label: "نظرة عامة وجدول العمل" },
              {
                id: "attendance" as const,
                label: `الحضور والانصراف (${attendance.length})`,
              },
              {
                id: "incentives" as const,
                label: `الحوافز والنقاط (${incentives.length + points.length})`,
              },
              {
                id: "tasks" as const,
                label: `المهام والأداء (${tasks.length + performances.length + trainings.length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? "bg-white text-[#0284c7] shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: Overview & Weekly Schedule */}
        {activeTab === "overview" && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Weekly Schedule */}
              <div className="lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#0284c7]" />
                    جدول المناوبات الأسبوعي
                  </h2>
                  <Link
                    href="/dashboard/hr/shifts"
                    className="text-xs font-bold text-[#0284c7] hover:underline"
                  >
                    إدارة الجداول
                  </Link>
                </div>

                {schedules.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-600">
                      لا يوجد جدول مناوبات مسجل لهذا الموظف بعد
                    </p>
                    <Link
                      href="/dashboard/hr/shifts"
                      className="inline-flex items-center gap-1.5 text-xs font-black text-[#0284c7] hover:underline"
                    >
                      تعيين جدول عمل للموظف
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    {WEEK_DAYS.map((day) => {
                      const entry = scheduleByDay.get(day.key);
                      const isOff = !entry || entry.shiftType === "off";
                      return (
                        <div
                          key={day.key}
                          className={`p-3.5 rounded-xl border ${
                            isOff
                              ? "border-slate-100 bg-slate-50/70"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="text-xs font-black text-slate-900">
                            {day.label}
                          </div>
                          {entry ? (
                            <div className="mt-1.5 space-y-0.5">
                              <div
                                className={`text-xs font-bold ${
                                  isOff ? "text-slate-400" : "text-[#0284c7]"
                                }`}
                              >
                                {SHIFT_LABELS[entry.shiftType] || entry.shiftType}
                              </div>
                              {!isOff && (
                                <div
                                  className="text-[11px] font-mono text-slate-600 tabular-nums"
                                  dir="ltr"
                                >
                                  {entry.startTime} — {entry.endTime}
                                </div>
                              )}
                              {entry.location && (
                                <div className="text-[11px] text-slate-400 truncate">
                                  {entry.location}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 mt-1.5">
                              غير محدد
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Employee Quick Summary & HR Links */}
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-3">
                  <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-[#0284c7]" />
                    البيانات الوظيفية
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">القسم</dt>
                      <dd className="font-bold text-slate-800">
                        {employee.department || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">المسمى الوظيفي</dt>
                      <dd className="font-bold text-slate-800">
                        {employee.jobTitle || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">الصلاحية</dt>
                      <dd className="font-bold text-slate-800">{roleMeta.label}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">رقم البصمة</dt>
                      <dd className="font-mono font-bold text-teal-700 tabular-nums">
                        {employee.biometricId || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">بصمة الوجه (كاميرا)</dt>
                      <dd
                        className={`font-bold ${
                          employee.faceEnrolled ? "text-emerald-700" : "text-slate-400"
                        }`}
                      >
                        {employee.faceEnrolled
                          ? `مفعّلة (${employee.faceSampleCount || 3} زوايا)`
                          : "غير مسجلة"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">آخر تحديث</dt>
                      <dd className="font-mono text-slate-600 tabular-nums">
                        {formatDateYMD(employee.updatedAt)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="p-4 rounded-xl border border-slate-200/80 bg-white space-y-2.5 print:hidden">
                  <h3 className="text-xs font-black text-slate-900">
                    انتقال سريع لأقسام الموارد البشرية
                  </h3>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <Link
                      href="/dashboard/hr/attendance"
                      className="px-3 py-2 rounded-lg border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] font-bold text-slate-700 text-center transition"
                    >
                      الحضور والانصراف
                    </Link>
                    <Link
                      href="/dashboard/hr/payroll"
                      className="px-3 py-2 rounded-lg border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] font-bold text-slate-700 text-center transition"
                    >
                      الرواتب والسلف
                    </Link>
                    <Link
                      href="/dashboard/hr/incentives"
                      className="px-3 py-2 rounded-lg border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] font-bold text-slate-700 text-center transition"
                    >
                      الحوافز والجزاءات
                    </Link>
                    <Link
                      href="/dashboard/hr/daily-tasks"
                      className="px-3 py-2 rounded-lg border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] font-bold text-slate-700 text-center transition"
                    >
                      المهام اليومية
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Attendance */}
        {activeTab === "attendance" && (
          <div className="overflow-x-auto">
            {attendance.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-600">
                  لا توجد سجلات حضور وانصراف لهذا الموظف بعد
                </p>
                <Link
                  href="/dashboard/hr/attendance"
                  className="inline-block text-xs font-black text-[#0284c7] hover:underline"
                >
                  الانتقال لشاشة الحضور والانصراف
                </Link>
              </div>
            ) : (
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                  <tr>
                    <th className="p-4">التاريخ</th>
                    <th className="p-4">الحضور</th>
                    <th className="p-4">الانصراف</th>
                    <th className="p-4">مدة العمل</th>
                    <th className="p-4">تأخير</th>
                    <th className="p-4">إضافي</th>
                    <th className="p-4">الحالة</th>
                    <th className="p-4">المصدر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendance.map((rec) => {
                    const st = ATTENDANCE_STATUS[rec.status] || {
                      label: rec.status,
                      tone: "text-slate-600",
                    };
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="p-4 font-mono font-bold text-slate-800 tabular-nums">
                          {rec.workDate}
                        </td>
                        <td className="p-4 font-mono text-slate-700 tabular-nums">
                          {formatTimeHM(rec.checkInAt)}
                        </td>
                        <td className="p-4 font-mono text-slate-700 tabular-nums">
                          {formatTimeHM(rec.checkOutAt)}
                        </td>
                        <td className="p-4 font-mono font-semibold text-slate-800 tabular-nums">
                          {formatMinutesAsHours(rec.workedMinutes)}
                        </td>
                        <td className="p-4 font-mono text-amber-700 tabular-nums">
                          {rec.lateMinutes > 0 ? `${rec.lateMinutes} د` : "—"}
                        </td>
                        <td className="p-4 font-mono text-emerald-700 tabular-nums">
                          {rec.overtimeMinutes > 0 ? `${rec.overtimeMinutes} د` : "—"}
                        </td>
                        <td className={`p-4 font-bold ${st.tone}`}>{st.label}</td>
                        <td className="p-4 text-slate-500">
                          {rec.source === "BIOMETRIC"
                            ? rec.deviceName || "جهاز بصمة"
                            : "تسجيل يدوي"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 3: Incentives & Points */}
        {activeTab === "incentives" && (
          <div className="p-6 space-y-6">
            {/* Incentives */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#0284c7]" />
                  الحوافز والبدلات والخصومات ({incentives.length})
                </h2>
                <Link
                  href="/dashboard/hr/incentives"
                  className="text-xs font-bold text-[#0284c7] hover:underline"
                >
                  إدارة الحوافز
                </Link>
              </div>

              {incentives.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center text-xs font-bold text-slate-500">
                  لا توجد حوافز أو جزاءات مسجلة لهذا الموظف
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <tr>
                        <th className="p-3.5">البيان</th>
                        <th className="p-3.5">النوع</th>
                        <th className="p-3.5">الشهر</th>
                        <th className="p-3.5">المبلغ</th>
                        <th className="p-3.5">ملاحظات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {incentives.map((item) => {
                        const meta = INCENTIVE_TYPE[item.type] || {
                          label: item.type,
                          isDeduction: false,
                        };
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="p-3.5 font-bold text-slate-900">
                              {item.title}
                            </td>
                            <td
                              className={`p-3.5 font-bold ${
                                meta.isDeduction ? "text-rose-700" : "text-emerald-700"
                              }`}
                            >
                              {meta.label}
                            </td>
                            <td className="p-3.5 font-mono text-slate-600 tabular-nums">
                              {item.month}
                            </td>
                            <td
                              className={`p-3.5 font-mono font-black tabular-nums ${
                                meta.isDeduction ? "text-rose-700" : "text-emerald-700"
                              }`}
                              dir="ltr"
                            >
                              {meta.isDeduction ? "-" : "+"}
                              {formatEGP(item.amount)}
                            </td>
                            <td className="p-3.5 text-slate-500">{item.notes || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Points Ledger */}
            <div className="space-y-3">
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                سجل النقاط ({points.length})
              </h2>

              {points.length === 0 ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 text-center text-xs font-bold text-slate-500">
                  لا توجد حركات نقاط مسجلة لهذا الموظف بعد
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <tr>
                        <th className="p-3.5">البيان</th>
                        <th className="p-3.5">الشهر</th>
                        <th className="p-3.5">النقاط</th>
                        <th className="p-3.5">التاريخ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {points.map((pt) => (
                        <tr key={pt.id} className="hover:bg-slate-50/70">
                          <td className="p-3.5 font-bold text-slate-900">{pt.title}</td>
                          <td className="p-3.5 font-mono text-slate-600 tabular-nums">
                            {pt.month}
                          </td>
                          <td
                            className={`p-3.5 font-mono font-black tabular-nums ${
                              pt.points >= 0 ? "text-emerald-700" : "text-rose-700"
                            }`}
                            dir="ltr"
                          >
                            {pt.points >= 0 ? `+${pt.points}` : pt.points}
                          </td>
                          <td className="p-3.5 font-mono text-slate-500 tabular-nums">
                            {formatDateYMD(pt.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Tasks, Performance & Training */}
        {activeTab === "tasks" && (
          <div className="p-6 space-y-6">
            {/* Daily Tasks */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#0284c7]" />
                  المهام اليومية المسندة ({tasks.length})
                </h2>
                <Link
                  href="/dashboard/hr/daily-tasks"
                  className="text-xs font-bold text-[#0284c7] hover:underline"
                >
                  إدارة المهام
                </Link>
              </div>

              {tasks.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs font-bold text-slate-500">
                  لا توجد مهام يومية مسندة لهذا الموظف
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <tr>
                        <th className="p-3.5">المهمة</th>
                        <th className="p-3.5">التاريخ</th>
                        <th className="p-3.5">النقاط</th>
                        <th className="p-3.5">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tasks.map((task) => {
                        const st = TASK_STATUS[task.status] || {
                          label: task.status,
                          tone: "text-slate-600",
                        };
                        return (
                          <tr key={task.id} className="hover:bg-slate-50/70">
                            <td className="p-3.5">
                              <div className="font-bold text-slate-900">{task.title}</div>
                              {task.description && (
                                <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                                  {task.description}
                                </div>
                              )}
                            </td>
                            <td className="p-3.5 font-mono text-slate-600 tabular-nums">
                              {task.taskDate}
                              {task.dueTime ? ` · ${task.dueTime}` : ""}
                            </td>
                            <td className="p-3.5 font-mono font-bold text-slate-800 tabular-nums">
                              {task.points > 0 ? `+${task.points}` : "—"}
                            </td>
                            <td className={`p-3.5 font-bold ${st.tone}`}>{st.label}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Performance Reviews */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0284c7]" />
                  تقييمات الأداء ({performances.length})
                </h2>
                <Link
                  href="/dashboard/hr/performance"
                  className="text-xs font-bold text-[#0284c7] hover:underline"
                >
                  معدلات الأداء
                </Link>
              </div>

              {performances.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs font-bold text-slate-500">
                  لا توجد تقييمات أداء مسجلة لهذا الموظف بعد
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {performances.map((perf) => (
                    <div
                      key={perf.id}
                      className="p-4 rounded-xl border border-slate-200/80 bg-white space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-slate-700 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          فترة {perf.period}
                        </span>
                        <span className="text-sm font-black font-mono text-[#0284c7] tabular-nums">
                          {perf.overallScore}% ·{" "}
                          {GRADE_LABELS[perf.grade] || perf.grade}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center pt-2 border-t border-slate-100 text-[11px]">
                        <div>
                          <div className="text-slate-400">الحضور</div>
                          <div className="font-mono font-bold text-slate-800">
                            {perf.attendanceScore}%
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">الجودة</div>
                          <div className="font-mono font-bold text-slate-800">
                            {perf.qualityScore}%
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">الإنتاجية</div>
                          <div className="font-mono font-bold text-slate-800">
                            {perf.productivityScore}%
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">العمل الجماعي</div>
                          <div className="font-mono font-bold text-slate-800">
                            {perf.teamworkScore}%
                          </div>
                        </div>
                      </div>
                      {perf.reviewerNotes && (
                        <p className="text-[11px] text-slate-500 pt-1">
                          {perf.reviewerNotes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Trainings */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-[#0284c7]" />
                  الدورات والتدريب ({trainings.length})
                </h2>
                <Link
                  href="/dashboard/hr/training"
                  className="text-xs font-bold text-[#0284c7] hover:underline"
                >
                  التدريب والتطوير
                </Link>
              </div>

              {trainings.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs font-bold text-slate-500">
                  لا توجد دورات تدريبية مسجلة لهذا الموظف
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200/80 rounded-xl">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <tr>
                        <th className="p-3.5">الدورة التدريبية</th>
                        <th className="p-3.5">الجهة</th>
                        <th className="p-3.5">الساعات</th>
                        <th className="p-3.5">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {trainings.map((tr) => (
                        <tr key={tr.id} className="hover:bg-slate-50/70">
                          <td className="p-3.5 font-bold text-slate-900">{tr.title}</td>
                          <td className="p-3.5 text-slate-600">{tr.provider || "—"}</td>
                          <td className="p-3.5 font-mono text-slate-700 tabular-nums">
                            {tr.hours} س
                          </td>
                          <td className="p-3.5 font-bold text-slate-700">
                            {TRAINING_STATUS[tr.status] || tr.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Edit Employee Modal */}
      {showEditModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:hidden"
          onClick={() => setShowEditModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                  <Pencil className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    تعديل بيانات الموظف
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    تحديث البيانات الأساسية، القسم، المسمى الوظيفي، الراتب، وحالة الحساب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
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
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- اختر القسم --</option>
                    {departmentOptions.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الوظيفة / المسمى الوظيفي
                  </label>
                  {availableJobs.length > 0 ? (
                    <select
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الوظيفة --</option>
                      {jobTitle &&
                        !availableJobs.some((pos) => pos.title === jobTitle) && (
                          <option value={jobTitle}>{jobTitle}</option>
                        )}
                      {availableJobs.map((pos) => (
                        <option key={pos.id} value={pos.title}>
                          {pos.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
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
                    disabled={employee.role === "SUPER_ADMIN" || !canEditUserRoles}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:opacity-60 focus:outline-none focus:border-[#0284c7]"
                  >
                    {ROLE_DEFINITIONS.filter(
                      (r) =>
                        r.id !== "SUPER_ADMIN" ||
                        employee.role === "SUPER_ADMIN" ||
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
                    رقم البصمة (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={biometricId}
                    onChange={(e) => setBiometricId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-right focus:outline-none focus:border-[#0284c7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    حالة الموظف
                  </label>
                  <select
                    value={isActive ? "ACTIVE" : "INACTIVE"}
                    onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
                    disabled={employee.role === "SUPER_ADMIN"}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white font-bold disabled:opacity-60 focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="ACTIVE">نشط</option>
                    <option value="INACTIVE">معطّل</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <input
                    type="email"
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
                  isSuperAdminTarget={employee.role === "SUPER_ADMIN"}
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Webcam Face Enrollment Modal */}
      <FaceEnrollmentModal
        isOpen={showFaceModal}
        employeeId={employee.id}
        employeeName={employee.fullName}
        alreadyEnrolled={Boolean(employee.faceEnrolled)}
        onClose={() => setShowFaceModal(false)}
        onSaved={({ sampleCount }) => {
          setEmployee((prev) => ({
            ...prev,
            faceEnrolled: true,
            faceSampleCount: sampleCount,
          }));
          setFeedback({
            type: "success",
            text: `تم تسجيل بصمة الوجه للموظف (${employee.fullName}) بنجاح`,
          });
          router.refresh();
        }}
        onDeleted={() => {
          setEmployee((prev) => ({
            ...prev,
            faceEnrolled: false,
            faceSampleCount: 0,
          }));
          setFeedback({
            type: "success",
            text: `تم حذف بصمة الوجه للموظف (${employee.fullName})`,
          });
          router.refresh();
        }}
      />
    </div>
  );
}
