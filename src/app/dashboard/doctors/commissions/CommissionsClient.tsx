'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { filterAndRankByName } from "@/lib/name-search";
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Pencil,
  Percent,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import { formatEGP } from "@/lib/safes";

interface DoctorOption {
  id: string;
  fullName: string;
  specialtyId: string;
  specialtyName: string;
  isActive: boolean;
}

interface ServiceOption {
  id: string;
  name: string;
  specialtyId: string;
  specialtyName: string;
  price: number;
  isActive: boolean;
}

interface CommissionRow {
  id: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  serviceId: string;
  serviceName: string;
  servicePrice: number;
  commissionType: "PERCENTAGE" | "FIXED";
  commissionValue: number;
}

function calcDoctorShare(
  price: number,
  type: "PERCENTAGE" | "FIXED",
  value: number
): number {
  const safePrice = Math.max(0, Number(price || 0));
  const safeVal = Math.max(0, Number(value || 0));
  if (type === "PERCENTAGE") {
    return Math.round(((safePrice * safeVal) / 100) * 100) / 100;
  }
  return Math.round(Math.min(safeVal, safePrice > 0 ? safeVal : safeVal) * 100) / 100;
}

export default function CommissionsClient({
  initialRates = [],
  doctorsList = [],
  servicesList = [],
}: {
  initialRates: CommissionRow[];
  doctorsList: DoctorOption[];
  servicesList: ServiceOption[];
}) {
  const router = useRouter();
  const [rates, setRates] = useState<CommissionRow[]>(initialRates);
  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalMode, setModalMode] = useState<null | "CREATE" | "EDIT" | "BULK">(null);
  const [editingRow, setEditingRow] = useState<CommissionRow | null>(null);

  const [formDoctorId, setFormDoctorId] = useState("");
  const [formServiceId, setFormServiceId] = useState("");
  const [formType, setFormType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [formValue, setFormValue] = useState("50");
  const [formOverwrite, setFormOverwrite] = useState(true);

  // Multi-select bulk state
  const [bulkDoctorIds, setBulkDoctorIds] = useState<string[]>([]);
  const [bulkServiceIds, setBulkServiceIds] = useState<string[]>([]);
  const [bulkDoctorSearch, setBulkDoctorSearch] = useState("");
  const [bulkDoctorSpecialty, setBulkDoctorSpecialty] = useState("ALL");
  const [bulkServiceSearch, setBulkServiceSearch] = useState("");
  const [bulkServiceSpecialty, setBulkServiceSpecialty] = useState("ALL");

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setRates(initialRates);
  }, [initialRates]);

  const showFeedback = (type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const refreshRates = useCallback(async () => {
    try {
      const authHeaders = await getAuthHeaders();
      if (!authHeaders.Authorization) return;
      const res = await fetch("/api/doctors/commissions", {
        headers: { ...authHeaders },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (Array.isArray(data)) setRates(data);
      }
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    refreshRates();
  }, [refreshRates]);

  const specialtyOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctorsList) {
      if (d.specialtyId) map.set(d.specialtyId, d.specialtyName);
    }
    for (const s of servicesList) {
      if (s.specialtyId && !map.has(s.specialtyId)) {
        map.set(s.specialtyId, s.specialtyName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [doctorsList, servicesList]);

  const filteredBulkDoctors = useMemo(() => {
    const base = doctorsList.filter(
      (doc) =>
        bulkDoctorSpecialty === "ALL" || doc.specialtyId === bulkDoctorSpecialty
    );
    return filterAndRankByName(
      base,
      bulkDoctorSearch,
      (doc) => [doc.fullName],
      (doc) => [doc.specialtyName]
    );
  }, [doctorsList, bulkDoctorSearch, bulkDoctorSpecialty]);

  const filteredBulkServices = useMemo(() => {
    const q = bulkServiceSearch.trim().toLowerCase();
    return servicesList.filter((srv) => {
      if (bulkServiceSpecialty !== "ALL" && srv.specialtyId !== bulkServiceSpecialty) {
        return false;
      }
      if (!q) return true;
      return (
        (srv.name || "").toLowerCase().includes(q) ||
        (srv.specialtyName || "").toLowerCase().includes(q)
      );
    });
  }, [servicesList, bulkServiceSearch, bulkServiceSpecialty]);

  const existingRateKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const r of rates) {
      set.add(`${r.doctorId}::${r.serviceId}`);
    }
    return set;
  }, [rates]);

  const bulkSummary = useMemo(() => {
    const totalPairs = bulkDoctorIds.length * bulkServiceIds.length;
    let existingCount = 0;
    for (const dId of bulkDoctorIds) {
      for (const sId of bulkServiceIds) {
        if (existingRateKeySet.has(`${dId}::${sId}`)) {
          existingCount++;
        }
      }
    }
    const newCount = totalPairs - existingCount;
    const willUpdate = formOverwrite ? existingCount : 0;
    const willSkip = formOverwrite ? 0 : existingCount;
    return { totalPairs, newCount, willUpdate, willSkip };
  }, [bulkDoctorIds, bulkServiceIds, existingRateKeySet, formOverwrite]);

  const toggleBulkDoctor = (id: string) => {
    setBulkDoctorIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleBulkService = (id: string) => {
    setBulkServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllVisibleBulkDoctors = () => {
    const visibleIds = filteredBulkDoctors.map((d) => d.id);
    setBulkDoctorIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const selectAllVisibleBulkServices = () => {
    const visibleIds = filteredBulkServices.map((s) => s.id);
    setBulkServiceIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const selectServicesMatchingSelectedDoctors = () => {
    if (bulkDoctorIds.length === 0) return;
    const specSet = new Set(
      doctorsList
        .filter((d) => bulkDoctorIds.includes(d.id) && d.specialtyId)
        .map((d) => d.specialtyId)
    );
    const matchingServiceIds = servicesList
      .filter((s) => s.isActive && specSet.has(s.specialtyId))
      .map((s) => s.id);
    setBulkServiceIds(matchingServiceIds);
  };

  const filteredRates = useMemo(() => {
    const base = rates.filter((row) => {
      if (doctorFilter !== "ALL" && row.doctorId !== doctorFilter) return false;
      if (specialtyFilter !== "ALL" && row.specialtyId !== specialtyFilter) return false;
      return true;
    });
    return filterAndRankByName(
      base,
      searchQuery,
      (row) => [row.doctorName],
      (row) => [row.serviceName, row.specialtyName]
    );
  }, [rates, doctorFilter, specialtyFilter, searchQuery]);

  const selectedDoctorObj = useMemo(
    () => doctorsList.find((d) => d.id === formDoctorId) || null,
    [doctorsList, formDoctorId]
  );

  const modalServicesOptions = useMemo(() => {
    if (!selectedDoctorObj) return servicesList;
    const sameSpec = servicesList.filter(
      (s) => s.specialtyId === selectedDoctorObj.specialtyId
    );
    const otherSpec = servicesList.filter(
      (s) => s.specialtyId !== selectedDoctorObj.specialtyId
    );
    return [...sameSpec, ...otherSpec];
  }, [servicesList, selectedDoctorObj]);

  const selectedServiceObj = useMemo(
    () => servicesList.find((s) => s.id === formServiceId) || null,
    [servicesList, formServiceId]
  );

  const liveSharePreview = useMemo(() => {
    if (!selectedServiceObj) return null;
    const price = Number(selectedServiceObj.price || 0);
    const val = Number(formValue || 0);
    const doctorShare = calcDoctorShare(price, formType, val);
    const centerShare = Math.max(0, Math.round((price - doctorShare) * 100) / 100);
    return { price, doctorShare, centerShare };
  }, [selectedServiceObj, formType, formValue]);

  const openCreateModal = () => {
    const defaultDoc =
      doctorFilter !== "ALL"
        ? doctorFilter
        : doctorsList[0]?.id || "";
    const docObj = doctorsList.find((d) => d.id === defaultDoc);
    const firstSrv =
      servicesList.find((s) => docObj && s.specialtyId === docObj.specialtyId)?.id ||
      servicesList[0]?.id ||
      "";
    setEditingRow(null);
    setFormDoctorId(defaultDoc);
    setFormServiceId(firstSrv);
    setFormType("PERCENTAGE");
    setFormValue("50");
    setModalError("");
    setModalMode("CREATE");
  };

  const openBulkModal = () => {
    setEditingRow(null);
    setBulkDoctorIds(doctorFilter !== "ALL" ? [doctorFilter] : []);
    setBulkServiceIds([]);
    setBulkDoctorSearch("");
    setBulkDoctorSpecialty(specialtyFilter !== "ALL" ? specialtyFilter : "ALL");
    setBulkServiceSearch("");
    setBulkServiceSpecialty(specialtyFilter !== "ALL" ? specialtyFilter : "ALL");
    setFormType("PERCENTAGE");
    setFormValue("50");
    setFormOverwrite(true);
    setModalError("");
    setModalMode("BULK");
  };

  const openEditModal = (row: CommissionRow) => {
    setEditingRow(row);
    setFormDoctorId(row.doctorId);
    setFormServiceId(row.serviceId);
    setFormType(row.commissionType);
    setFormValue(String(row.commissionValue));
    setModalError("");
    setModalMode("EDIT");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalMode === "BULK") {
      if (bulkDoctorIds.length === 0) {
        setModalError("يرجى اختيار طبيب واحد على الأقل");
        return;
      }
      if (bulkServiceIds.length === 0) {
        setModalError("يرجى اختيار خدمة طبية واحدة على الأقل");
        return;
      }
    } else {
      if (!formDoctorId) {
        setModalError("يرجى اختيار الطبيب");
        return;
      }
      if (modalMode === "CREATE" && !formServiceId) {
        setModalError("يرجى اختيار الخدمة الطبية");
        return;
      }
    }

    const numVal = Number(formValue);
    if (!Number.isFinite(numVal) || numVal < 0) {
      setModalError("يرجى إدخال قيمة صحيحة");
      return;
    }
    if (formType === "PERCENTAGE" && numVal > 100) {
      setModalError("النسبة المئوية لا يمكن أن تتجاوز 100%");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      let res: Response;

      if (modalMode === "EDIT" && editingRow) {
        res = await fetch("/api/doctors/commissions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            id: editingRow.id,
            commissionType: formType,
            commissionValue: numVal,
          }),
        });
      } else if (modalMode === "BULK") {
        res = await fetch("/api/doctors/commissions", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            mode: "BULK_MULTI",
            doctorIds: bulkDoctorIds,
            serviceIds: bulkServiceIds,
            commissionType: formType,
            commissionValue: numVal,
            overwriteExisting: formOverwrite,
          }),
        });
      } else {
        res = await fetch("/api/doctors/commissions", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            mode: "SINGLE",
            doctorId: formDoctorId,
            serviceId: formServiceId,
            commissionType: formType,
            commissionValue: numVal,
          }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ نسبة الطبيب");

      setModalMode(null);
      await refreshRates();
      router.refresh();

      if (modalMode === "BULK") {
        const skippedPart =
          Number(data.skippedCount || 0) > 0
            ? ` وتخطي ${data.skippedCount}`
            : "";
        showFeedback(
          "success",
          `تم تطبيق النسبة على ${data.doctorsCount || bulkDoctorIds.length} طبيب و ${data.servicesCount || bulkServiceIds.length} خدمة (إضافة ${data.createdCount || 0} وتحديث ${data.updatedCount || 0}${skippedPart})`
        );
      } else if (modalMode === "EDIT") {
        showFeedback("success", "تم تحديث نسبة الطبيب بنجاح");
      } else {
        showFeedback("success", "تم حفظ نسبة الطبيب على الخدمة بنجاح");
      }
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (row: CommissionRow) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `/api/doctors/commissions?id=${encodeURIComponent(row.id)}`,
        {
          method: "DELETE",
          headers: { ...authHeaders },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حذف النسبة");

      setConfirmDeleteId(null);
      setRates((prev) => prev.filter((item) => item.id !== row.id));
      await refreshRates();
      router.refresh();
      showFeedback("success", `تم حذف نسبة د. ${row.doctorName} لخدمة «${row.serviceName}»`);
    } catch (err: any) {
      showFeedback("error", err?.message || "تعذر الحذف");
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
            <Percent className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">نسب وعمولات الأطباء</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تحديد نسبة أو مبلغ حصة كل طبيب على الكشوفات والخدمات والإجراءات الطبية بدقة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openBulkModal}
            className="bg-slate-900 hover:bg-black text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-4 h-4" />
            تطبيق نسبة جماعي (أطباء / خدمات)
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            إضافة نسبة خدمة
          </button>
        </div>
      </div>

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

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative w-64">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث باسم الطبيب أو الخدمة أو التخصص..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
          />
        </div>

        <select
          value={doctorFilter}
          onChange={(e) => setDoctorFilter(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الأطباء ({doctorsList.length})</option>
          {doctorsList.map((doc) => (
            <option key={doc.id} value={doc.id}>
              د. {doc.fullName} ({doc.specialtyName})
            </option>
          ))}
        </select>

        <select
          value={specialtyFilter}
          onChange={(e) => setSpecialtyFilter(e.target.value)}
          className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع التخصصات ({specialtyOptions.length})</option>
          {specialtyOptions.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="p-4">الطبيب</th>
                <th className="p-4">الخدمة الطبية</th>
                <th className="p-4">السعر الرسمي</th>
                <th className="p-4">نوع العمولة</th>
                <th className="p-4">القيمة</th>
                <th className="p-4">حصة الطبيب</th>
                <th className="p-4">حصة المركز</th>
                <th className="p-4">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRates.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-600">
                      {rates.length === 0
                        ? "لم يتم تسجيل نسب خدمات للأطباء بعد"
                        : "لا توجد نسب مطابقة للفلتر الحالي"}
                    </p>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        إضافة نسبة خدمة
                      </button>
                      <button
                        type="button"
                        onClick={openBulkModal}
                        className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-black text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        تطبيق نسبة جماعي (أطباء / خدمات)
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRates.map((row) => {
                  const docShare = calcDoctorShare(
                    row.servicePrice,
                    row.commissionType,
                    row.commissionValue
                  );
                  const centerShare = Math.max(
                    0,
                    Math.round((row.servicePrice - docShare) * 100) / 100
                  );

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="p-4">
                        <div className="font-bold text-slate-900 text-sm">
                          د. {row.doctorName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 inline-flex items-center gap-1">
                          <Stethoscope className="w-3 h-3 text-[#0284c7]" />
                          {row.specialtyName}
                        </div>
                      </td>
                      <td className="p-4 font-bold text-slate-800">{row.serviceName}</td>
                      <td
                        className="p-4 font-mono font-bold text-slate-700 tabular-nums text-right"
                        dir="ltr"
                      >
                        {formatEGP(row.servicePrice)}
                      </td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                            row.commissionType === "PERCENTAGE"
                              ? "bg-sky-50 text-[#0284c7]"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {row.commissionType === "PERCENTAGE" ? "نسبة مئوية" : "مبلغ ثابت"}
                        </span>
                      </td>
                      <td className="p-4 font-mono font-black text-slate-900 tabular-nums">
                        {row.commissionType === "PERCENTAGE"
                          ? `${row.commissionValue}%`
                          : formatEGP(row.commissionValue)}
                      </td>
                      <td
                        className="p-4 font-mono font-black text-emerald-700 tabular-nums text-right"
                        dir="ltr"
                      >
                        {formatEGP(docShare)}
                      </td>
                      <td
                        className="p-4 font-mono font-bold text-slate-600 tabular-nums text-right"
                        dir="ltr"
                      >
                        {formatEGP(centerShare)}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0284c7] hover:bg-slate-100 cursor-pointer"
                            title="تعديل النسبة"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          {confirmDeleteId === row.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleDelete(row)}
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
                              onClick={() => setConfirmDeleteId(row.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="حذف النسبة"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div
            className={`bg-white rounded-2xl border border-slate-200 shadow-xl w-full overflow-hidden flex flex-col max-h-[92vh] ${
              modalMode === "BULK" ? "max-w-4xl" : "max-w-lg"
            }`}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {modalMode === "BULK"
                    ? "تطبيق نسبة جماعي على أطباء وخدمات متعددة"
                    : modalMode === "EDIT"
                      ? "تعديل نسبة الطبيب"
                      : "إضافة نسبة طبيب على خدمة"}
                </h2>
                {modalMode === "BULK" && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    حدد طبيباً واحداً أو أكثر، وخدمة واحدة أو أكثر لتطبيق النسبة عليها جميعاً في خطوة واحدة
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="p-6 space-y-4 overflow-y-auto flex-1"
            >
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {doctorsList.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  لا يوجد أطباء مسجلون حالياً. يرجى إضافة طبيب من شاشة «قائمة الأطباء» أولاً.
                </div>
              ) : modalMode === "BULK" ? (
                <>
                  {/* Multi-select Doctors & Services side by side */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Doctors Multi-Select Panel */}
                    <div className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/60 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-800">
                          1. اختيار الأطباء *
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-[#0284c7]">
                          محدد: {bulkDoctorIds.length} / {doctorsList.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={bulkDoctorSearch}
                            onChange={(e) => setBulkDoctorSearch(e.target.value)}
                            placeholder="بحث عن طبيب..."
                            className="w-full bg-white border border-slate-200 rounded-xl pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0284c7]"
                          />
                        </div>
                        <select
                          value={bulkDoctorSpecialty}
                          onChange={(e) => setBulkDoctorSpecialty(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
                        >
                          <option value="ALL">كل التخصصات</option>
                          {specialtyOptions.map((spec) => (
                            <option key={spec.id} value={spec.id}>
                              {spec.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={selectAllVisibleBulkDoctors}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] text-[11px] font-bold text-slate-700 cursor-pointer transition"
                        >
                          تحديد الظاهر ({filteredBulkDoctors.length})
                        </button>
                        {bulkDoctorIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setBulkDoctorIds([])}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-[11px] font-bold text-slate-500 cursor-pointer transition"
                          >
                            إلغاء التحديد
                          </button>
                        )}
                      </div>

                      <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl bg-white divide-y divide-slate-100">
                        {filteredBulkDoctors.length === 0 ? (
                          <div className="p-4 text-center text-xs text-slate-400">
                            لا يوجد أطباء مطابقون للبحث
                          </div>
                        ) : (
                          filteredBulkDoctors.map((doc) => {
                            const checked = bulkDoctorIds.includes(doc.id);
                            return (
                              <label
                                key={doc.id}
                                className={`flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition ${
                                  checked ? "bg-sky-50/80" : "hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleBulkDoctor(doc.id)}
                                    className="rounded border-slate-300 text-[#0284c7] focus:ring-[#0284c7] shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-800 truncate">
                                      د. {doc.fullName}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {doc.specialtyName}
                                    </div>
                                  </div>
                                </div>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Services Multi-Select Panel */}
                    <div className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/60 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-800">
                          2. اختيار الخدمات الطبية *
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">
                          محدد: {bulkServiceIds.length} / {servicesList.length}
                        </span>
                      </div>

                      {servicesList.length === 0 ? (
                        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                          لا توجد خدمات طبية مسجلة بعد. أضف الخدمات من شاشة «الخدمات» أولاً.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={bulkServiceSearch}
                                onChange={(e) => setBulkServiceSearch(e.target.value)}
                                placeholder="بحث عن خدمة..."
                                className="w-full bg-white border border-slate-200 rounded-xl pr-8 pl-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0284c7]"
                              />
                            </div>
                            <select
                              value={bulkServiceSpecialty}
                              onChange={(e) => setBulkServiceSpecialty(e.target.value)}
                              className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
                            >
                              <option value="ALL">كل التخصصات</option>
                              {specialtyOptions.map((spec) => (
                                <option key={spec.id} value={spec.id}>
                                  {spec.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={selectAllVisibleBulkServices}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0284c7] hover:text-[#0284c7] text-[11px] font-bold text-slate-700 cursor-pointer transition"
                            >
                              تحديد الظاهر ({filteredBulkServices.length})
                            </button>
                            <button
                              type="button"
                              disabled={bulkDoctorIds.length === 0}
                              onClick={selectServicesMatchingSelectedDoctors}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-45 text-[11px] font-bold text-[#0284c7] cursor-pointer transition"
                            >
                              خدمات تخصص الأطباء المحددين
                            </button>
                            {bulkServiceIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setBulkServiceIds([])}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-[11px] font-bold text-slate-500 cursor-pointer transition"
                              >
                                إلغاء التحديد
                              </button>
                            )}
                          </div>

                          <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl bg-white divide-y divide-slate-100">
                            {filteredBulkServices.length === 0 ? (
                              <div className="p-4 text-center text-xs text-slate-400">
                                لا توجد خدمات مطابقة للبحث
                              </div>
                            ) : (
                              filteredBulkServices.map((srv) => {
                                const checked = bulkServiceIds.includes(srv.id);
                                return (
                                  <label
                                    key={srv.id}
                                    className={`flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition ${
                                      checked ? "bg-emerald-50/70" : "hover:bg-slate-50"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleBulkService(srv.id)}
                                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-xs font-bold text-slate-800 truncate">
                                          {srv.name}
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate">
                                          {srv.specialtyName}
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className="text-[11px] font-mono font-bold text-slate-600 shrink-0 tabular-nums"
                                      dir="ltr"
                                    >
                                      {formatEGP(srv.price)}
                                    </span>
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Commission Type & Value */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        نوع العمولة *
                      </label>
                      <select
                        value={formType}
                        onChange={(e) =>
                          setFormType(e.target.value as "PERCENTAGE" | "FIXED")
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="PERCENTAGE">نسبة مئوية (%)</option>
                        <option value="FIXED">مبلغ ثابت (EGP)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {formType === "PERCENTAGE"
                          ? "النسبة المئوية (%) *"
                          : "المبلغ الثابت (EGP) *"}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={formType === "PERCENTAGE" ? 100 : undefined}
                        required
                        value={formValue}
                        onChange={(e) => setFormValue(e.target.value)}
                        dir="ltr"
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formOverwrite}
                      onChange={(e) => setFormOverwrite(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-xs font-bold text-slate-700">
                      تحديث النسب المضبوطة مسبقاً لنفس الطبيب والخدمة
                    </span>
                  </label>

                  {/* Live Bulk Impact Preview */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="font-bold text-slate-700">
                      ملخص التطبيق:{" "}
                      <span className="text-[#0284c7] font-black">
                        {bulkDoctorIds.length} طبيب
                      </span>{" "}
                      ×{" "}
                      <span className="text-emerald-700 font-black">
                        {bulkServiceIds.length} خدمة
                      </span>{" "}
                      ={" "}
                      <span className="text-slate-900 font-black">
                        {bulkSummary.totalPairs} قاعدة نسبة
                      </span>
                    </div>
                    {bulkSummary.totalPairs > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                          إضافة جديدة: {bulkSummary.newCount}
                        </span>
                        {bulkSummary.willUpdate > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">
                            تحديث قائم: {bulkSummary.willUpdate}
                          </span>
                        )}
                        {bulkSummary.willSkip > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700">
                            تخطي قائم: {bulkSummary.willSkip}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </>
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
                      onChange={(e) => {
                        const nextDocId = e.target.value;
                        setFormDoctorId(nextDocId);
                        if (modalMode === "CREATE") {
                          const docObj = doctorsList.find((d) => d.id === nextDocId);
                          const matchedSrv = servicesList.find(
                            (s) => docObj && s.specialtyId === docObj.specialtyId
                          );
                          if (matchedSrv) setFormServiceId(matchedSrv.id);
                        }
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الطبيب --</option>
                      {doctorsList.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          د. {doc.fullName} — {doc.specialtyName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الخدمة الطبية *
                    </label>
                    {servicesList.length === 0 ? (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                        لا توجد خدمات طبية مسجلة بعد. أضف الخدمات من شاشة «الخدمات» أولاً.
                      </div>
                    ) : (
                      <select
                        required
                        disabled={modalMode === "EDIT"}
                        value={formServiceId}
                        onChange={(e) => setFormServiceId(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">-- اختر الخدمة --</option>
                        {modalServicesOptions.map((srv) => (
                          <option key={srv.id} value={srv.id}>
                            {srv.name} — {srv.specialtyName} ({formatEGP(srv.price)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        نوع العمولة *
                      </label>
                      <select
                        value={formType}
                        onChange={(e) =>
                          setFormType(e.target.value as "PERCENTAGE" | "FIXED")
                        }
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="PERCENTAGE">نسبة مئوية (%)</option>
                        <option value="FIXED">مبلغ ثابت (EGP)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {formType === "PERCENTAGE"
                          ? "النسبة المئوية (%) *"
                          : "المبلغ الثابت (EGP) *"}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={formType === "PERCENTAGE" ? 100 : undefined}
                        required
                        value={formValue}
                        onChange={(e) => setFormValue(e.target.value)}
                        dir="ltr"
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                      />
                    </div>
                  </div>

                  {liveSharePreview && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-[11px] text-slate-500 font-semibold">سعر الخدمة</div>
                        <div className="text-xs font-mono font-black text-slate-800 mt-0.5" dir="ltr">
                          {formatEGP(liveSharePreview.price)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-emerald-700 font-semibold">حصة الطبيب</div>
                        <div className="text-xs font-mono font-black text-emerald-700 mt-0.5" dir="ltr">
                          {formatEGP(liveSharePreview.doctorShare)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 font-semibold">حصة المركز</div>
                        <div className="text-xs font-mono font-black text-slate-800 mt-0.5" dir="ltr">
                          {formatEGP(liveSharePreview.centerShare)}
                        </div>
                      </div>
                    </div>
                  )}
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
                  disabled={
                    submitting ||
                    doctorsList.length === 0 ||
                    (modalMode === "CREATE" && servicesList.length === 0) ||
                    (modalMode === "BULK" &&
                      (bulkDoctorIds.length === 0 || bulkServiceIds.length === 0))
                  }
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting
                    ? "جاري الحفظ..."
                    : modalMode === "BULK"
                      ? `تطبيق النسبة (${bulkSummary.totalPairs})`
                      : "حفظ النسبة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
