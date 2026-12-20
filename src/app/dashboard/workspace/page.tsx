"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from "@/lib/hr-daily-tasks";
import {
  Briefcase,
  CheckSquare,
  Megaphone,
  FilePlus2,
  StickyNote,
  CheckCircle2,
  ArrowLeft,
  ClipboardList,
  RotateCcw,
  AlertCircle,
  X,
  Camera,
  Trash2,
  Loader2,
  User as UserIcon,
  SlidersHorizontal,
  ListTodo,
  ListChecks,
  Clock,
  UserCheck,
} from "lucide-react";
import { PastelKpiCard } from "@/components/PastelReportKit";
import WorkspaceCardsCustomizer, {
  WORKSPACE_CARD_ICONS,
} from "@/components/WorkspaceCardsCustomizer";
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  WORKSPACE_CARD_MAP,
  type WorkspaceCardRuntimeData,
} from "@/lib/workspace-cards";

async function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("الملف المختار ليس صورة صالحة"));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("تعذر معالجة الصورة"));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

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

interface ManagerConfirmationTaskItem {
  id: string;
  title: string;
  description: string;
  targetType: HrTaskTargetType;
  departmentName: string;
  priority: HrTaskPriority;
  status: HrTaskStatus;
  confirmationEmployeeName?: string;
  taskDate: string;
  dueTime: string;
  completedAt: string | null;
  confirmedAt?: string | null;
  confirmedByName?: string;
}

export default function WorkspaceHubPage() {
  const { dbUser, refreshDbUser } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    dbUser?.avatarUrl || null
  );
  const [savingAvatar, setSavingAvatar] = useState<boolean>(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [employeeInfo, setEmployeeInfo] = useState<{
    fullName: string;
    department: string;
    jobTitle: string;
  } | null>(null);
  const [jobDescriptions, setJobDescriptions] = useState<JobDescriptionRecord[]>(
    []
  );
  const [assignedDuties, setAssignedDuties] = useState<AssignedDutyItem[]>([]);
  const [assignedSpecialCount, setAssignedSpecialCount] = useState<number>(0);
  const [managerConfirmationTasks, setManagerConfirmationTasks] = useState<
    ManagerConfirmationTaskItem[]
  >([]);
  const [personalTasks, setPersonalTasks] = useState<PersonalTaskRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [selectedDuty, setSelectedDuty] = useState<AssignedDutyItem | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Customizable workspace cards (5 personal defaults + 16-section suggestions)
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [allowedCardIds, setAllowedCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [cardsData, setCardsData] = useState<
    Record<string, WorkspaceCardRuntimeData>
  >({});
  const [cardsMonth, setCardsMonth] = useState<string>("");
  const [cardsLoading, setCardsLoading] = useState<boolean>(true);
  const [customizerOpen, setCustomizerOpen] = useState<boolean>(false);
  const [savingCards, setSavingCards] = useState<boolean>(false);

  const fetchWorkspaceCards = useCallback(async () => {
    setCardsLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setCardsLoading(false);
        return;
      }
      const res = await fetch("/api/workspace/cards", { headers });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data?.selectedCardIds)) {
          setSelectedCardIds(data.selectedCardIds);
        }
        if (Array.isArray(data?.allowedCardIds)) {
          setAllowedCardIds(data.allowedCardIds);
        }
        if (data?.cardsData && typeof data.cardsData === "object") {
          setCardsData(data.cardsData);
        }
        if (typeof data?.month === "string") {
          setCardsMonth(data.month);
        }
      }
    } catch (err) {
      console.error("Workspace cards load error:", err);
    } finally {
      setCardsLoading(false);
    }
  }, []);

  const handleSaveCards = async (nextIds: string[]) => {
    setSavingCards(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/cards", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ cardIds: nextIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ تخصيص البطاقات",
        });
        return;
      }
      setSelectedCardIds(
        Array.isArray(data?.selectedCardIds) ? data.selectedCardIds : nextIds
      );
      setCustomizerOpen(false);
      setFeedback({
        type: "success",
        text: "تم حفظ تخصيص بطاقات مساحتي بنجاح",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حفظ تخصيص البطاقات",
      });
    } finally {
      setSavingCards(false);
    }
  };

  const fetchWorkspaceDuties = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/workspace/job-duties", { headers });
      const data = await res.json();
      if (res.ok) {
        setEmployeeInfo(data?.employee || null);
        setJobDescriptions(
          Array.isArray(data?.jobDescriptions) ? data.jobDescriptions : []
        );
        setAssignedDuties(
          Array.isArray(data?.assignedDuties) ? data.assignedDuties : []
        );
        setAssignedSpecialCount(
          Array.isArray(data?.assignedSpecialTasks)
            ? data.assignedSpecialTasks.length
            : 0
        );
        setManagerConfirmationTasks(
          Array.isArray(data?.managerConfirmationTasks)
            ? data.managerConfirmationTasks
            : []
        );
        setPersonalTasks(
          Array.isArray(data?.personalTasks) ? data.personalTasks : []
        );
      }
    } catch (err) {
      console.error("Workspace duties load error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (dbUser?.avatarUrl !== undefined) {
      setAvatarUrl(dbUser.avatarUrl || null);
    }
  }, [dbUser?.avatarUrl]);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        fetchWorkspaceDuties();
        fetchWorkspaceCards();
      } else if (active) {
        setLoading(false);
        setCardsLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchWorkspaceDuties, fetchWorkspaceCards]);

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setFeedback({
        type: "error",
        text: "يرجى اختيار ملف صورة صالح (JPG أو PNG أو WEBP)",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setFeedback({
        type: "error",
        text: "حجم الصورة كبير جداً (الحد الأقصى 10 ميجابايت)",
      });
      return;
    }

    setSavingAvatar(true);
    setFeedback(null);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/avatar", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ الصورة الشخصية",
        });
        return;
      }
      setAvatarUrl(data.avatarUrl || dataUrl);
      await refreshDbUser();
      setFeedback({
        type: "success",
        text: "تم تحديث الصورة الشخصية بنجاح",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "حدث خطأ أثناء رفع الصورة الشخصية",
      });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setSavingAvatar(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/avatar", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ avatarUrl: null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback({
          type: "error",
          text: data?.error || "تعذر إزالة الصورة الشخصية",
        });
        return;
      }
      setAvatarUrl(null);
      await refreshDbUser();
      setFeedback({
        type: "success",
        text: "تمت إزالة الصورة الشخصية",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء إزالة الصورة الشخصية",
      });
    } finally {
      setSavingAvatar(false);
    }
  };

  const submitDutyCompletion = async (
    duty: AssignedDutyItem,
    done: boolean
  ) => {
    setBusyKey(duty.periodKey);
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
        setFeedback({
          type: "success",
          text: data.message,
        });
      }
      await Promise.all([fetchWorkspaceDuties(), fetchWorkspaceCards()]);
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء الاتصال بالخادم" });
    } finally {
      setBusyKey(null);
    }
  };

  const confirmManagerTask = async (task: ManagerConfirmationTaskItem) => {
    setBusyKey(task.id);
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
          done: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تأكيد تنفيذ المهمة",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: data?.message || "تم تأكيد تنفيذ المهمة بنجاح",
      });
      await Promise.all([fetchWorkspaceDuties(), fetchWorkspaceCards()]);
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ أثناء الاتصال بالخادم" });
    } finally {
      setBusyKey(null);
    }
  };

  const completedCount = assignedDuties.filter((d) => d.done).length;
  const pendingConfirmationCount = assignedDuties.filter(
    (d) => !d.done && d.approvalStatus === "PENDING_MANAGER_CONFIRMATION"
  ).length;
  const pendingManagerConfirmations = managerConfirmationTasks.filter(
    (t) => t.status !== "COMPLETED"
  );

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {/* User Profile Picture */}
          <div className="relative shrink-0">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleAvatarFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={savingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              title={avatarUrl ? "تغيير الصورة الشخصية" : "إضافة صورة شخصية"}
              className="group relative w-20 h-20 rounded-full overflow-hidden border-2 border-teal-200 bg-teal-50 flex items-center justify-center shadow-xs hover:border-teal-500 transition cursor-pointer disabled:opacity-60"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={employeeInfo?.fullName || dbUser?.fullName || "الصورة الشخصية"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-9 h-9 text-teal-600/70" />
              )}

              <div className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                {savingAvatar ? (
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                ) : (
                  <Camera className="w-5 h-5 text-white" />
                )}
              </div>
            </button>

            <button
              type="button"
              disabled={savingAvatar}
              onClick={() => avatarInputRef.current?.click()}
              title="تغيير الصورة الشخصية"
              className="absolute -bottom-0.5 -left-0.5 w-7 h-7 rounded-full bg-teal-600 hover:bg-teal-700 text-white border-2 border-white flex items-center justify-center shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {savingAvatar ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="space-y-1.5 min-w-0">
            <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
              <Briefcase className="w-6 h-6 text-[#0284c7] shrink-0" />
              <span>مساحتي الشخصية</span>
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              {(employeeInfo?.fullName || dbUser?.fullName) && (
                <>
                  <span className="font-bold text-slate-700">
                    {employeeInfo?.fullName || dbUser?.fullName}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>
                {employeeInfo?.department ||
                  jobDescriptions[0]?.departmentName ||
                  "بوابتك اليومية لمتابعة مهامك الوظيفية"}
              </span>
              {(employeeInfo?.jobTitle || jobDescriptions[0]?.jobTitle) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#0284c7]">
                    {employeeInfo?.jobTitle || jobDescriptions[0]?.jobTitle}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="text-[11px] font-bold text-teal-700 hover:text-teal-800 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
                {avatarUrl ? "تغيير الصورة الشخصية" : "إضافة صورة شخصية"}
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={savingAvatar}
                  onClick={handleRemoveAvatar}
                  className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  إزالة الصورة
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCustomizerOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>تخصيص البطاقات</span>
            <span className="font-mono tabular-nums opacity-90">
              ({selectedCardIds.length})
            </span>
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

      {/* Customizable Personal & 16-Section KPI Cards */}
      <section className="space-y-3" aria-label="بطاقات مساحتي المخصصة">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-xs font-extrabold text-slate-700 flex items-center gap-2">
            <span>ملخص بطاقاتي الشخصية والمؤشرات المخصصة</span>
            {cardsMonth && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-500 font-semibold">
                  {cardsMonth}
                </span>
              </>
            )}
          </div>
        </div>

        {cardsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-[88px] rounded-2xl bg-white border border-slate-200/80 p-4 animate-pulse space-y-2.5"
              >
                <div className="h-3 w-20 bg-slate-200/80 rounded" />
                <div className="h-6 w-28 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : selectedCardIds.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2.5">
            <div className="text-sm font-bold text-slate-800">
              لم تقم بتفعيل أي بطاقات في مساحتي حالياً
            </div>
            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              تخصيص البطاقات الآن
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {selectedCardIds.map((id) => {
              const def = WORKSPACE_CARD_MAP.get(id);
              if (!def) return null;
              const live = cardsData[id];
              const Icon = WORKSPACE_CARD_ICONS[def.icon];
              return (
                <Link
                  key={id}
                  href={def.href}
                  className="block group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] rounded-2xl"
                >
                  <PastelKpiCard
                    label={def.title}
                    value={live?.value ?? "—"}
                    tone={def.tone}
                    icon={Icon}
                    dir={live?.dir || "rtl"}
                    compact
                    className="h-full group-hover:-translate-y-0.5 transition-transform duration-150"
                  />
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <Link
          href="/dashboard/workspace/my-tasks"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
              <CheckSquare className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              مهامي الوظيفية ({assignedDuties.length + assignedSpecialCount + personalTasks.length})
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>

        <Link
          href="/dashboard/workspace/google-tasks"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ListTodo className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              مهام Google Tasks
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>

        <Link
          href="/dashboard/workspace/microsoft-todo"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <ListChecks className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              Microsoft To Do
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>

        <Link
          href="/dashboard/workspace/my-requests"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <FilePlus2 className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              طلباتي
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>

        <Link
          href="/dashboard/management/announcements"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Megaphone className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              التعميمات الإدارية
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>

        <Link
          href="/dashboard/workspace/notes"
          className="bg-white px-4 py-4 rounded-2xl border border-slate-200 hover:border-[#0284c7] transition flex items-center justify-between gap-3 group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <StickyNote className="w-4.5 h-4.5" />
            </div>
            <div className="font-bold text-slate-900 text-sm truncate">
              مفكرتي وملاحظاتي
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-[#0284c7] shrink-0 transition" />
        </Link>
      </div>

      {/* Auto-Created Direct Manager Confirmation Tasks */}
      {pendingManagerConfirmations.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 overflow-hidden shadow-xs">
          <div className="px-6 py-4 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-black text-amber-950 text-base flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-700" />
                مهام بانتظار تأكيدك كمدير مباشر ({pendingManagerConfirmations.length})
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                مهام تلقائية لتأكيد تنفيذ الموظفين للمهام المسندة إليهم
              </p>
            </div>
            <Link
              href="/dashboard/workspace/my-tasks"
              className="text-xs font-bold text-amber-800 hover:underline whitespace-nowrap"
            >
              عرض الكل في صفحة المهام
            </Link>
          </div>
          <div className="divide-y divide-amber-100/70">
            {pendingManagerConfirmations.map((task) => (
              <div
                key={task.id}
                className="px-6 py-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-bold text-slate-900">
                    {task.title}
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    {task.confirmationEmployeeName && (
                      <span>الموظف: {task.confirmationEmployeeName}</span>
                    )}
                    {task.description && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-xl">{task.description}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyKey === task.id}
                  onClick={() => confirmManagerTask(task)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {busyKey === task.id ? "جاري التأكيد..." : "تأكيد تنفيذ الموظف"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Job Description & Duties from HR */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-black text-slate-900 text-base flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#0284c7]" />
              مهامي الوظيفية والتوصيف الوظيفي
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {assignedDuties.length > 0
                ? `تم إنجاز ${completedCount} من أصل ${assignedDuties.length} مهام وظيفية مسندة إليك${
                    pendingConfirmationCount > 0
                      ? ` · ${pendingConfirmationCount} في انتظار تأكيد المدير المباشر`
                      : ""
                  }`
                : "تظهر هنا المهام والتوصيف الوظيفي المرتبط بملفك من قسم الموارد البشرية"}
            </p>
          </div>
          <Link
            href="/dashboard/workspace/my-tasks"
            className="text-xs font-bold text-[#0284c7] hover:underline whitespace-nowrap"
          >
            عرض صفحة المهام الكاملة
          </Link>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-400">
            جاري تحميل التوصيف والمهام الوظيفية الخاصة بك...
          </div>
        ) : jobDescriptions.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <ClipboardList className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-800">
              لم يتم ربط توصيف وظيفي بحسابك حتى الآن
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              عند قيام إدارة الموارد البشرية بربط حسابك بالتوصيف الوظيفي لقسمك، ستظهر جميع مهامك الوظيفية هنا تلقائياً.
            </p>
            <Link
              href="/dashboard/hr/job-duties"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284c7] hover:underline pt-1"
            >
              إدارة المهام الوظيفية في الموارد البشرية
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {assignedDuties.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                تم ربطك بالتوصيف الوظيفي ولم تُضف مهام تفصيلية بعد.
              </div>
            ) : (
              assignedDuties.map((duty) => {
                const isPendingConfirm =
                  !duty.done &&
                  duty.approvalStatus === "PENDING_MANAGER_CONFIRMATION";
                const canUndoCompleted =
                  duty.done &&
                  (!duty.directManagerId || duty.directManagerId === dbUser?.id);

                return (
                  <div key={duty.periodKey} className="px-6 py-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDuty(duty)}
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
                              disabled={busyKey === duty.periodKey}
                              onClick={() => submitDutyCompletion(duty, false)}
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
                                disabled={busyKey === duty.periodKey}
                                onClick={() => submitDutyCompletion(duty, false)}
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
                            disabled={busyKey === duty.periodKey}
                            onClick={() => submitDutyCompletion(duty, true)}
                            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {busyKey === duty.periodKey ? "جاري الحفظ..." : "تم التنفيذ"}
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

      {/* Task Details Popup Modal */}
      {selectedDuty && (() => {
        const linkedJob = jobDescriptions.find(
          (job) => job.id === selectedDuty.jobId
        );
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setSelectedDuty(null)}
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
                      {selectedDuty.title}
                    </h3>
                    <p className="text-[11px] font-bold mt-0.5 text-slate-500">
                      {selectedDuty.done
                        ? "مكتملة ومؤكدة"
                        : selectedDuty.approvalStatus ===
                          "PENDING_MANAGER_CONFIRMATION"
                        ? "في انتظار تأكيد المدير المباشر"
                        : "قيد التنفيذ"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDuty(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {selectedDuty.departmentName && (
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">القسم</span>
                      <span className="font-bold text-slate-900">
                        {selectedDuty.departmentName}
                      </span>
                    </div>
                  )}
                  {selectedDuty.jobTitle && (
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">
                        المسمى الوظيفي
                      </span>
                      <span className="font-bold text-slate-900">
                        {selectedDuty.jobTitle}
                      </span>
                    </div>
                  )}
                  {selectedDuty.directManagerName && (
                    <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-slate-500 font-semibold">
                        المدير المباشر
                      </span>
                      <span className="font-bold text-slate-900">
                        {selectedDuty.directManagerName}
                      </span>
                    </div>
                  )}
                  <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500 font-semibold">التكرار</span>
                    <span className="font-bold text-slate-900">
                      {DUTY_FREQUENCY_LABELS[selectedDuty.frequency]}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-slate-500 font-semibold">الأولوية</span>
                    <span
                      className={`font-bold ${
                        selectedDuty.priority === "high"
                          ? "text-rose-600"
                          : selectedDuty.priority === "medium"
                          ? "text-amber-700"
                          : "text-slate-700"
                      }`}
                    >
                      {DUTY_PRIORITY_LABELS[selectedDuty.priority]}
                    </span>
                  </div>
                  {typeof selectedDuty.points === "number" &&
                    selectedDuty.points > 0 && (
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-slate-500 font-semibold">
                          نقاط الحافز
                        </span>
                        <span className="font-black text-emerald-700 tabular-nums">
                          +{selectedDuty.points} نقطة
                        </span>
                      </div>
                    )}
                </div>

                {selectedDuty.details && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
                    <div className="font-bold text-slate-700">تفاصيل المهمة</div>
                    <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                      {selectedDuty.details}
                    </p>
                  </div>
                )}

                {(linkedJob?.summary || linkedJob?.responsibilities) && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                    <div className="font-bold text-slate-700">التوصيف الوظيفي</div>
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

                {selectedDuty.approvalStatus ===
                  "PENDING_MANAGER_CONFIRMATION" &&
                  !selectedDuty.done && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                      <div className="font-bold text-amber-900">
                        في انتظار تأكيد المدير المباشر
                      </div>
                      {selectedDuty.directManagerName && (
                        <p className="text-amber-800">
                          المدير المباشر: {selectedDuty.directManagerName}
                        </p>
                      )}
                      {selectedDuty.executedAt && (
                        <div className="text-[11px] text-amber-700 tabular-nums">
                          وقت التنفيذ:{" "}
                          {new Date(selectedDuty.executedAt).toLocaleString(
                            "ar-EG"
                          )}
                        </div>
                      )}
                    </div>
                  )}

                {selectedDuty.done && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-1">
                    <div className="font-bold text-emerald-800">
                      حالة التأكيد والإنجاز
                    </div>
                    {selectedDuty.confirmedByName && (
                      <p className="text-emerald-700">
                        تم التأكيد بواسطة: {selectedDuty.confirmedByName}
                      </p>
                    )}
                    {(selectedDuty.confirmedAt || selectedDuty.completedAt) && (
                      <div className="text-[11px] text-emerald-600 tabular-nums">
                        وقت الإنجاز:{" "}
                        {new Date(
                          selectedDuty.confirmedAt || selectedDuty.completedAt!
                        ).toLocaleString("ar-EG")}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link
                    href="/dashboard/workspace/my-tasks"
                    className="text-xs font-bold text-[#0284c7] hover:underline"
                  >
                    الانتقال إلى صفحة المهام الكاملة
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelectedDuty(null)}
                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Workspace Cards Customizer Modal */}
      {customizerOpen && (
        <WorkspaceCardsCustomizer
          open={customizerOpen}
          initialSelectedIds={selectedCardIds}
          allowedCardIds={allowedCardIds}
          cardsData={cardsData}
          saving={savingCards}
          onClose={() => setCustomizerOpen(false)}
          onSave={handleSaveCards}
        />
      )}
    </div>
  );
}
