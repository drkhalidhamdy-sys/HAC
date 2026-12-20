'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import { formatEGP } from "@/lib/safes";

interface SpecialtyOption {
  id: string;
  name: string;
  isActive: boolean;
}

interface ServiceItem {
  id: string;
  name: string;
  code: string;
  specialtyId: string;
  specialty: string;
  price: number;
  type: string;
  isPackage: boolean;
  sessionsCount: number;
  isActive: boolean;
}

const SERVICE_TYPES = [
  { value: "CONSULTATION", label: "كشف" },
  { value: "FOLLOW_UP", label: "إعادة / متابعة" },
  { value: "PROCEDURE", label: "إجراء طبي" },
  { value: "SESSION", label: "جلسة علاجية" },
  { value: "LAB_RADIOLOGY", label: "تحاليل / أشعة" },
  { value: "PACKAGE", label: "باقة علاجية" },
];

function getServiceTypeLabel(code?: string) {
  return SERVICE_TYPES.find((t) => t.value === code)?.label || "خدمة طبية";
}

export default function ServicesClient({
  initialSpecialties = [],
  initialServices = [],
}: {
  initialSpecialties: SpecialtyOption[];
  initialServices: ServiceItem[];
}) {
  const router = useRouter();
  const [specialtiesList, setSpecialtiesList] =
    useState<SpecialtyOption[]>(initialSpecialties);
  const [servicesList, setServicesList] = useState<ServiceItem[]>(initialServices);
  const [selectedSpecialtyFilter, setSelectedSpecialtyFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalMode, setModalMode] = useState<null | "CREATE" | "EDIT">(null);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [formSpecialtyId, setFormSpecialtyId] = useState("");
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formType, setFormType] = useState("CONSULTATION");
  const [formIsPackage, setFormIsPackage] = useState(false);
  const [formSessionsCount, setFormSessionsCount] = useState("1");
  const [formIsActive, setFormIsActive] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Sync local state whenever server props refresh
  useEffect(() => {
    setSpecialtiesList(initialSpecialties);
  }, [initialSpecialties]);

  useEffect(() => {
    setServicesList(initialServices);
  }, [initialServices]);

  const activeSpecialties = useMemo(
    () => specialtiesList.filter((s) => s.isActive),
    [specialtiesList]
  );

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const refreshData = useCallback(async () => {
    try {
      const authHeaders = await getAuthHeaders();
      if (!authHeaders.Authorization) return;

      const [srvRes, specRes] = await Promise.all([
        fetch("/api/services?includeInactive=1", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
        fetch("/api/specialties", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
      ]);

      if (srvRes.ok) {
        const data = await srvRes.json().catch(() => null);
        if (Array.isArray(data)) {
          setServicesList(data);
        }
      }

      if (specRes.ok) {
        const specs = await specRes.json().catch(() => null);
        if (Array.isArray(specs)) {
          setSpecialtiesList(specs);
        }
      }
    } catch {
      // keep current data if offline/transient
    }
  }, []);

  // Ensure live data is synced on mount (handles newly created specialties or cached navigation)
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Support direct ?new=1 or ?modal=service link from quick actions
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1" || params.get("modal") === "service") {
      const defaultSpec =
        initialSpecialties.find((s) => s.isActive)?.id ||
        initialSpecialties[0]?.id ||
        "";
      setEditingService(null);
      setFormSpecialtyId(defaultSpec);
      setFormName("");
      setFormCode("");
      setFormPrice("");
      setFormType("CONSULTATION");
      setFormIsPackage(false);
      setFormSessionsCount("1");
      setFormIsActive(true);
      setModalError("");
      setModalMode("CREATE");
    }
  }, [initialSpecialties]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return servicesList.filter((srv) => {
      if (selectedSpecialtyFilter !== "ALL" && srv.specialtyId !== selectedSpecialtyFilter) {
        return false;
      }
      if (statusFilter === "ACTIVE" && !srv.isActive) return false;
      if (statusFilter === "INACTIVE" && srv.isActive) return false;
      if (!q) return true;
      return (
        (srv.name || "").toLowerCase().includes(q) ||
        (srv.specialty || "").toLowerCase().includes(q) ||
        (srv.code || "").toLowerCase().includes(q)
      );
    });
  }, [servicesList, selectedSpecialtyFilter, statusFilter, searchQuery]);

  const openCreateModal = () => {
    const defaultSpec =
      selectedSpecialtyFilter !== "ALL"
        ? selectedSpecialtyFilter
        : activeSpecialties[0]?.id || specialtiesList[0]?.id || "";
    setEditingService(null);
    setFormSpecialtyId(defaultSpec);
    setFormName("");
    setFormCode("");
    setFormPrice("");
    setFormType("CONSULTATION");
    setFormIsPackage(false);
    setFormSessionsCount("1");
    setFormIsActive(true);
    setModalError("");
    setModalMode("CREATE");
  };

  const openEditModal = (srv: ServiceItem) => {
    setEditingService(srv);
    setFormSpecialtyId(srv.specialtyId || "");
    setFormName(srv.name || "");
    setFormCode(srv.code || "");
    setFormPrice(String(srv.price ?? 0));
    setFormType(srv.type || "CONSULTATION");
    setFormIsPackage(Boolean(srv.isPackage));
    setFormSessionsCount(String(srv.sessionsCount || 1));
    setFormIsActive(Boolean(srv.isActive));
    setModalError("");
    setModalMode("EDIT");
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSpecialtyId) {
      setModalError("يجب اختيار التخصص الطبي المرتبط بالخدمة قبل الحفظ");
      return;
    }
    if (!formName.trim()) {
      setModalError("يرجى إدخال اسم الخدمة");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modalMode === "EDIT" && editingService;
      const res = await fetch("/api/services", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: isEdit ? editingService.id : undefined,
          specialtyId: formSpecialtyId,
          name: formName.trim(),
          code: formCode.trim(),
          price: Number(formPrice || 0),
          type: formType,
          isPackage: formIsPackage,
          sessionsCount: formIsPackage ? Number(formSessionsCount || 1) : 1,
          isActive: formIsActive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الخدمة الطبية");

      const specName =
        specialtiesList.find((s) => s.id === formSpecialtyId)?.name ||
        data?.service?.specialty ||
        "غير محدد";

      if (data?.service?.id) {
        const normalized: ServiceItem = {
          id: data.service.id,
          name: data.service.name || formName.trim(),
          code: data.service.code || "",
          specialtyId: data.service.specialtyId || formSpecialtyId,
          specialty: data.service.specialty || specName,
          price: Number(data.service.price ?? formPrice ?? 0),
          type: data.service.type || formType,
          isPackage: Boolean(data.service.isPackage),
          sessionsCount: Number(data.service.sessionsCount || 1),
          isActive: Boolean(data.service.isActive),
        };
        setServicesList((prev) =>
          isEdit
            ? prev.map((item) => (item.id === normalized.id ? normalized : item))
            : [...prev, normalized].sort((a, b) => a.name.localeCompare(b.name, "ar"))
        );
      }

      setModalMode(null);
      await refreshData();
      router.refresh();
      showFeedback(
        "success",
        isEdit
          ? `تم تحديث الخدمة «${formName.trim()}» بنجاح`
          : `تمت إضافة الخدمة «${formName.trim()}» وربطها بالتخصص بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (srv: ServiceItem) => {
    if (togglingId === srv.id) return;
    const nextActive = !srv.isActive;
    setTogglingId(srv.id);
    setServicesList((prev) =>
      prev.map((item) => (item.id === srv.id ? { ...item, isActive: nextActive } : item))
    );

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: srv.id, isActive: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر تحديث حالة الخدمة");
      router.refresh();
      showFeedback(
        "success",
        nextActive ? `تم تفعيل الخدمة «${srv.name}»` : `تم إيقاف الخدمة «${srv.name}»`
      );
    } catch (err: any) {
      setServicesList((prev) =>
        prev.map((item) => (item.id === srv.id ? { ...item, isActive: !nextActive } : item))
      );
      showFeedback("error", err?.message || "تعذر تحديث الحالة");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteService = async (srv: ServiceItem) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/services?id=${encodeURIComponent(srv.id)}`, {
        method: "DELETE",
        headers: { ...authHeaders },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حذف الخدمة");

      setConfirmDeleteId(null);
      setServicesList((prev) => prev.filter((item) => item.id !== srv.id));
      await refreshData();
      router.refresh();
      showFeedback("success", `تم حذف الخدمة «${srv.name}» بنجاح`);
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر حذف الخدمة");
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
            <Tag className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">الخدمات الطبية والأسعار</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إضافة وإدارة الخدمات والكشوفات والإجراءات مع ربط كل خدمة بتخصصها الطبي المعتمد
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة خدمة جديدة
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

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الخدمة أو الكود أو التخصص..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          <select
            value={selectedSpecialtyFilter}
            onChange={(e) => setSelectedSpecialtyFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="ALL">جميع التخصصات ({specialtiesList.length})</option>
            {specialtiesList.map((spec) => (
              <option key={spec.id} value={spec.id}>
                {spec.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          {[
            { id: "ALL", label: "الكل" },
            { id: "ACTIVE", label: "النشطة" },
            { id: "INACTIVE", label: "المعطلة" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as "ALL" | "ACTIVE" | "INACTIVE")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Services Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="p-4">اسم الخدمة</th>
                <th className="p-4">التخصص الطبي</th>
                <th className="p-4">التصنيف</th>
                <th className="p-4">السعر الرسمي</th>
                <th className="p-4">الحالة</th>
                <th className="p-4">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredServices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-600">
                      {servicesList.length === 0
                        ? "لا توجد خدمات طبية مسجلة بعد"
                        : "لا توجد خدمات تطابق الفلتر الحالي"}
                    </p>
                    <button
                      type="button"
                      onClick={openCreateModal}
                      className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة خدمة جديدة
                    </button>
                  </td>
                </tr>
              ) : (
                filteredServices.map((srv) => (
                  <tr key={srv.id} className="hover:bg-slate-50/70">
                    <td className="p-4">
                      <div className="font-bold text-slate-900 text-sm">{srv.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                        {srv.code && <span className="font-mono">{srv.code}</span>}
                        {srv.isPackage && (
                          <span>
                            {srv.code ? "· " : ""}باقة ({srv.sessionsCount} جلسات)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                        <Stethoscope className="w-3.5 h-3.5 text-[#0284c7]" />
                        {srv.specialty || "غير محدد"}
                      </span>
                    </td>
                    <td className="p-4 text-slate-600 font-semibold">
                      {getServiceTypeLabel(srv.type)}
                    </td>
                    <td
                      className="p-4 font-mono font-black text-slate-900 tabular-nums text-right"
                      dir="ltr"
                    >
                      {formatEGP(srv.price)}
                    </td>
                    <td className="p-4">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <button
                          type="button"
                          dir="ltr"
                          role="switch"
                          aria-checked={srv.isActive}
                          disabled={togglingId === srv.id}
                          onClick={() => handleToggleActive(srv)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                            srv.isActive ? "bg-[#0284c7]" : "bg-slate-200"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              srv.isActive ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </button>
                        <span className="font-semibold text-slate-600">
                          {srv.isActive ? "نشطة" : "معطلة"}
                        </span>
                      </label>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(srv)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0284c7] hover:bg-slate-100 cursor-pointer"
                          title="تعديل الخدمة"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        {confirmDeleteId === srv.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleDeleteService(srv)}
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
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(srv.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="حذف الخدمة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Service Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {modalMode === "EDIT" ? "تعديل الخدمة الطبية" : "إضافة خدمة طبية جديدة"}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveService} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {specialtiesList.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  لا توجد تخصصات طبية مضافة بعد. يرجى إضافة تخصص أولاً من شاشة «التخصصات» ثم ربط الخدمة به.
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    التخصص الطبي المرتبط *
                  </label>
                  <select
                    required
                    value={formSpecialtyId}
                    onChange={(e) => setFormSpecialtyId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white text-slate-900 focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- اختر التخصص الطبي --</option>
                    {specialtiesList.map((spec) => (
                      <option key={spec.id} value={spec.id}>
                        {spec.name} {!spec.isActive ? "(غير نشط)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    اسم الخدمة *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="مثال: كشف استشاري / حشو عصب / سونار"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    كود الخدمة
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="مثال: DEN-01"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    السعر الرسمي (EGP) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="0.00"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تصنيف الخدمة
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsPackage}
                    onChange={(e) => setFormIsPackage(e.target.checked)}
                    className="rounded"
                  />
                  <span className="text-xs font-bold text-slate-700">باقة متعددة الجلسات</span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="rounded"
                  />
                  <span className="text-xs font-bold text-slate-700">خدمة نشطة</span>
                </label>
              </div>

              {formIsPackage && (
                <div className="w-40">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    عدد الجلسات *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formSessionsCount}
                    onChange={(e) => setFormSessionsCount(e.target.value)}
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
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
                  disabled={submitting || specialtiesList.length === 0}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting
                    ? "جاري الحفظ..."
                    : modalMode === "EDIT"
                      ? "حفظ التعديلات"
                      : "حفظ الخدمة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
