'use client';

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Clock,
  DoorOpen,
  Lock,
  Printer,
  Search,
  Stethoscope,
} from "lucide-react";
import type { DoctorShiftSlot } from "@/lib/doctor-schedule";

export interface OccupancyRoomItem {
  id: string;
  name: string;
  roomNumber: string | null;
  floor: string;
  specialtyId: string | null;
  specialtyName: string | null;
  status: string;
}

export interface OccupancyDoctorItem {
  id: string;
  fullName: string;
  specialtyId: string;
  specialtyName: string;
  slots: DoctorShiftSlot[];
}

interface CellShiftEntry {
  slotId: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  startTime: string;
  endTime: string;
  notes: string;
}

const WEEK_DAYS = [
  { value: 6, label: "السبت" },
  { value: 0, label: "الأحد" },
  { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
] as const;

const SPECIALTY_PALETTES = [
  "bg-sky-50 border-sky-200/80 text-sky-900",
  "bg-teal-50 border-teal-200/80 text-teal-900",
  "bg-indigo-50 border-indigo-200/80 text-indigo-900",
  "bg-emerald-50 border-emerald-200/80 text-emerald-900",
  "bg-amber-50 border-amber-200/80 text-amber-900",
  "bg-violet-50 border-violet-200/80 text-violet-900",
  "bg-rose-50 border-rose-200/80 text-rose-900",
  "bg-cyan-50 border-cyan-200/80 text-cyan-900",
] as const;

function getSpecialtyCardClass(specialtyName: string): string {
  let hash = 0;
  for (let i = 0; i < specialtyName.length; i++) {
    hash = (hash * 31 + specialtyName.charCodeAt(i)) >>> 0;
  }
  return SPECIALTY_PALETTES[hash % SPECIALTY_PALETTES.length];
}

function normalizeLabel(value: string | null | undefined): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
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

function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function hasTimeOverlap(entries: CellShiftEntry[]): boolean {
  if (entries.length < 2) return false;
  for (let i = 0; i < entries.length - 1; i++) {
    const endA = timeToMinutes(entries[i].endTime);
    const startB = timeToMinutes(entries[i + 1].startTime);
    if (startB < endA) return true;
  }
  return false;
}

function formatDoctorDisplay(name: string): string {
  const clean = name.trim();
  if (!clean) return "";
  if (clean.startsWith("د.") || clean.startsWith("د/")) return clean;
  return `د. ${clean}`;
}

export default function RoomOccupancyClient({
  rooms,
  doctors,
}: {
  rooms: OccupancyRoomItem[];
  doctors: OccupancyDoctorItem[];
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [floorFilter, setFloorFilter] = useState("ALL");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const [dayFilter, setDayFilter] = useState<string>("ALL");

  const todayDow = useMemo(() => new Date().getDay(), []);
  const todayLabel = useMemo(
    () => WEEK_DAYS.find((d) => d.value === todayDow)?.label || "",
    [todayDow]
  );

  // Build room -> dayOfWeek -> sorted CellShiftEntry[] map + count unlinked shifts
  const { occupancyMap, unlinkedShiftsCount } = useMemo(() => {
    const map = new Map<string, Map<number, CellShiftEntry[]>>();
    for (const room of rooms) {
      map.set(room.id, new Map<number, CellShiftEntry[]>());
    }

    const roomById = new Map(rooms.map((r) => [r.id, r]));
    const roomByName = new Map<string, OccupancyRoomItem>();
    for (const r of rooms) {
      const nName = normalizeLabel(r.name);
      if (nName && !roomByName.has(nName)) roomByName.set(nName, r);
      if (r.roomNumber) {
        const nNum = normalizeLabel(r.roomNumber);
        const nPrefixed = normalizeLabel(`غرفة ${r.roomNumber}`);
        if (nNum && !roomByName.has(nNum)) roomByName.set(nNum, r);
        if (nPrefixed && !roomByName.has(nPrefixed)) roomByName.set(nPrefixed, r);
      }
    }

    let unlinked = 0;

    for (const doc of doctors) {
      for (const slot of doc.slots) {
        if (!slot.isActive) continue;

        let matchedRoom: OccupancyRoomItem | undefined;
        if (slot.roomId && roomById.has(slot.roomId)) {
          matchedRoom = roomById.get(slot.roomId);
        } else if (slot.roomName) {
          matchedRoom = roomByName.get(normalizeLabel(slot.roomName));
        }

        if (!matchedRoom) {
          unlinked += 1;
          continue;
        }

        const roomDays = map.get(matchedRoom.id);
        if (!roomDays) continue;

        const dayEntries = roomDays.get(slot.dayOfWeek) || [];
        dayEntries.push({
          slotId: `${doc.id}-${slot.id}`,
          doctorId: doc.id,
          doctorName: doc.fullName,
          specialtyId: doc.specialtyId,
          specialtyName: doc.specialtyName,
          startTime: slot.startTime,
          endTime: slot.endTime,
          notes: slot.notes || "",
        });
        roomDays.set(slot.dayOfWeek, dayEntries);
      }
    }

    // Sort shifts inside every cell chronologically
    for (const roomDays of map.values()) {
      for (const [day, entries] of roomDays.entries()) {
        entries.sort(
          (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
        );
        roomDays.set(day, entries);
      }
    }

    return { occupancyMap: map, unlinkedShiftsCount: unlinked };
  }, [rooms, doctors]);

  const floorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rooms) {
      if (r.floor) set.add(r.floor);
    }
    return Array.from(set);
  }, [rooms]);

  const specialtyOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rooms) {
      if (r.specialtyId && r.specialtyName) {
        map.set(r.specialtyId, r.specialtyName);
      }
    }
    for (const doc of doctors) {
      if (doc.specialtyId && doc.specialtyName) {
        map.set(doc.specialtyId, doc.specialtyName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }, [rooms, doctors]);

  const visibleDays = useMemo(() => {
    if (dayFilter === "ALL") return WEEK_DAYS;
    const target = Number(dayFilter);
    return WEEK_DAYS.filter((d) => d.value === target);
  }, [dayFilter]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return rooms.filter((room) => {
      if (floorFilter !== "ALL" && room.floor !== floorFilter) {
        return false;
      }

      const roomDays = occupancyMap.get(room.id);
      const allRoomEntries: CellShiftEntry[] = [];
      if (roomDays) {
        for (const day of visibleDays) {
          const entries = roomDays.get(day.value) || [];
          allRoomEntries.push(...entries);
        }
      }

      if (specialtyFilter !== "ALL") {
        const matchesDefaultSpec = room.specialtyId === specialtyFilter;
        const matchesScheduledSpec = allRoomEntries.some(
          (e) => e.specialtyId === specialtyFilter
        );
        if (!matchesDefaultSpec && !matchesScheduledSpec) {
          return false;
        }
      }

      if (!q) return true;

      const haystackParts = [
        room.name,
        room.roomNumber || "",
        room.floor,
        room.specialtyName || "",
        ...allRoomEntries.map((e) => e.specialtyName),
        ...allRoomEntries.map((e) => e.doctorName),
      ];
      return haystackParts.join(" ").toLowerCase().includes(q);
    });
  }, [rooms, floorFilter, specialtyFilter, searchQuery, occupancyMap, visibleDays]);

  const stats = useMemo(() => {
    let occupiedTodayCount = 0;
    const activeSpecialties = new Set<string>();

    for (const room of rooms) {
      const roomDays = occupancyMap.get(room.id);
      const todayEntries = roomDays?.get(todayDow) || [];
      if (todayEntries.length > 0) {
        occupiedTodayCount += 1;
      }
      if (roomDays) {
        for (const entries of roomDays.values()) {
          for (const entry of entries) {
            if (entry.specialtyName) activeSpecialties.add(entry.specialtyName);
          }
        }
      }
    }

    return {
      totalRooms: rooms.length,
      occupiedTodayCount,
      scheduledSpecialtiesCount: activeSpecialties.size,
    };
  }, [rooms, occupancyMap, todayDow]);

  return (
    <div className="p-6 md:p-8 w-full min-h-screen space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-black text-slate-900">
                جدول إشغال الغرف
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold">
                <Lock className="w-3 h-3 text-slate-500" />
                للعرض فقط — غير قابل للتعديل
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              توزيع التخصصات ومواعيد العيادات داخل كل غرفة على مدار أيام الأسبوع
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="print:hidden px-4 py-2.5 rounded-xl bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0284c7] text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          طباعة الجدول
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>إجمالي الغرف النشطة</span>
            <DoorOpen className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {stats.totalRooms}{" "}
            <span className="text-xs font-bold text-slate-400">غرفة</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>الغرف المشغولة اليوم ({todayLabel})</span>
            <Building2 className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-teal-700 tabular-nums mt-2">
            {stats.occupiedTodayCount}{" "}
            <span className="text-xs font-bold text-slate-400">
              من {stats.totalRooms}
            </span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>التخصصات الموزعة على الغرف</span>
            <Stethoscope className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {stats.scheduledSpecialtiesCount}{" "}
            <span className="text-xs font-bold text-slate-400">تخصص</span>
          </p>
        </div>
      </div>

      {/* Read-Only Filters & Matrix Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="print:hidden p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالغرفة، التخصص، أو الطبيب..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#0284c7] outline-none"
              />
            </div>

            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:border-[#0284c7]"
            >
              <option value="ALL">جميع الأدوار</option>
              {floorOptions.map((fl) => (
                <option key={fl} value={fl}>
                  {fl}
                </option>
              ))}
            </select>

            <select
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:border-[#0284c7]"
            >
              <option value="ALL">جميع التخصصات</option>
              {specialtyOptions.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.name}
                </option>
              ))}
            </select>

            <select
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:bg-white focus:border-[#0284c7]"
            >
              <option value="ALL">جميع أيام الأسبوع</option>
              {WEEK_DAYS.map((d) => (
                <option key={d.value} value={String(d.value)}>
                  {d.label}
                  {d.value === todayDow ? " (اليوم)" : ""}
                </option>
              ))}
            </select>
          </div>

          {(searchQuery ||
            floorFilter !== "ALL" ||
            specialtyFilter !== "ALL" ||
            dayFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFloorFilter("ALL");
                setSpecialtyFilter("ALL");
                setDayFilter("ALL");
              }}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition cursor-pointer"
            >
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        {filteredRooms.length === 0 ? (
          <div className="p-14 text-center space-y-2">
            <DoorOpen className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-600">
              {rooms.length === 0
                ? "لا توجد غرف عيادات مسجلة حالياً"
                : "لا توجد غرف مطابقة لمعايير البحث الحالية"}
            </p>
            <p className="text-xs text-slate-400">
              يتم تحديث هذا الجدول تلقائياً من بيانات الغرف وجدول ورديات الأطباء
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse min-w-[920px]">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-black text-slate-600">
                  <th className="py-4 px-4 sticky right-0 z-10 bg-slate-50 border-l border-slate-200 min-w-[190px]">
                    الغرفة / الدور
                  </th>
                  {visibleDays.map((day) => {
                    const isToday = day.value === todayDow;
                    return (
                      <th
                        key={day.value}
                        className={`py-4 px-3 text-center border-l border-slate-200/70 last:border-l-0 min-w-[148px] ${
                          isToday ? "bg-[#eaf5fd] text-[#0284c7]" : ""
                        }`}
                      >
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <span>{day.label}</span>
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[#0284c7] text-white text-[10px] font-bold">
                              اليوم
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-xs">
                {filteredRooms.map((room) => {
                  const roomDays = occupancyMap.get(room.id);
                  return (
                    <tr
                      key={room.id}
                      className="hover:bg-slate-50/50 transition-colors align-top"
                    >
                      {/* Sticky Room Info Cell */}
                      <td className="py-3.5 px-4 sticky right-0 z-10 bg-white border-l border-slate-200">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-7 h-7 rounded-lg bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                              <DoorOpen className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-black text-slate-900 leading-tight">
                                {room.name}
                              </p>
                              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                {room.roomNumber ? `غرفة ${room.roomNumber} · ` : ""}
                                {room.floor}
                              </p>
                            </div>
                          </div>
                          {room.specialtyName && (
                            <p className="text-[11px] font-bold text-[#0284c7] bg-[#f0f9ff] border border-[#bae6fd]/70 rounded-lg px-2 py-0.5 inline-block mt-1">
                              الأساسي: {room.specialtyName}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Day Columns */}
                      {visibleDays.map((day) => {
                        const isToday = day.value === todayDow;
                        const rawEntries = roomDays?.get(day.value) || [];
                        const entries =
                          specialtyFilter === "ALL"
                            ? rawEntries
                            : rawEntries.filter(
                                (e) => e.specialtyId === specialtyFilter
                              );
                        const overlap = hasTimeOverlap(entries);

                        return (
                          <td
                            key={day.value}
                            className={`py-3 px-2.5 border-l border-slate-100 last:border-l-0 align-top ${
                              isToday ? "bg-[#f4faff]/70" : ""
                            }`}
                          >
                            {entries.length === 0 ? (
                              <div className="h-full min-h-[58px] rounded-xl border border-dashed border-slate-200/80 flex items-center justify-center text-[11px] font-semibold text-slate-400">
                                متاحة
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {overlap && (
                                  <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    <span>تداخل وقت</span>
                                  </div>
                                )}
                                {entries.map((entry) => (
                                  <div
                                    key={entry.slotId}
                                    className={`p-2.5 rounded-xl border space-y-1 ${getSpecialtyCardClass(
                                      entry.specialtyName
                                    )}`}
                                  >
                                    <p className="font-black text-xs leading-snug">
                                      {entry.specialtyName}
                                    </p>
                                    <p className="text-[11px] font-bold opacity-85 truncate">
                                      {formatDoctorDisplay(entry.doctorName)}
                                    </p>
                                    <div className="flex items-center gap-1 text-[10px] font-semibold opacity-75 pt-0.5">
                                      <Clock className="w-3 h-3 shrink-0" />
                                      <span dir="ltr">
                                        {formatTime12(entry.startTime)} -{" "}
                                        {formatTime12(entry.endTime)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Informational Footer Note */}
      {unlinkedShiftsCount > 0 && (
        <div className="print:hidden bg-amber-50/80 border border-amber-200/80 rounded-2xl px-4 py-3 text-xs text-amber-900 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            توجد <strong>{unlinkedShiftsCount}</strong> فترة في جدول الأطباء غير
            مرتبطة بغرفة محددة حتى الآن؛ لعرضها هنا يتم تحديد الغرفة من شاشة
            إدارة ورديات الأطباء.
          </span>
        </div>
      )}
    </div>
  );
}
