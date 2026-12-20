'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { filterAndRankByName } from "@/lib/name-search";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  DoorOpen,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  Printer,
  Search,
  Stethoscope,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";

export interface ScheduleSlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId: string | null;
  roomName: string;
  maxPatients: number;
  notes: string;
  isActive: boolean;
}

export interface DoctorScheduleItem {
  id: string;
  fullName: string;
  phone: string;
  specialtyId: string;
  specialtyName: string;
  isActive: boolean;
  slots: ScheduleSlot[];
}

export interface RoomOption {
  id: string;
  name: string;
  floor: string;
  specialtyId: string | null;
}

const WEEK_DAYS = [
  { value: 6, label: "السبت" },
  { value: 0, label: "الأحد" },
  { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
];

function getDayLabel(day: number): string {
  return WEEK_DAYS.find((d) => d.value === day)?.label || "يوم";
}

function formatTime12(hhmm: string): string {
  if (!hhmm || !hhmm.includes(":")) return hhmm;
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const period = h >= 12 ? "م" : "ص";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

export default function ScheduleClient({
  initialDoctors = [],
  roomsList = [],
  readOnly = false,
  embedded = false,
}: {
  initialDoctors: DoctorScheduleItem[];
  roomsList: RoomOption[];
  readOnly?: boolean;
  embedded?: boolean;
}) {
  const router = useRouter();
  const [doctorsData, setDoctorsData] = useState<DoctorScheduleItem[]>(initialDoctors);
  const [viewMode, setViewMode] = useState<"WEEKLY" | "DOCTORS">("WEEKLY");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalMode, setModalMode] = useState<null | "CREATE" | "EDIT">(null);
  const [editingTarget, setEditingTarget] = useState<{
    doctorId: string;
    slot: ScheduleSlot;
  } | null>(null);

  const [formDoctorId, setFormDoctorId] = useState("");
  const [formDays, setFormDays] = useState<number[]>([6]);
  const [formStartTime, setFormStartTime] = useState("10:00");
  const [formEndTime, setFormEndTime] = useState("14:00");
  const [formRoomId, setFormRoomId] = useState("");
  const [formMaxPatients, setFormMaxPatients] = useState("15");
  const [formNotes, setFormNotes] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setDoctorsData(initialDoctors);
  }, [initialDoctors]);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const refreshSchedule = useCallback(async () => {
    try {
      const authHeaders = await getAuthHeaders();
      if (!authHeaders.Authorization) return;
      const res = await fetch("/api/doctors/schedule", {
        headers: { ...authHeaders },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (Array.isArray(data)) setDoctorsData(data);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    refreshSchedule();
  }, [refreshSchedule]);

  const specialtyOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctorsData) {
      if (d.specialtyId) map.set(d.specialtyId, d.specialtyName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [doctorsData]);

  const filteredDoctors = useMemo(() => {
    const base = doctorsData.filter((doc) => {
      if (specialtyFilter !== "ALL" && doc.specialtyId !== specialtyFilter) return false;
      if (doctorFilter !== "ALL" && doc.id !== doctorFilter) return false;
      return true;
    });
    return filterAndRankByName(
      base,
      searchQuery,
      (doc) => [doc.fullName],
      (doc) => [doc.specialtyName, ...doc.slots.map((s) => s.roomName)]
    );
  }, [doctorsData, specialtyFilter, doctorFilter, searchQuery]);

  const stats = useMemo(() => {
    let totalSlots = 0;
    let activeSlots = 0;
    let weeklyCapacity = 0;
    let scheduledDoctors = 0;

    for (const d of doctorsData) {
      if (d.slots.length > 0) scheduledDoctors++;
      for (const s of d.slots) {
        totalSlots++;
        if (s.isActive) {
          activeSlots++;
          weeklyCapacity += Number(s.maxPatients || 0);
        }
      }
    }
    return { scheduledDoctors, totalSlots, activeSlots, weeklyCapacity };
  }, [doctorsData]);

  const openCreateModal = (preselectedDay?: number, preselectedDoctorId?: string) => {
    if (readOnly) return;
    setEditingTarget(null);
    setFormDoctorId(
      preselectedDoctorId ||
        (doctorFilter !== "ALL" ? doctorFilter : doctorsData[0]?.id || "")
    );
    setFormDays([preselectedDay !== undefined ? preselectedDay : 6]);
    setFormStartTime("10:00");
    setFormEndTime("14:00");
    setFormRoomId("");
    setFormMaxPatients("15");
    setFormNotes("");
    setFormIsActive(true);
    setModalError("");
    setModalMode("CREATE");
  };

  const openEditModal = (doctorId: string, slot: ScheduleSlot) => {
    if (readOnly) return;
    setEditingTarget({ doctorId, slot });
    setFormDoctorId(doctorId);
    setFormDays([slot.dayOfWeek]);
    setFormStartTime(slot.startTime);
    setFormEndTime(slot.endTime);
    setFormRoomId(slot.roomId || "");
    setFormMaxPatients(String(slot.maxPatients || 15));
    setFormNotes(slot.notes || "");
    setFormIsActive(Boolean(slot.isActive));
    setModalError("");
    setModalMode("EDIT");
  };

  const toggleDayInForm = (day: number) => {
    if (modalMode === "EDIT") {
      setFormDays([day]);
      return;
    }
    setFormDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDoctorId) {
      setModalError("يرجى اختيار الطبيب");
      return;
    }
    if (formDays.length === 0) {
      setModalError("يرجى اختيار يوم واحد على الأقل");
      return;
    }
    if (formEndTime <= formStartTime) {
      setModalError("وقت نهاية العيادة يجب أن يكون بعد وقت البداية");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modalMode === "EDIT" && editingTarget;

      const res = await fetch("/api/doctors/schedule", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(
          isEdit
            ? {
                doctorId: editingTarget.doctorId,
                slotId: editingTarget.slot.id,
                dayOfWeek: formDays[0],
                startTime: formStartTime,
                endTime: formEndTime,
                roomId: formRoomId || null,
                maxPatients: Number(formMaxPatients || 15),
                notes: formNotes.trim(),
                isActive: formIsActive,
              }
            : {
                doctorId: formDoctorId,
                daysOfWeek: formDays,
                startTime: formStartTime,
                endTime: formEndTime,
                roomId: formRoomId || null,
                maxPatients: Number(formMaxPatients || 15),
                notes: formNotes.trim(),
                isActive: formIsActive,
              }
        ),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الموعد");

      setModalMode(null);
      await refreshSchedule();
      router.refresh();
      showFeedback(
        "success",
        isEdit
          ? "تم تحديث موعد العيادة بنجاح"
          : `تمت إضافة ${data.addedCount || formDays.length} فترة عيادة للجدول بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSlotActive = async (doctorId: string, slot: ScheduleSlot) => {
    const nextActive = !slot.isActive;
    setDoctorsData((prev) =>
      prev.map((d) =>
        d.id === doctorId
          ? {
              ...d,
              slots: d.slots.map((s) =>
                s.id === slot.id ? { ...s, isActive: nextActive } : s
              ),
            }
          : d
      )
    );

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/doctors/schedule", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          doctorId,
          slotId: slot.id,
          isActive: nextActive,
        }),
      });
      if (!res.ok) throw new Error("تعذر تحديث حالة الفترة");
      router.refresh();
    } catch (err: any) {
      await refreshSchedule();
      showFeedback("error", err?.message || "تعذر تحديث الحالة");
    }
  };

  const handleDeleteSlot = async (doctorId: string, slotId: string) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `/api/doctors/schedule?doctorId=${encodeURIComponent(
          doctorId
        )}&slotId=${encodeURIComponent(slotId)}`,
        {
          method: "DELETE",
          headers: { ...authHeaders },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حذف الفترة");

      setConfirmDeleteKey(null);
      await refreshSchedule();
      router.refresh();
      showFeedback("success", "تم حذف الفترة من جدول الطبيب بنجاح");
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر الحذف");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={embedded ? "space-y-6" : "p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen"}>
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <CalendarClock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">جدول مواعيد الأطباء</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {readOnly
                ? "عرض مواعيد تواجد الأطباء وأيام العيادات كما تم اعتمادها من قسم الموارد البشرية"
                : "تنظيم أيام وساعات تواجد الأطباء الأسبوعية وتوزيع غرف العيادات والطاقة الاستيعابية"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            طباعة الجدول
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              إضافة موعد عيادة
            </button>
          )}
        </div>
      </div>

      {/* Read-only HR Notice Banner */}
      {readOnly && (
        <div className="bg-amber-50/90 border border-amber-200/80 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5 text-xs font-bold text-amber-900">
            <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </span>
            <div>
              <div>هذه الشاشة للعرض فقط ولا يمكن التعديل عليها من هنا</div>
              <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                تتم إدارة وتحديث جدول الأطباء وجميع جداول الأقسام حصرياً من شاشة «جداول العمل» في قسم الموارد البشرية
              </div>
            </div>
          </div>
          <Link
            href="/dashboard/hr/shifts?tab=doctors"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 text-xs font-bold transition whitespace-nowrap"
          >
            <span>فتح في الموارد البشرية</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Feedback */}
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
          <span className="text-xs font-semibold text-slate-500">الأطباء المجدولون</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.scheduledDoctors} / {doctorsData.length}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">إجمالي الفترات الأسبوعية</span>
          <p className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1.5">
            {stats.totalSlots}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الفترات النشطة</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1.5">
            {stats.activeSlots}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الطاقة الاستيعابية الأسبوعية</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.weeklyCapacity} <span className="text-xs font-bold text-slate-400">مريض</span>
          </p>
        </div>
      </div>

      {/* Filters & View Switch */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالطبيب أو التخصص أو الغرفة..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع التخصصات</option>
            {specialtyOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الأطباء</option>
            {doctorsData.map((d) => (
              <option key={d.id} value={d.id}>
                د. {d.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode("WEEKLY")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              viewMode === "WEEKLY"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            الجدول الأسبوعي بالأيام
          </button>
          <button
            type="button"
            onClick={() => setViewMode("DOCTORS")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              viewMode === "DOCTORS"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            حسب الطبيب
          </button>
        </div>
      </div>

      {/* Main Content */}
      {viewMode === "WEEKLY" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {WEEK_DAYS.map((day) => {
            const dayEntries = filteredDoctors
              .flatMap((doc) =>
                doc.slots
                  .filter((s) => s.dayOfWeek === day.value)
                  .map((slot) => ({ doc, slot }))
              )
              .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));

            return (
              <div
                key={day.value}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-slate-900 text-sm">{day.label}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-600">
                      {dayEntries.length}
                    </span>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(day.value)}
                      className="p-1.5 rounded-lg text-[#0284c7] hover:bg-sky-50 transition cursor-pointer print:hidden"
                      title={`إضافة موعد يوم ${day.label}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="p-4 space-y-2.5 flex-1">
                  {dayEntries.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      لا توجد عيادات مجدولة في هذا اليوم
                    </div>
                  ) : (
                    dayEntries.map(({ doc, slot }) => {
                      const delKey = `${doc.id}:${slot.id}`;
                      return (
                        <div
                          key={delKey}
                          className={`p-3 rounded-xl border transition space-y-2 ${
                            slot.isActive
                              ? "bg-slate-50/70 border-slate-200/80"
                              : "bg-slate-50/40 border-slate-200/50 opacity-65"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-black text-slate-900 text-xs truncate">
                                د. {doc.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500 inline-flex items-center gap-1 mt-0.5">
                                <Stethoscope className="w-3 h-3 text-[#0284c7]" />
                                {doc.specialtyName}
                              </div>
                            </div>

                            {!readOnly && (
                              <div className="flex items-center gap-1 shrink-0 print:hidden">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(doc.id, slot)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-[#0284c7] hover:bg-white cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {confirmDeleteKey === delKey ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => handleDeleteSlot(doc.id, slot.id)}
                                      className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      حذف
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                    >
                                      لا
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(delKey)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
                                    title="حذف"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                              <Clock className="w-3.5 h-3.5 text-[#0284c7]" />
                              {formatTime12(slot.startTime)} — {formatTime12(slot.endTime)}
                            </span>
                            {slot.roomName && (
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                <DoorOpen className="w-3.5 h-3.5 text-slate-400" />
                                {slot.roomName}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <Users className="w-3 h-3" />
                              حتى {slot.maxPatients} مريض
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                            <span className="text-[11px] text-slate-400 truncate">
                              {slot.notes || ""}
                            </span>
                            {readOnly ? (
                              <span
                                className={`text-[11px] font-bold ${
                                  slot.isActive ? "text-emerald-700" : "text-slate-400"
                                }`}
                              >
                                {slot.isActive ? "نشط" : "متوقف مؤقتاً"}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleSlotActive(doc.id, slot)}
                                className={`text-[11px] font-bold cursor-pointer ${
                                  slot.isActive ? "text-emerald-700" : "text-slate-400"
                                }`}
                              >
                                {slot.isActive ? "نشط" : "متوقف مؤقتاً"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDoctors.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-12 text-center text-sm font-bold text-slate-500">
              لا يوجد أطباء مطابقون للبحث
            </div>
          ) : (
            filteredDoctors.map((doc) => (
              <div
                key={doc.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">د. {doc.fullName}</h3>
                    <div className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5 text-[#0284c7]" />
                      {doc.specialtyName}
                      {doc.phone && <span className="font-mono text-slate-400">· {doc.phone}</span>}
                    </div>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(undefined, doc.id)}
                      className="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-[#0284c7] text-xs font-black flex items-center gap-1.5 cursor-pointer print:hidden"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة فترة للطبيب
                    </button>
                  )}
                </div>

                {doc.slots.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-4 text-center">
                    لم يتم تحديد مواعيد أسبوعية لهذا الطبيب بعد
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {doc.slots
                      .slice()
                      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
                      .map((slot) => {
                        const delKey = `${doc.id}:${slot.id}`;
                        return (
                          <div
                            key={slot.id}
                            className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="px-2.5 py-0.5 rounded-lg bg-[#dff0fc] text-[#0284c7] text-xs font-black">
                                {getDayLabel(slot.dayOfWeek)}
                              </span>
                              {!readOnly ? (
                                <div className="flex items-center gap-1 print:hidden">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(doc.id, slot)}
                                    className="p-1 text-slate-400 hover:text-[#0284c7] cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {confirmDeleteKey === delKey ? (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSlot(doc.id, slot.id)}
                                      className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      تأكيد
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(delKey)}
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span
                                  className={`text-[11px] font-bold ${
                                    slot.isActive ? "text-emerald-700" : "text-slate-400"
                                  }`}
                                >
                                  {slot.isActive ? "نشط" : "متوقف مؤقتاً"}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#0284c7]" />
                              {formatTime12(slot.startTime)} — {formatTime12(slot.endTime)}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-3">
                              {slot.roomName && <span>الغرفة: {slot.roomName}</span>}
                              <span>السعة: {slot.maxPatients} مريض</span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal */}
      {!readOnly && modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {modalMode === "EDIT" ? "تعديل موعد العيادة" : "إضافة موعد عيادة للطبيب"}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {doctorsData.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  لا يوجد أطباء مسجلون بعد. يرجى إضافة الأطباء من شاشة «قائمة الأطباء» أولاً.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الطبيب *
                    </label>
                    <select
                      required
                      disabled={modalMode === "EDIT"}
                      value={formDoctorId}
                      onChange={(e) => setFormDoctorId(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الطبيب --</option>
                      {doctorsData.map((d) => (
                        <option key={d.id} value={d.id}>
                          د. {d.fullName} — {d.specialtyName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      {modalMode === "EDIT" ? "يوم العيادة *" : "أيام العيادة (يمكن اختيار أكثر من يوم) *"}
                    </label>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {WEEK_DAYS.map((day) => {
                        const selected = formDays.includes(day.value);
                        return (
                          <button
                            key={day.value}
                            type="button"
                            onClick={() => toggleDayInForm(day.value)}
                            className={`py-2 px-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              selected
                                ? "bg-[#0284c7] text-white border-[#0284c7]"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        من الساعة *
                      </label>
                      <input
                        type="time"
                        required
                        value={formStartTime}
                        onChange={(e) => setFormStartTime(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        إلى الساعة *
                      </label>
                      <input
                        type="time"
                        required
                        value={formEndTime}
                        onChange={(e) => setFormEndTime(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        غرفة العيادة (اختياري)
                      </label>
                      <select
                        value={formRoomId}
                        onChange={(e) => setFormRoomId(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">-- بدون تحديد غرفة --</option>
                        {roomsList.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.name} {room.floor ? `(${room.floor})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        الحد الأقصى للمرضى *
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="200"
                        required
                        value={formMaxPatients}
                        onChange={(e) => setFormMaxPatients(e.target.value)}
                        dir="ltr"
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      ملاحظات
                    </label>
                    <input
                      type="text"
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="مثال: عيادة مسائية / حجز مسبق فقط"
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formIsActive}
                      onChange={(e) => setFormIsActive(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-xs font-bold text-slate-700">الفترة نشطة ومتاحة للحجز</span>
                  </label>
                </>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting || doctorsData.length === 0}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? "جاري الحفظ..." : "حفظ الموعد"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
