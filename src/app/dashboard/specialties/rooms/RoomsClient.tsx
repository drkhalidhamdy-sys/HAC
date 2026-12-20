'use client';

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  DoorOpen,
  Layers,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";

type RoomStatus = "AVAILABLE" | "OCCUPIED" | "CLEANING" | "MAINTENANCE";

interface ClinicRoomRecord {
  id: string;
  name: string;
  roomNumber?: string | null;
  floor?: string | null;
  specialtyId?: string | null;
  specialtyName?: string | null;
  status: string;
  notes?: string | null;
  isActive: boolean;
}

interface SpecialtyOption {
  id: string;
  name: string;
  isActive: boolean;
}

const FLOOR_PRESETS = [
  "الدور الأرضي",
  "الدور الأول",
  "الدور الثاني",
  "الدور الثالث",
  "الدور الرابع",
];

const ROOM_STATUS_OPTIONS: {
  value: RoomStatus;
  label: string;
  badgeClass: string;
}[] = [
  {
    value: "AVAILABLE",
    label: "متاحة",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
  },
  {
    value: "OCCUPIED",
    label: "مشغولة",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",
  },
  {
    value: "CLEANING",
    label: "جاري التعقيم",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100",
  },
  {
    value: "MAINTENANCE",
    label: "تحت الصيانة",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
  },
];

function getStatusMeta(status?: string) {
  return (
    ROOM_STATUS_OPTIONS.find((s) => s.value === status) || ROOM_STATUS_OPTIONS[0]
  );
}

export default function RoomsClient({
  initialRooms = [],
  specialties = [],
}: {
  initialRooms: ClinicRoomRecord[];
  specialties: SpecialtyOption[];
}) {
  const router = useRouter();
  const [rooms, setRooms] = useState<ClinicRoomRecord[]>(initialRooms);
  const [floorFilter, setFloorFilter] = useState<string>("ALL");
  const [specialtyFilter, setSpecialtyFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalMode, setModalMode] = useState<null | "CREATE" | "EDIT">(null);
  const [editingRoom, setEditingRoom] = useState<ClinicRoomRecord | null>(null);
  const [formFloor, setFormFloor] = useState("الدور الأول");
  const [formRoomNumber, setFormRoomNumber] = useState("");
  const [formName, setFormName] = useState("");
  const [formSpecialtyId, setFormSpecialtyId] = useState("");
  const [formStatus, setFormStatus] = useState<RoomStatus>("AVAILABLE");
  const [formNotes, setFormNotes] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const refreshRooms = async () => {
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/specialties/rooms", {
        headers: { ...authHeaders },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.rooms)) {
          setRooms(data.rooms);
        }
      }
    } catch {
      // fallback to server refresh
    }
    router.refresh();
  };

  const floors = useMemo(() => {
    const unique = new Set<string>();
    for (const r of rooms) {
      if (r.floor && r.floor.trim()) unique.add(r.floor.trim());
    }
    return Array.from(unique);
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      const roomFloor = (r.floor || "غير مصنف").trim();
      if (floorFilter !== "ALL" && roomFloor !== floorFilter) return false;
      if (specialtyFilter !== "ALL" && (r.specialtyId || "") !== specialtyFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.roomNumber || "").toLowerCase().includes(q) ||
        roomFloor.toLowerCase().includes(q) ||
        (r.specialtyName || "").toLowerCase().includes(q) ||
        (r.notes || "").toLowerCase().includes(q)
      );
    });
  }, [rooms, floorFilter, specialtyFilter, statusFilter, searchQuery]);

  const groupedByFloor = useMemo(() => {
    const map = new Map<string, ClinicRoomRecord[]>();
    for (const room of filteredRooms) {
      const key = (room.floor || "أدوار أخرى").trim();
      const list = map.get(key) || [];
      list.push(room);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [filteredRooms]);

  const stats = useMemo(() => {
    const activeRooms = rooms.filter((r) => r.isActive);
    const availableCount = activeRooms.filter((r) => r.status === "AVAILABLE").length;
    const occupiedCount = activeRooms.filter((r) => r.status === "OCCUPIED").length;
    return {
      total: rooms.length,
      availableCount,
      occupiedCount,
      floorsCount: floors.length,
    };
  }, [rooms, floors]);

  const openCreateModal = () => {
    setEditingRoom(null);
    setFormFloor(floorFilter !== "ALL" ? floorFilter : "الدور الأول");
    setFormRoomNumber("");
    setFormName("");
    setFormSpecialtyId(
      specialtyFilter !== "ALL" ? specialtyFilter : specialties[0]?.id || ""
    );
    setFormStatus("AVAILABLE");
    setFormNotes("");
    setFormIsActive(true);
    setModalError("");
    setModalMode("CREATE");
  };

  const openEditModal = (room: ClinicRoomRecord) => {
    setEditingRoom(room);
    setFormFloor(room.floor || "الدور الأول");
    setFormRoomNumber(room.roomNumber || "");
    setFormName(room.name);
    setFormSpecialtyId(room.specialtyId || "");
    setFormStatus((room.status as RoomStatus) || "AVAILABLE");
    setFormNotes(room.notes || "");
    setFormIsActive(Boolean(room.isActive));
    setModalError("");
    setModalMode("EDIT");
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formFloor.trim()) {
      setModalError("يرجى إدخال الدور واسم الغرفة / العيادة");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modalMode === "EDIT" && editingRoom;
      const res = await fetch("/api/specialties/rooms", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: isEdit ? editingRoom.id : undefined,
          floor: formFloor.trim(),
          roomNumber: formRoomNumber.trim(),
          name: formName.trim(),
          specialtyId: formSpecialtyId || null,
          status: formStatus,
          notes: formNotes.trim(),
          isActive: formIsActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ بيانات الغرفة");

      setModalMode(null);
      await refreshRooms();
      showFeedback(
        "success",
        isEdit
          ? `تم تحديث بيانات «${formName.trim()}» بنجاح`
          : `تمت إضافة الغرفة «${formName.trim()}» بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCycleStatus = async (room: ClinicRoomRecord) => {
    if (busyId === room.id) return;
    const order: RoomStatus[] = ["AVAILABLE", "OCCUPIED", "CLEANING", "MAINTENANCE"];
    const currentIndex = order.indexOf(room.status as RoomStatus);
    const nextStatus = order[(currentIndex + 1) % order.length];

    setBusyId(room.id);
    setRooms((prev) =>
      prev.map((r) => (r.id === room.id ? { ...r, status: nextStatus } : r))
    );

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/specialties/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: room.id, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تحديث حالة الغرفة");
      router.refresh();
    } catch (err: any) {
      setRooms((prev) =>
        prev.map((r) => (r.id === room.id ? { ...r, status: room.status } : r))
      );
      showFeedback("error", err?.message || "تعذر تحديث حالة الغرفة");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRoom = async (room: ClinicRoomRecord) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/specialties/rooms?id=${encodeURIComponent(room.id)}`, {
        method: "DELETE",
        headers: { ...authHeaders },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حذف الغرفة");

      setConfirmDeleteId(null);
      await refreshRooms();
      showFeedback("success", `تم حذف الغرفة «${room.name}» بنجاح`);
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر حذف الغرفة");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">أدوار وغرف العيادات</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تنظيم طوابق المركز وغرف الكشف وربط كل غرفة بالتخصص الطبي ومتابعة حالتها التشغيلية
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة غرفة / عيادة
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
          <span className="text-xs font-semibold text-slate-500">إجمالي الغرف والعيادات</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.total}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الغرف المتاحة الآن</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1.5">
            {stats.availableCount}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الغرف المشغولة</span>
          <p className="text-2xl font-black text-amber-700 font-mono tabular-nums mt-1.5">
            {stats.occupiedCount}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">عدد الأدوار المسجلة</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.floorsCount}
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الغرفة أو الرقم أو الدور..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          <select
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الأدوار ({rooms.length})</option>
            {floors.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع التخصصات</option>
            {specialties.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع الحالات</option>
            {ROOM_STATUS_OPTIONS.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Rooms Grouped by Floor */}
      {groupedByFloor.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <DoorOpen className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-700">
            {rooms.length === 0
              ? "لا توجد أدوار أو غرف عيادات مسجلة بعد"
              : "لا توجد غرف تطابق معايير البحث الحالية"}
          </p>
          <p className="text-xs text-slate-500">
            ابدأ بإضافة أدوار المركز وغرف الكشف وربط كل غرفة بالتخصص الطبي المناسب
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-1 inline-flex items-center gap-2 bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة أول غرفة
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByFloor.map(([floorName, floorRooms]) => (
            <section key={floorName} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#0284c7]" />
                  <h2 className="text-sm font-black text-slate-800">{floorName}</h2>
                  <span className="text-xs font-semibold text-slate-500">
                    ({floorRooms.length} غرفة)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {floorRooms.map((room) => {
                  const statusMeta = getStatusMeta(room.status);
                  return (
                    <div
                      key={room.id}
                      className={`bg-white rounded-2xl border p-5 space-y-3.5 transition ${
                        room.isActive
                          ? "border-slate-200/90 shadow-xs hover:border-slate-300"
                          : "border-slate-200/70 bg-slate-50/70 opacity-75"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
                            <DoorOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-bold text-slate-900 text-sm truncate">
                              {room.name}
                            </h3>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              {room.roomNumber && (
                                <span className="font-mono font-bold text-slate-700">
                                  غرفة {room.roomNumber}
                                </span>
                              )}
                              {room.roomNumber && <span aria-hidden="true">·</span>}
                              <span>{room.isActive ? "نشطة" : "معطلة"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(room)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#0284c7] hover:bg-slate-100 cursor-pointer"
                            title="تعديل الغرفة"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(room.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="حذف الغرفة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 flex items-center gap-1.5">
                        <Stethoscope className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold">
                          {room.specialtyName || "غرفة عامة (غير مرتبطة بتخصص)"}
                        </span>
                      </div>

                      {room.notes && (
                        <p className="text-[11px] text-slate-500 line-clamp-2">{room.notes}</p>
                      )}

                      {confirmDeleteId === room.id ? (
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-rose-700">
                            تأكيد حذف الغرفة؟
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleDeleteRoom(room)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === room.id}
                          onClick={() => handleCycleStatus(room)}
                          title="اضغط لتغيير حالة الغرفة"
                          className={`w-full py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Add / Edit Room Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {modalMode === "EDIT" ? "تعديل بيانات الغرفة" : "إضافة غرفة / عيادة جديدة"}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الدور / الطابق *
                </label>
                <input
                  type="text"
                  required
                  value={formFloor}
                  onChange={(e) => setFormFloor(e.target.value)}
                  placeholder="مثال: الدور الأول"
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {FLOOR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormFloor(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        formFloor === preset
                          ? "bg-[#0284c7] text-white border-[#0284c7]"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اسم العيادة / الغرفة *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="مثال: عيادة الأسنان 1 / عيادة الباطنة"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    رقم الغرفة
                  </label>
                  <input
                    type="text"
                    value={formRoomNumber}
                    onChange={(e) => setFormRoomNumber(e.target.value)}
                    placeholder="مثال: 101"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    التخصص المرتبط
                  </label>
                  <select
                    value={formSpecialtyId}
                    onChange={(e) => setFormSpecialtyId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- غرفة عامة / بدون تخصص محدد --</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    حالة الغرفة
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as RoomStatus)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    {ROOM_STATUS_OPTIONS.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ملاحظات وتجهيزات الغرفة (اختياري)
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="مثال: مجهزة بوحدة أسنان وجهاز أشعة..."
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
                <span className="text-xs font-bold text-slate-700">غرفة نشطة ومتاحة للحجز</span>
              </label>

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
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting
                    ? "جاري الحفظ..."
                    : modalMode === "EDIT"
                      ? "حفظ التعديلات"
                      : "إضافة الغرفة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
