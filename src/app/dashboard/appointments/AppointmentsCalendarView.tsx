'use client';

import { useState, useMemo } from "react";
import {
  ChevronRight,
  ChevronLeft,
  Stethoscope,
  Plus,
} from "lucide-react";

export default function AppointmentsCalendarView({
  appointments = [],
  doctors = [],
  onQuickBook,
}: {
  appointments?: any[];
  doctors?: any[];
  onQuickBook?: (dateStr: string, timeStr: string) => void;
}) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedDoctor, setSelectedDoctor] = useState("ALL");
  const [viewMode, setViewMode] = useState<"DAY" | "WEEK" | "MONTH">("WEEK");

  const timeSlots = [
    "09:00", "10:00", "11:00", "12:00", "13:00",
    "14:00", "15:00", "16:00", "17:00", "18:00",
    "19:00", "20:00", "21:00", "22:00"
  ];

  const weekDays = useMemo(() => {
    const base = new Date(selectedDate + "T12:00:00");
    const dayOfWeek = base.getDay();
    const start = new Date(base);
    start.setDate(base.getDate() - dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d.toISOString().split("T")[0];
    });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const base = new Date(selectedDate + "T12:00:00");
    const year = base.getFullYear();
    const month = base.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDay.getDay(); i++) cells.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      cells.push(new Date(year, month, d, 12).toISOString().split("T")[0]);
    }
    return cells;
  }, [selectedDate]);

  const normalizedAppointments = useMemo(() => {
    return (appointments || [])
      .map((apt: any) => {
        const rawDate = apt.date || apt.appointmentDate || apt.createdAt || "";
        const datePart = rawDate ? new Date(rawDate).toISOString().split("T")[0] : selectedDate;
        const rawTime = apt.time || apt.startTime || (typeof rawDate === "string" && rawDate.includes("T") ? rawDate.split("T")[1]?.slice(0, 5) : "10:00");
        const hourPrefix = (rawTime || "10:00").slice(0, 2) + ":00";
        const serviceText =
          Array.isArray(apt.serviceNames) && apt.serviceNames.length > 0
            ? apt.serviceNames.join(" + ")
            : apt.type === "FOLLOW_UP"
              ? "متابعة"
              : "كشف جديد";
        return {
          ...apt,
          _date: datePart,
          _time: rawTime || "10:00",
          _hourSlot: timeSlots.includes(hourPrefix) ? hourPrefix : "10:00",
          _patient: apt.patient?.name || apt.patient?.fullName || apt.patientName || "مريض",
          _doctor: apt.doctor?.name || apt.doctor?.fullName || apt.doctorName || "طبيب عام",
          _service: serviceText,
        };
      })
      .filter((apt: any) => selectedDoctor === "ALL" || apt.doctorId === selectedDoctor);
  }, [appointments, selectedDate, selectedDoctor]);

  const shiftDate = (days: number) => {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split("T")[0]);
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case "COMPLETED":
        return "bg-emerald-100 border-emerald-400 text-emerald-900";
      case "IN_PROGRESS":
      case "CHECKED_IN":
        return "bg-amber-100 border-amber-400 text-amber-900";
      case "CANCELLED":
        return "bg-rose-100 border-rose-300 text-rose-800 line-through opacity-70";
      default:
        return "bg-teal-50 border-teal-400 text-teal-900";
    }
  };

  const formatArabicDay = (iso: string) => {
    const d = new Date(iso + "T12:00:00");
    return d.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "short" });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftDate(viewMode === "MONTH" ? -30 : viewMode === "WEEK" ? -7 : -1)}
            className="p-2 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 text-slate-700"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(new Date().toISOString().split("T")[0])}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            اليوم
          </button>
          <button
            type="button"
            onClick={() => shiftDate(viewMode === "MONTH" ? 30 : viewMode === "WEEK" ? 7 : 1)}
            className="p-2 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 text-slate-700"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold bg-white text-slate-800"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {doctors.length > 0 && (
            <select
              value={selectedDoctor}
              onChange={(e) => setSelectedDoctor(e.target.value)}
              className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold bg-white"
            >
              <option value="ALL">جميع الأطباء</option>
              {doctors.map((doc: any) => (
                <option key={doc.id} value={doc.id}>
                  د. {doc.name || doc.fullName}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex bg-slate-200/70 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode("DAY")}
              className={`px-3 py-1 rounded-lg transition ${viewMode === "DAY" ? "bg-teal-600 text-white shadow-xs" : "text-slate-600"}`}
            >
              يومي
            </button>
            <button
              type="button"
              onClick={() => setViewMode("WEEK")}
              className={`px-3 py-1 rounded-lg transition ${viewMode === "WEEK" ? "bg-teal-600 text-white shadow-xs" : "text-slate-600"}`}
            >
              أسبوعي
            </button>
            <button
              type="button"
              onClick={() => setViewMode("MONTH")}
              className={`px-3 py-1 rounded-lg transition ${viewMode === "MONTH" ? "bg-teal-600 text-white shadow-xs" : "text-slate-600"}`}
            >
              شهري
            </button>
          </div>
        </div>
      </div>

      {viewMode === "MONTH" && (
        <div className="p-4">
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-500 mb-2">
            {["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"].map((d) => (
              <div key={d} className="py-1.5 bg-slate-50 rounded-lg">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthDays.map((dayIso, idx) => {
              if (!dayIso) return <div key={idx} className="min-h-[95px] bg-slate-50/40 rounded-xl" />;
              const dayApts = normalizedAppointments.filter((a: any) => a._date === dayIso);
              const isToday = dayIso === new Date().toISOString().split("T")[0];
              return (
                <div
                  key={dayIso}
                  onClick={() => {
                    setSelectedDate(dayIso);
                    setViewMode("DAY");
                  }}
                  className={`min-h-[100px] p-2 rounded-xl border cursor-pointer transition hover:border-teal-500 flex flex-col justify-between ${
                    isToday ? "border-teal-500 bg-teal-50/30" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex justify-between items-center">
                    <span className={`text-xs font-black ${isToday ? "text-teal-700" : "text-slate-700"}`}>
                      {Number(dayIso.split("-")[2])}
                    </span>
                    {dayApts.length > 0 && (
                      <span className="text-[10px] font-bold bg-teal-600 text-white px-1.5 py-0.5 rounded-full">
                        {dayApts.length}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 mt-1 overflow-hidden">
                    {dayApts.slice(0, 2).map((apt: any) => (
                      <div key={apt.id} className="text-[10px] truncate px-1.5 py-0.5 rounded bg-teal-50 text-teal-900 font-bold">
                        {apt._time} - {apt._patient}
                      </div>
                    ))}
                    {dayApts.length > 2 && (
                      <div className="text-[10px] text-slate-500 font-bold">+{dayApts.length - 2} مواعيد أخرى</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(viewMode === "DAY" || viewMode === "WEEK") && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="p-3 w-20 text-slate-500 font-bold border-l">الساعة</th>
                {(viewMode === "DAY" ? [selectedDate] : weekDays).map((dayIso) => {
                  const isToday = dayIso === new Date().toISOString().split("T")[0];
                  return (
                    <th
                      key={dayIso}
                      className={`p-3 font-black border-l text-center ${
                        isToday ? "bg-teal-50 text-teal-800" : "text-slate-700"
                      }`}
                    >
                      {formatArabicDay(dayIso)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {timeSlots.map((slot) => (
                <tr key={slot} className="hover:bg-slate-50/50">
                  <td className="p-2.5 font-mono font-bold text-slate-500 bg-slate-50/60 border-l text-center">
                    {slot}
                  </td>
                  {(viewMode === "DAY" ? [selectedDate] : weekDays).map((dayIso) => {
                    const slotApts = normalizedAppointments.filter(
                      (a: any) => a._date === dayIso && a._hourSlot === slot
                    );
                    return (
                      <td
                        key={dayIso + slot}
                        onClick={() => onQuickBook && onQuickBook(dayIso, slot)}
                        className="p-1.5 border-l align-top min-h-[56px] cursor-pointer group hover:bg-teal-50/30 transition"
                      >
                        <div className="space-y-1">
                          {slotApts.map((apt: any) => (
                            <div
                              key={apt.id}
                              onClick={(e) => e.stopPropagation()}
                              className={`p-2 rounded-lg border-r-4 text-[11px] ${getStatusBadge(apt.status)}`}
                            >
                              <div className="font-black flex items-center justify-between gap-1">
                                <span className="truncate">{apt._patient}</span>
                                <span className="font-mono text-[10px] opacity-80">{apt._time}</span>
                              </div>
                              <div className="text-[10px] opacity-80 flex items-center gap-1 mt-0.5 truncate">
                                <Stethoscope className="w-3 h-3 shrink-0" />
                                {String(apt._doctor).trim().startsWith("د.") ? apt._doctor : `د. ${apt._doctor}`}
                              </div>
                              <div className="text-[10px] opacity-75 truncate mt-0.5">
                                {apt._service}
                              </div>
                            </div>
                          ))}
                          {slotApts.length === 0 && (
                            <div className="opacity-0 group-hover:opacity-100 text-[10px] text-teal-700 font-bold flex items-center justify-center py-2 gap-1">
                              <Plus className="w-3 h-3" /> حجز
                            </div>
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
  );
}
