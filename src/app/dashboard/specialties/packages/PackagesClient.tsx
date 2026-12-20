'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Gift,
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

export interface PackageSpecialtyOption {
  id: string;
  name: string;
  isActive: boolean;
}

export interface PackageServiceOption {
  id: string;
  name: string;
  specialtyId: string;
  price: number;
  isPackage: boolean;
}

export interface IncludedServiceItem {
  serviceId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface PackageOfferItem {
  id: string;
  name: string;
  code: string;
  kind: "PACKAGE" | "OFFER";
  specialtyId: string;
  specialtyName: string;
  serviceId: string | null;
  originalPrice: number;
  finalPrice: number;
  discountPercent: number;
  sessionsCount: number;
  validityDays: number | null;
  startDate: string | null;
  endDate: string | null;
  includedServices: IncludedServiceItem[];
  description: string;
  isActive: boolean;
  createdAt: string | null;
}

function getOfferStatus(item: PackageOfferItem): {
  key: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "INACTIVE";
  label: string;
  badgeClass: string;
} {
  if (!item.isActive) {
    return {
      key: "INACTIVE",
      label: "موقوف",
      badgeClass: "bg-slate-100 text-slate-600",
    };
  }
  const now = Date.now();
  if (item.startDate && new Date(item.startDate).getTime() > now) {
    return {
      key: "SCHEDULED",
      label: "مجدول",
      badgeClass: "bg-amber-50 text-amber-700",
    };
  }
  if (item.endDate) {
    const end = new Date(item.endDate);
    end.setHours(23, 59, 59, 999);
    if (end.getTime() < now) {
      return {
        key: "EXPIRED",
        label: "منتهي الصلاحية",
        badgeClass: "bg-rose-50 text-rose-700",
      };
    }
  }
  return {
    key: "ACTIVE",
    label: "نشط وساري",
    badgeClass: "bg-emerald-50 text-emerald-700",
  };
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function formatArabicDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function PackagesClient({
  initialItems = [],
  initialSpecialties = [],
  initialServices = [],
  defaultKindFilter = "ALL",
  pageTitle = "الباقات والعروض الطبية",
  pageSubtitle = "تصميم وإدارة الباقات العلاجية متعددة الجلسات والعروض الترويجية وربطها بالتخصصات والخدمات",
}: {
  initialItems: PackageOfferItem[];
  initialSpecialties: PackageSpecialtyOption[];
  initialServices: PackageServiceOption[];
  defaultKindFilter?: "ALL" | "PACKAGE" | "OFFER";
  pageTitle?: string;
  pageSubtitle?: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<PackageOfferItem[]>(initialItems);
  const [specialtiesList, setSpecialtiesList] =
    useState<PackageSpecialtyOption[]>(initialSpecialties);
  const [servicesList, setServicesList] =
    useState<PackageServiceOption[]>(initialServices);

  const [kindFilter, setKindFilter] = useState<"ALL" | "PACKAGE" | "OFFER">(
    defaultKindFilter
  );
  const [specialtyFilter, setSpecialtyFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalMode, setModalMode] = useState<null | "CREATE" | "EDIT">(null);
  const [editingItem, setEditingItem] = useState<PackageOfferItem | null>(null);

  const [formKind, setFormKind] = useState<"PACKAGE" | "OFFER">("PACKAGE");
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formSpecialtyId, setFormSpecialtyId] = useState("");
  const [formOriginalPrice, setFormOriginalPrice] = useState("");
  const [formFinalPrice, setFormFinalPrice] = useState("");
  const [formSessionsCount, setFormSessionsCount] = useState("4");
  const [formValidityDays, setFormValidityDays] = useState("60");
  const [formStartDate, setFormStartDate] = useState("");
  const [formEndDate, setFormEndDate] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  const [formLinkBillable, setFormLinkBillable] = useState(true);
  const [formIncluded, setFormIncluded] = useState<IncludedServiceItem[]>([]);
  const [pickServiceId, setPickServiceId] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    setSpecialtiesList(initialSpecialties);
  }, [initialSpecialties]);

  useEffect(() => {
    setServicesList(initialServices);
  }, [initialServices]);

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

      const [pkgRes, specRes, srvRes] = await Promise.all([
        fetch("/api/specialties/packages", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
        fetch("/api/specialties", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
        fetch("/api/services?includeInactive=1", {
          headers: { ...authHeaders },
          cache: "no-store",
        }),
      ]);

      if (pkgRes.ok) {
        const data = await pkgRes.json().catch(() => null);
        if (Array.isArray(data)) setItems(data);
      }
      if (specRes.ok) {
        const specs = await specRes.json().catch(() => null);
        if (Array.isArray(specs)) setSpecialtiesList(specs);
      }
      if (srvRes.ok) {
        const srvs = await srvRes.json().catch(() => null);
        if (Array.isArray(srvs)) {
          setServicesList(
            srvs
              .filter((s: any) => !s.isPackage)
              .map((s: any) => ({
                id: s.id,
                name: s.name,
                specialtyId: s.specialtyId,
                price: Number(s.price || 0),
                isPackage: Boolean(s.isPackage),
              }))
          );
        }
      }
    } catch {
      // keep existing state
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const activeSpecialties = useMemo(
    () => specialtiesList.filter((s) => s.isActive),
    [specialtiesList]
  );

  const selectableServices = useMemo(() => {
    const nonPackages = servicesList.filter((s) => !s.isPackage);
    if (!formSpecialtyId) return nonPackages;
    const matched = nonPackages.filter((s) => s.specialtyId === formSpecialtyId);
    return matched.length > 0 ? matched : nonPackages;
  }, [servicesList, formSpecialtyId]);

  const computedPreview = useMemo(() => {
    const orig = Number(formOriginalPrice || 0);
    const fin = Number(formFinalPrice || 0);
    if (!Number.isFinite(orig) || !Number.isFinite(fin) || orig <= 0 || fin >= orig) {
      return { savings: 0, percent: 0 };
    }
    const savings = Math.round((orig - fin) * 100) / 100;
    const percent = Math.round(((orig - fin) / orig) * 1000) / 10;
    return { savings, percent };
  }, [formOriginalPrice, formFinalPrice]);

  const stats = useMemo(() => {
    const activeValid = items.filter((i) => getOfferStatus(i).key === "ACTIVE").length;
    const packagesCount = items.filter((i) => i.kind === "PACKAGE").length;
    const offersCount = items.filter((i) => i.kind === "OFFER").length;
    return { total: items.length, activeValid, packagesCount, offersCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== "ALL" && item.kind !== kindFilter) return false;
      if (specialtyFilter !== "ALL" && item.specialtyId !== specialtyFilter) return false;
      const st = getOfferStatus(item).key;
      if (statusFilter === "ACTIVE" && st !== "ACTIVE" && st !== "SCHEDULED") return false;
      if (statusFilter === "INACTIVE" && (st === "ACTIVE" || st === "SCHEDULED")) return false;
      if (!q) return true;
      return (
        (item.name || "").toLowerCase().includes(q) ||
        (item.code || "").toLowerCase().includes(q) ||
        (item.specialtyName || "").toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q)
      );
    });
  }, [items, kindFilter, specialtyFilter, statusFilter, searchQuery]);

  const openCreateModal = (initialKind?: "PACKAGE" | "OFFER") => {
    const defaultSpec =
      specialtyFilter !== "ALL"
        ? specialtyFilter
        : activeSpecialties[0]?.id || specialtiesList[0]?.id || "";
    const chosenKind = initialKind || (kindFilter === "OFFER" ? "OFFER" : "PACKAGE");
    setEditingItem(null);
    setFormKind(chosenKind);
    setFormName("");
    setFormCode("");
    setFormSpecialtyId(defaultSpec);
    setFormOriginalPrice("");
    setFormFinalPrice("");
    setFormSessionsCount(chosenKind === "PACKAGE" ? "4" : "1");
    setFormValidityDays(chosenKind === "PACKAGE" ? "60" : "");
    setFormStartDate("");
    setFormEndDate("");
    setFormDescription("");
    setFormIsActive(true);
    setFormLinkBillable(true);
    setFormIncluded([]);
    setPickServiceId("");
    setModalError("");
    setModalMode("CREATE");
  };

  const openEditModal = (item: PackageOfferItem) => {
    setEditingItem(item);
    setFormKind(item.kind);
    setFormName(item.name);
    setFormCode(item.code || "");
    setFormSpecialtyId(item.specialtyId);
    setFormOriginalPrice(String(item.originalPrice || 0));
    setFormFinalPrice(String(item.finalPrice || 0));
    setFormSessionsCount(String(item.sessionsCount || 1));
    setFormValidityDays(item.validityDays !== null ? String(item.validityDays) : "");
    setFormStartDate(toDateInputValue(item.startDate));
    setFormEndDate(toDateInputValue(item.endDate));
    setFormDescription(item.description || "");
    setFormIsActive(Boolean(item.isActive));
    setFormLinkBillable(Boolean(item.serviceId));
    setFormIncluded(Array.isArray(item.includedServices) ? item.includedServices : []);
    setPickServiceId("");
    setModalError("");
    setModalMode("EDIT");
  };

  const addIncludedService = () => {
    if (!pickServiceId) return;
    const srv = servicesList.find((s) => s.id === pickServiceId);
    if (!srv) return;

    setFormIncluded((prev) => {
      const exists = prev.find((i) => i.serviceId === srv.id);
      const next = exists
        ? prev.map((i) =>
            i.serviceId === srv.id ? { ...i, quantity: i.quantity + 1 } : i
          )
        : [
            ...prev,
            {
              serviceId: srv.id,
              name: srv.name,
              quantity: 1,
              unitPrice: Number(srv.price || 0),
            },
          ];

      const totalOriginal = next.reduce(
        (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 1),
        0
      );
      const totalSessions = next.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
      setFormOriginalPrice(String(Math.round(totalOriginal * 100) / 100));
      setFormSessionsCount(String(Math.max(1, totalSessions)));
      return next;
    });
    setPickServiceId("");
  };

  const updateIncludedQty = (serviceId: string, qty: number) => {
    const safeQty = Math.max(1, Math.floor(qty || 1));
    setFormIncluded((prev) => {
      const next = prev.map((item) =>
        item.serviceId === serviceId ? { ...item, quantity: safeQty } : item
      );
      const totalOriginal = next.reduce(
        (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 1),
        0
      );
      const totalSessions = next.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
      setFormOriginalPrice(String(Math.round(totalOriginal * 100) / 100));
      setFormSessionsCount(String(Math.max(1, totalSessions)));
      return next;
    });
  };

  const removeIncludedService = (serviceId: string) => {
    setFormIncluded((prev) => {
      const next = prev.filter((item) => item.serviceId !== serviceId);
      if (next.length > 0) {
        const totalOriginal = next.reduce(
          (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 1),
          0
        );
        const totalSessions = next.reduce((sum, item) => sum + Number(item.quantity || 1), 0);
        setFormOriginalPrice(String(Math.round(totalOriginal * 100) / 100));
        setFormSessionsCount(String(Math.max(1, totalSessions)));
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSpecialtyId) {
      setModalError("يجب اختيار التخصص الطبي المرتبط قبل الحفظ");
      return;
    }
    if (!formName.trim()) {
      setModalError("يرجى إدخال اسم الباقة أو العرض");
      return;
    }
    if (formStartDate && formEndDate && formEndDate < formStartDate) {
      setModalError("تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      const authHeaders = await getAuthHeaders();
      const isEdit = modalMode === "EDIT" && editingItem;
      const res = await fetch("/api/specialties/packages", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: isEdit ? editingItem.id : undefined,
          kind: formKind,
          name: formName.trim(),
          code: formCode.trim(),
          specialtyId: formSpecialtyId,
          originalPrice: Number(formOriginalPrice || formFinalPrice || 0),
          finalPrice: Number(formFinalPrice || 0),
          sessionsCount: Number(formSessionsCount || 1),
          validityDays: formValidityDays.trim() ? Number(formValidityDays) : null,
          startDate: formStartDate || null,
          endDate: formEndDate || null,
          includedServices: formIncluded,
          description: formDescription.trim(),
          isActive: formIsActive,
          linkAsBillableService: formLinkBillable,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الباقة أو العرض");

      setModalMode(null);
      await refreshData();
      router.refresh();
      showFeedback(
        "success",
        isEdit
          ? `تم تحديث «${formName.trim()}» بنجاح`
          : `تمت إضافة «${formName.trim()}» بنجاح`
      );
    } catch (err: any) {
      setModalError(err?.message || "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: PackageOfferItem) => {
    if (togglingId === item.id) return;
    const nextActive = !item.isActive;
    setTogglingId(item.id);
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, isActive: nextActive } : row))
    );

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/specialties/packages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: item.id, isActive: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر تحديث الحالة");
      router.refresh();
      showFeedback(
        "success",
        nextActive ? `تم تفعيل «${item.name}»` : `تم إيقاف «${item.name}»`
      );
    } catch (err: any) {
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, isActive: !nextActive } : row))
      );
      showFeedback("error", err?.message || "تعذر تحديث الحالة");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (item: PackageOfferItem) => {
    setSubmitting(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `/api/specialties/packages?id=${encodeURIComponent(item.id)}`,
        {
          method: "DELETE",
          headers: { ...authHeaders },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حذف الباقة أو العرض");

      setConfirmDeleteId(null);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      await refreshData();
      router.refresh();
      showFeedback("success", `تم حذف «${item.name}» بنجاح`);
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
            <Gift className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">{pageTitle}</h1>
            <p className="text-xs text-slate-500 mt-0.5">{pageSubtitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة باقة أو عرض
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
          <span className="text-xs font-semibold text-slate-500">إجمالي الباقات والعروض</span>
          <p className="text-2xl font-black text-slate-900 font-mono tabular-nums mt-1.5">
            {stats.total}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">النشطة والصالحة حالياً</span>
          <p className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1.5">
            {stats.activeValid}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">الباقات العلاجية</span>
          <p className="text-2xl font-black text-[#0284c7] font-mono tabular-nums mt-1.5">
            {stats.packagesCount}
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">العروض الترويجية</span>
          <p className="text-2xl font-black text-amber-600 font-mono tabular-nums mt-1.5">
            {stats.offersCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الباقة أو العرض أو الكود..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: "ALL", label: "الكل" },
              { id: "PACKAGE", label: "باقات علاجية" },
              { id: "OFFER", label: "عروض ترويجية" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id as "ALL" | "PACKAGE" | "OFFER")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  kindFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: "ALL", label: "كل الحالات" },
              { id: "ACTIVE", label: "نشطة" },
              { id: "INACTIVE", label: "موقوفة / منتهية" },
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
      </div>

      {/* Cards Grid */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Gift className="w-7 h-7" />
          </div>
          <p className="text-sm font-bold text-slate-700">
            {items.length === 0
              ? "لا توجد باقات علاجية أو عروض ترويجية مسجلة بعد"
              : "لا توجد نتائج تطابق الفلتر الحالي"}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            يمكنك إنشاء باقات متعددة الجلسات أو عروض بأسعار مخفضة وربطها مباشرة بالتخصص الطبي والفواتير.
          </p>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة أول باقة أو عرض
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const st = getOfferStatus(item);
            const savings =
              item.originalPrice > item.finalPrice
                ? Math.round((item.originalPrice - item.finalPrice) * 100) / 100
                : 0;

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Meta */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                          item.kind === "PACKAGE"
                            ? "bg-sky-50 text-[#0284c7]"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {item.kind === "PACKAGE" ? (
                          <Layers className="w-3 h-3" />
                        ) : (
                          <Percent className="w-3 h-3" />
                        )}
                        {item.kind === "PACKAGE" ? "باقة علاجية" : "عرض ترويجي"}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${st.badgeClass}`}>
                        {st.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#0284c7] hover:bg-slate-100 cursor-pointer"
                        title="تعديل"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleDelete(item)}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            تأكيد
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Title & Specialty */}
                  <div>
                    <h3 className="text-base font-black text-slate-900">{item.name}</h3>
                    <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <Stethoscope className="w-3.5 h-3.5 text-[#0284c7]" />
                        {item.specialtyName}
                      </span>
                      {item.code && (
                        <span className="font-mono text-[11px] text-slate-400">
                          #{item.code}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Pricing Box */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        السعر النهائي
                      </div>
                      <div
                        className="text-xl font-black text-slate-900 font-mono tabular-nums text-right"
                        dir="ltr"
                      >
                        {formatEGP(item.finalPrice)}
                      </div>
                    </div>

                    {savings > 0 && (
                      <div className="text-left">
                        <div
                          className="text-xs text-slate-400 line-through font-mono tabular-nums"
                          dir="ltr"
                        >
                          {formatEGP(item.originalPrice)}
                        </div>
                        <div className="text-[11px] font-black text-emerald-700 mt-0.5">
                          وفر {item.discountPercent}% ({formatEGP(savings)})
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sessions & Dates */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span className="font-bold text-slate-700">
                      عدد الجلسات:{" "}
                      <span className="font-mono tabular-nums text-slate-900">
                        {item.sessionsCount}
                      </span>
                    </span>
                    {item.validityDays && (
                      <span className="text-slate-500">
                        · صلاحية {item.validityDays} يوم
                      </span>
                    )}
                    {(item.startDate || item.endDate) && (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Calendar className="w-3.5 h-3.5" />
                        {item.startDate ? formatArabicDate(item.startDate) : "فوري"}
                        {" — "}
                        {item.endDate ? formatArabicDate(item.endDate) : "مفتوح"}
                      </span>
                    )}
                  </div>

                  {/* Included Services */}
                  {item.includedServices.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[11px] font-bold text-slate-500">
                        الخدمات المشمولة:
                      </div>
                      <div className="space-y-1">
                        {item.includedServices.slice(0, 4).map((inc, idx) => (
                          <div
                            key={`${inc.serviceId}-${idx}`}
                            className="flex items-center justify-between text-xs text-slate-700 bg-slate-50/70 px-2.5 py-1 rounded-lg"
                          >
                            <span className="truncate">{inc.name}</span>
                            <span className="font-mono font-bold text-slate-500 shrink-0 mr-2">
                              × {inc.quantity}
                            </span>
                          </div>
                        ))}
                        {item.includedServices.length > 4 && (
                          <div className="text-[11px] text-slate-400">
                            + {item.includedServices.length - 4} خدمات أخرى
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {item.description && (
                    <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>

                {/* Footer Toggle */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <button
                      type="button"
                      dir="ltr"
                      role="switch"
                      aria-checked={item.isActive}
                      disabled={togglingId === item.id}
                      onClick={() => handleToggleActive(item)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        item.isActive ? "bg-[#0284c7]" : "bg-slate-200"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          item.isActive ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                    <span className="font-bold text-slate-600">
                      {item.isActive ? "نشط" : "موقوف"}
                    </span>
                  </label>

                  {item.serviceId && (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      متاح في الفواتير
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {modalMode === "EDIT"
                  ? "تعديل الباقة أو العرض"
                  : "إضافة باقة علاجية أو عرض ترويجي جديد"}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Kind Selector */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    value: "PACKAGE" as const,
                    title: "باقة علاجية",
                    desc: "مجموعة جلسات أو خدمات بسعر مجمّع",
                  },
                  {
                    value: "OFFER" as const,
                    title: "عرض ترويجي",
                    desc: "تخفيض موسمي أو عرض لفترة محددة",
                  },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormKind(opt.value)}
                    className={`p-3 rounded-xl border text-right transition cursor-pointer ${
                      formKind === opt.value
                        ? "border-[#0284c7] bg-sky-50/70"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-black text-slate-900">{opt.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>

              {/* Specialty & Name */}
              {specialtiesList.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                  لا توجد تخصصات طبية مضافة بعد. يرجى إضافة تخصص من شاشة «التخصصات» أولاً.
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
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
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
                    اسم الباقة أو العرض *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="مثال: باقة 6 جلسات علاج طبيعي / عرض تبييض الأسنان"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    كود العرض
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="مثال: OFF-2026"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {/* Included Services Picker */}
              {selectableServices.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <label className="block text-xs font-bold text-slate-700">
                    الخدمات المشمولة في الباقة / العرض (اختياري)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={pickServiceId}
                      onChange={(e) => setPickServiceId(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر خدمة لإضافتها --</option>
                      {selectableServices.map((srv) => (
                        <option key={srv.id} value={srv.id}>
                          {srv.name} ({formatEGP(srv.price)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={addIncludedService}
                      disabled={!pickServiceId}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      إضافة
                    </button>
                  </div>

                  {formIncluded.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {formIncluded.map((inc) => (
                        <div
                          key={inc.serviceId}
                          className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-slate-800">{inc.name}</span>
                            <span className="text-slate-400 mr-2 font-mono">
                              ({formatEGP(inc.unitPrice)})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min={1}
                              value={inc.quantity}
                              onChange={(e) =>
                                updateIncludedQty(inc.serviceId, Number(e.target.value))
                              }
                              dir="ltr"
                              className="w-16 border border-slate-200 rounded-lg px-2 py-1 text-center font-mono font-bold text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => removeIncludedService(inc.serviceId)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pricing Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    السعر الأصلي قبل الخصم
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formOriginalPrice}
                    onChange={(e) => setFormOriginalPrice(e.target.value)}
                    placeholder="0.00"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    السعر النهائي للباقة (EGP) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formFinalPrice}
                    onChange={(e) => setFormFinalPrice(e.target.value)}
                    placeholder="0.00"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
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
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {computedPreview.savings > 0 && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between">
                  <span>قيمة التوفير للمريض</span>
                  <span className="font-mono tabular-nums" dir="ltr">
                    {formatEGP(computedPreview.savings)} ({computedPreview.percent}% OFF)
                  </span>
                </div>
              )}

              {/* Dates & Validity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ بداية العرض
                  </label>
                  <input
                    type="date"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ نهاية العرض
                  </label>
                  <input
                    type="date"
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    مدة الصلاحية (بالأيام)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formValidityDays}
                    onChange={(e) => setFormValidityDays(e.target.value)}
                    placeholder="مثال: 60"
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تفاصيل وشروط العرض
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="تفاصيل الجلسات أو شروط الاستفادة من الباقة..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              {/* Flags */}
              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="rounded"
                  />
                  <span className="text-xs font-bold text-slate-700">نشط ومتاح للاستخدام</span>
                </label>

                {modalMode === "CREATE" && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formLinkBillable}
                      onChange={(e) => setFormLinkBillable(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-xs font-bold text-slate-700">
                      إتاحة الباقة تلقائياً في شاشة الفواتير
                    </span>
                  </label>
                )}
              </div>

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
                      : "حفظ الباقة / العرض"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
