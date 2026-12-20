'use client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { filterAndRankByName } from "@/lib/name-search";
import type {
  ReceptionShiftEntry,
  WeekDayKey,
} from "@/app/api/appointments/schedule/route";
import {
  formatStaffRoleLabel,
  getTodayWeekKey,
  SHIFT_PRESETS,
  WEEK_DAYS,
} from "@/lib/hr-schedules";
import {
  AlertCircle,
  CalendarClock,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  Moon,
  Printer,
  Search,
  Sun,
  Users,
} from "lucide-react";

interface StaffMember {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  jobTitle: string | null;
  department: string | null;
  isActive: boolean;
}

export default function ReceptionScheduleClient() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [schedule, setSchedule] = useState<ReceptionShiftEntry[]>([]);
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [departmentName, setDepartmentName] = useState<string>(
    "الاستقبال وخدمة العملاء"
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [staffFilter, setStaffFilter] = useState<"reception" | "all">("reception");
  const [errorText, setErrorText] = useState<string | null>(null);

  const todayKey = useMemo<WeekDayKey>(() => getTodayWeekKey(), []);
  const todayLabel =
    WEEK_DAYS.find((d) => d.key === todayKey)?.label || "اليوم";

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (active) setLoading(false);
          return;
        }
        const res = await fetch("/api/appointments/schedule", {
          headers,
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          if (active) {
            setErrorText(data?.error || "تعذر تحميل جدول الاستقبال");
          }
          return;
        }
        if (active) {
          setStaff(Array.isArray(data?.staff) ? data.staff : []);
          setSchedule(Array.isArray(data?.schedule) ? data.schedule : []);
          if (data?.departmentId) setDepartmentId(data.departmentId);
          if (data?.departmentName) setDepartmentName(data.departmentName);
        }
      } catch (err) {
        console.error("Load reception schedule error:", err);
        if (active) {
          setErrorText("حدث خطأ أثناء الاتصال بالخادم");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadData();
      } else if (active) {
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const scheduledStaffIds = useMemo(
    () => new Set(schedule.map((item) => item.staffId)),
    [schedule]
  );

  const receptionCandidates = useMemo(() => {
    const filtered = staff.filter((m) => {
      const roleUpper = (m.role || "").toUpperCase();
      const dept = m.department || "";
      const title = m.jobTitle || "";
      return (
        roleUpper === "RECEPTIONIST" ||
        dept.includes("استقبال") ||
        dept === departmentName ||
        title.includes("استقبال") ||
        scheduledStaffIds.has(m.id)
      );
    });
    return filtered.length > 0 ? filtered : staff;
  }, [staff, scheduledStaffIds, departmentName]);

  const visibleStaff = useMemo(() => {
    const base = staffFilter === "reception" ? receptionCandidates : staff;
    return filterAndRankByName(
      base,
      search,
      (m) => [m.fullName],
      (m) => [m.phone, m.jobTitle, m.department]
    );
  }, [staffFilter, receptionCandidates, staff, search]);

  const scheduleMap = useMemo(() => {
    const map = new Map<string, ReceptionShiftEntry>();
    for (const entry of schedule) {
      map.set(`${entry.staffId}__${entry.day}`, entry);
    }
    return map;
  }, [schedule]);

  const todayStats = useMemo(() => {
    const todayEntries = schedule.filter((s) => s.day === todayKey);
    const onDuty = todayEntries.filter((s) => s.shiftType !== "off");
    const morningCount = onDuty.filter((s) => s.shiftType === "morning").length;
    const eveningOrFullCount = onDuty.filter(
      (s) =>
        s.shiftType === "evening" ||
        s.shiftType === "full" ||
        s.shiftType === "night"
    ).length;
    return {
      totalStaff: visibleStaff.length,
      onDutyCount: onDuty.length,
      morningCount,
      eveningOrFullCount,
    };
  }, [schedule, todayKey, visibleStaff.length]);

  const hrLinkHref = departmentId
    ? `/dashboard/hr/shifts?dept=${encodeURIComponent(departmentId)}`
    : "/dashboard/hr/shifts";

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4 print:hidden">
        <div className="text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الاستقبال والمواعيد</span>
            <span aria-hidden="true">/</span>
            <span>جدول الاستقبال</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <CalendarClock className="w-6 h-6 text-[#0284c7]" />
            <span>جدول الاستقبال والورديات الأسبوعي</span>
          </h1>
          <p className="text-sm text-slate-500">
            عرض ورديات العمل اليومية ونقاط تواجد موظفي قسم «{departmentName}» المعتمدة من الموارد البشرية
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Printer className="w-4 h-4" />
          طباعة الجدول
        </button>
      </div>

      {/* Read-Only Notice Banner */}
      <div className="bg-amber-50/90 border border-amber-200/80 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5 text-xs font-bold text-amber-900">
          <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </span>
          <div>
            <div>هذه الشاشة للعرض فقط ولا يمكن التعديل عليها من هنا</div>
            <div className="text-[11px] font-medium text-amber-700 mt-0.5">
              تتم إدارة وتحديث جدول الاستقبال وجميع جداول الأقسام حصرياً من شاشة «جداول العمل» في قسم الموارد البشرية
            </div>
          </div>
        </div>
        <Link
          href={hrLinkHref}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 text-xs font-bold transition whitespace-nowrap"
        >
          <span>فتح في الموارد البشرية</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Error Banner */}
      {errorText && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl border bg-rose-50 border-rose-200 text-rose-800 text-xs font-bold print:hidden">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {/* Today's Coverage Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              طاقم الاستقبال بالجدول
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1 font-mono tabular-nums">
              {todayStats.totalStaff}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              مناوبون اليوم ({todayLabel})
            </div>
            <div className="text-2xl font-black text-emerald-700 mt-1 font-mono tabular-nums">
              {todayStats.onDutyCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              الوردية الصباحية اليوم
            </div>
            <div className="text-2xl font-black text-sky-700 mt-1 font-mono tabular-nums">
              {todayStats.morningCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Sun className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-slate-500">
              المسائية / الكاملة اليوم
            </div>
            <div className="text-2xl font-black text-indigo-700 mt-1 font-mono tabular-nums">
              {todayStats.eveningOrFullCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Moon className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الموظف أو المسمى الوظيفي..."
            className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0284c7] outline-none text-xs font-semibold text-slate-800"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setStaffFilter("reception")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              staffFilter === "reception"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            فريق الاستقبال
          </button>
          <button
            type="button"
            onClick={() => setStaffFilter("all")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              staffFilter === "all"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            جميع الموظفين ({staff.length})
          </button>
        </div>
      </div>

      {/* Read-only Weekly Roster Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-900">
              توزيع الورديات الأسبوعي ({visibleStaff.length} موظف)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              نسخة للعرض فقط — متزامنة مباشرة مع جدول الاستقبال في الموارد البشرية
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> صباحي
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> مسائي
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> دوام كامل
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> إجازة
            </span>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm font-bold text-slate-400">
            جاري تحميل جدول الاستقبال...
          </div>
        ) : visibleStaff.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">
              لا يوجد موظفون مطابقون للبحث
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-black text-slate-700">
                  <th className="py-3.5 px-4 w-56">الموظف / الدور الوظيفي</th>
                  {WEEK_DAYS.map((day) => {
                    const isToday = day.key === todayKey;
                    return (
                      <th
                        key={day.key}
                        className={`py-3.5 px-3 text-center ${
                          isToday ? "bg-[#dff0fc] text-[#0369a1]" : ""
                        }`}
                      >
                        <div>{day.label}</div>
                        {isToday && (
                          <div className="text-[10px] font-bold mt-0.5">
                            اليوم
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStaff.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-black text-xs text-slate-900">
                        {member.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {formatStaffRoleLabel(member.role, member.jobTitle)}
                      </div>
                      {member.phone && (
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                          {member.phone}
                        </div>
                      )}
                    </td>

                    {WEEK_DAYS.map((day) => {
                      const entry = scheduleMap.get(`${member.id}__${day.key}`);
                      const isToday = day.key === todayKey;
                      const preset = entry
                        ? SHIFT_PRESETS[entry.shiftType]
                        : null;

                      return (
                        <td
                          key={day.key}
                          className={`p-2 align-top ${
                            isToday ? "bg-[#dff0fc]/25" : ""
                          }`}
                        >
                          <div
                            className={`w-full min-h-[72px] p-2.5 rounded-xl border text-right flex flex-col justify-between gap-1 ${
                              entry && preset
                                ? `${preset.bgClass} ${preset.borderClass} ${preset.textClass}`
                                : "border-slate-100 bg-slate-50/40 text-slate-300"
                            }`}
                          >
                            {entry && preset ? (
                              <>
                                <div className="text-[11px] font-black leading-tight">
                                  {preset.label}
                                </div>
                                {entry.shiftType !== "off" && (
                                  <div
                                    dir="ltr"
                                    className="text-[11px] font-bold font-mono tabular-nums text-right"
                                  >
                                    {entry.startTime} - {entry.endTime}
                                  </div>
                                )}
                                {entry.desk && (
                                  <div className="text-[10px] opacity-80 truncate flex items-center gap-1">
                                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{entry.desk}</span>
                                  </div>
                                )}
                                {entry.notes && (
                                  <div className="text-[10px] opacity-75 truncate">
                                    {entry.notes}
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="m-auto text-xs font-semibold">—</div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
