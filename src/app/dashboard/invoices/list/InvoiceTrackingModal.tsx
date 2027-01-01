'use client';

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  Printer,
  Plus,
  RotateCcw,
  Stethoscope,
  Wallet,
  X,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import type { UnifiedCenterSettings } from "@/lib/center-settings";
import PrescriptionPrintModal from "@/components/prescription/PrescriptionPrintModal";
import type { PrescriptionSheetData } from "@/components/prescription/PrescriptionA5Sheet";

export interface InvoiceTrackingItem {
  id: string;
  invoiceNumber?: string;
  subtotal?: number;
  discount?: number;
  tax?: number;
  totalAmount?: number;
  paidAmount?: number;
  status?: string;
  notes?: string | null;
  createdAt?: string | null;
  patient?: {
    id?: string;
    fullName?: string;
    name?: string;
    phone?: string;
    fileNumber?: string;
  } | null;
  doctor?: {
    id?: string;
    fullName?: string;
    name?: string;
  } | null;
  specialty?: {
    id?: string;
    name?: string;
  } | null;
  items?: Array<{
    id: string;
    quantity?: number;
    unitPrice?: number;
    totalPrice?: number;
    service?: { name?: string; price?: number } | null;
  }>;
  payments?: Array<{
    id: string;
    receiptNumber?: string;
    amount?: number;
    paidAt?: string | null;
    safe?: { id?: string; name?: string } | null;
    paymentMethod?: { id?: string; name?: string } | null;
  }>;
}

interface SafeOption {
  id: string;
  name: string;
  currentBalance?: number;
}

const STATUS_SELECT_OPTIONS = [
  { id: "PAID", label: "مدفوعة" },
  { id: "PARTIAL", label: "مدفوعة جزئياً" },
  { id: "NEW", label: "صادرة / معلقة" },
  { id: "DEFERRED", label: "مؤجلة / آجل" },
  { id: "REFUNDED", label: "إرجاع / مرتجع فاتورة" },
  { id: "CANCELLED", label: "ملغاة" },
];

function formatMoney(amount: number) {
  return Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateSlash(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

function formatDoctorName(raw?: string | null) {
  const clean = String(raw || "").trim();
  if (!clean) return "غير محدد";
  if (/^د\.?\s/.test(clean)) return clean;
  return `د. ${clean}`;
}

function getStatusPill(status: string) {
  switch (status) {
    case "PAID":
      return {
        label: "مدفوعة",
        pill: "bg-emerald-100/90 text-emerald-700",
      };
    case "PARTIAL":
      return {
        label: "مدفوعة جزئياً",
        pill: "bg-amber-100/90 text-amber-700",
      };
    case "DEFERRED":
      return {
        label: "مؤجلة / آجل",
        pill: "bg-indigo-100/90 text-indigo-700",
      };
    case "REFUNDED":
      return {
        label: "مرتجع",
        pill: "bg-rose-100/90 text-rose-700",
      };
    case "CANCELLED":
      return {
        label: "ملغاة",
        pill: "bg-slate-100 text-slate-500",
      };
    default:
      return {
        label: "صادرة",
        pill: "bg-sky-100/90 text-sky-700",
      };
  }
}

export default function InvoiceTrackingModal({
  invoice,
  safes = [],
  initialTab = "details",
  onClose,
  onInvoiceUpdated,
  onRequestRefund,
}: {
  invoice: InvoiceTrackingItem;
  safes?: SafeOption[];
  initialTab?: "details" | "payments";
  onClose: () => void;
  onInvoiceUpdated: (updated: InvoiceTrackingItem) => void;
  onRequestRefund: (invoice: InvoiceTrackingItem) => void;
}) {
  const [activeTab, setActiveTab] = useState<"details" | "payments">(initialTab);
  const [liveSafes, setLiveSafes] = useState<SafeOption[]>(safes);

  const subtotal = Number(invoice.subtotal ?? invoice.totalAmount ?? 0);
  const discount = Number(invoice.discount ?? 0);
  const tax = Number(invoice.tax ?? 0);
  const total = Number(invoice.totalAmount ?? Math.max(0, subtotal - discount + tax));
  const paid = Number(invoice.paidAmount ?? 0);
  const remaining = Math.max(0, Number((total - paid).toFixed(2)));
  const taxPct = subtotal > 0 ? Math.round((tax / subtotal) * 100) : 0;
  const status = invoice.status || "NEW";
  const statusMeta = getStatusPill(status);

  // Payment collection state
  const [collectAmount, setCollectAmount] = useState(
    remaining > 0 ? String(remaining) : ""
  );
  const [selectedSafeId, setSelectedSafeId] = useState(safes[0]?.id || "");
  const [collecting, setCollecting] = useState(false);

  // Status update state
  const [draftStatus, setDraftStatus] = useState(status);
  const [savingStatus, setSavingStatus] = useState(false);

  // Print portal state
  const [printMode, setPrintMode] = useState<"invoice" | null>(null);
  const [showRxModal, setShowRxModal] = useState(false);
  const [centerSettings, setCenterSettings] = useState<UnifiedCenterSettings | null>(null);

  // Add service to existing invoice state
  const [showAddService, setShowAddService] = useState(false);
  const [availableServices, setAvailableServices] = useState<
    Array<{ id: string; name: string; price: number; specialty?: string }>
  >([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [addServiceId, setAddServiceId] = useState("");
  const [addServiceQty, setAddServiceQty] = useState(1);
  const [addingService, setAddingService] = useState(false);

  // Inline feedback
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [invoice.id, initialTab]);

  useEffect(() => {
    if (safes.length > 0 && liveSafes.length === 0) {
      setLiveSafes(safes);
    }
  }, [safes, liveSafes.length]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const [centerRes, safesRes] = await Promise.all([
          fetch("/api/settings/center", { headers, cache: "no-store" }).catch(() => null),
          fetch("/api/finance/safes", { headers, cache: "no-store" }).catch(() => null),
        ]);
        if (centerRes && centerRes.ok) {
          const json = await centerRes.json();
          if (active && json?.settings) {
            setCenterSettings(json.settings as UnifiedCenterSettings);
          }
        }
        if (safesRes && safesRes.ok) {
          const json = await safesRes.json();
          const list: SafeOption[] = (Array.isArray(json?.safes) ? json.safes : []).filter(
            (s: any) => s && s.isActive !== false
          );
          if (active && list.length > 0) {
            setLiveSafes(list);
            setSelectedSafeId((prev) =>
              prev && list.some((s) => s.id === prev) ? prev : list[0].id
            );
          }
        }
      } catch {
        // fallback to defaults cleanly
      }
    })();
    return () => {
      active = false;
    };
  }, [invoice.id]);

  useEffect(() => {
    const invTotal = Number(invoice.totalAmount ?? invoice.subtotal ?? 0);
    const invPaid = Number(invoice.paidAmount ?? 0);
    const invRem = Math.max(0, Number((invTotal - invPaid).toFixed(2)));
    setCollectAmount(invRem > 0 ? String(invRem) : "");
    setSelectedSafeId((prev) => prev || liveSafes[0]?.id || safes[0]?.id || "");
    setDraftStatus(invoice.status || "NEW");
    setFeedback(null);
  }, [invoice.id, invoice.status, invoice.paidAmount, invoice.totalAmount, invoice.subtotal, safes, liveSafes]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showRxModal) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, showRxModal]);

  const triggerPrint = (mode: "invoice" | "prescription") => {
    if (mode === "prescription") {
      setShowRxModal(true);
      return;
    }
    setPrintMode("invoice");
    document.body.classList.add("printing-invoice-sheet");
    const cleanup = () => {
      document.body.classList.remove("printing-invoice-sheet");
      setPrintMode(null);
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 600);
    }, 90);
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (nextStatus === status || status === "REFUNDED") return;
    if (nextStatus === "REFUNDED") {
      onRequestRefund(invoice);
      return;
    }
    setDraftStatus(nextStatus);
    setSavingStatus(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "UPDATE_STATUS",
          invoiceId: invoice.id,
          status: nextStatus,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDraftStatus(status);
        throw new Error(json?.error || "تعذر تحديث حالة الفاتورة");
      }
      if (json.invoice) {
        onInvoiceUpdated(json.invoice);
      }
      setFeedback({ type: "success", text: "تم تحديث حالة الفاتورة بنجاح" });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "حدث خطأ أثناء تحديث الحالة",
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(collectAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFeedback({ type: "error", text: "يرجى إدخال مبلغ تحصيل صحيح أكبر من الصفر" });
      return;
    }
    const availableSafes = liveSafes.length > 0 ? liveSafes : safes;
    if (availableSafes.length > 0 && !selectedSafeId) {
      setFeedback({ type: "error", text: "يرجى اختيار الخزينة المستلمة للدفع" });
      return;
    }
    setCollecting(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "COLLECT",
          invoiceId: invoice.id,
          amount: numericAmount,
          safeId: selectedSafeId || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "تعذر تحصيل الدفعة");
      }
      if (json.invoice) {
        onInvoiceUpdated(json.invoice);
      }
      setFeedback({
        type: "success",
        text: `تم تسجيل دفعة بمبلغ ${formatMoney(Math.min(numericAmount, remaining))} EGP بنجاح`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "تعذر تسجيل الدفعة",
      });
    } finally {
      setCollecting(false);
    }
  };

  const openAddServicePanel = async () => {
    const nextOpen = !showAddService;
    setShowAddService(nextOpen);
    if (nextOpen && availableServices.length === 0) {
      setLoadingServices(true);
      try {
        const authHeaders = await getAuthHeaders();
        const res = await fetch("/api/services", { headers: authHeaders });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data?.services || [];
          setAvailableServices(list);
        }
      } catch {
        // ignore
      } finally {
        setLoadingServices(false);
      }
    }
  };

  const handleAddServiceToInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addServiceId) {
      setFeedback({ type: "error", text: "يرجى اختيار الخدمة أولاً" });
      return;
    }
    setAddingService(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "ADD_ITEM",
          invoiceId: invoice.id,
          serviceId: addServiceId,
          quantity: addServiceQty,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "تعذر إضافة الخدمة للفاتورة");
      }
      if (json.invoice) {
        onInvoiceUpdated(json.invoice);
      }
      setAddServiceId("");
      setAddServiceQty(1);
      setShowAddService(false);
      setFeedback({ type: "success", text: "تمت إضافة الخدمة للفاتورة وتحديث الإجمالي بنجاح" });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "تعذر إضافة الخدمة للفاتورة",
      });
    } finally {
      setAddingService(false);
    }
  };

  const patientName = invoice.patient?.fullName || invoice.patient?.name || "مريض";
  const doctorName = formatDoctorName(invoice.doctor?.fullName || invoice.doctor?.name);
  const specialtyName = invoice.specialty?.name || "";
  const issueDateStr = formatDateSlash(invoice.createdAt);
  const canRefund = status !== "REFUNDED" && status !== "CANCELLED";
  const canCollect = remaining > 0 && status !== "REFUNDED" && status !== "CANCELLED";

  const displayItems =
    Array.isArray(invoice.items) && invoice.items.length > 0
      ? invoice.items.map((item) => ({
          id: item.id,
          name: item.service?.name || "خدمة طبية",
          qty: Number(item.quantity ?? 1),
          unitPrice: Number(item.unitPrice ?? 0),
          totalPrice: Number(item.totalPrice ?? Number(item.quantity ?? 1) * Number(item.unitPrice ?? 0)),
        }))
      : [
          {
            id: "fallback-line",
            name:
              (invoice.notes && invoice.notes.split("—")[0]?.trim()) ||
              (specialtyName ? `كشف / خدمة ${specialtyName}` : "خدمات طبية"),
            qty: 1,
            unitPrice: total,
            totalPrice: total,
          },
        ];

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto print:hidden"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl shadow-2xl w-full max-w-[500px] max-h-[92vh] overflow-y-auto p-6 space-y-5 my-auto text-right"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Title & Bordered Close Button */}
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-black text-slate-900">تفاصيل الفاتورة</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-8 h-8 rounded-lg border border-[#6d5ce7]/45 text-slate-600 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 2-Tab Segmented Switch: التفاصيل | المدفوعات */}
          <div className="bg-slate-100/90 p-1 rounded-xl grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("details")}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "details"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              التفاصيل
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("payments")}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === "payments"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              المدفوعات
              {Array.isArray(invoice.payments) && invoice.payments.length > 0
                ? ` (${invoice.payments.length})`
                : ""}
            </button>
          </div>

          {/* Inline Feedback */}
          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                feedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {feedback.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                {feedback.text}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: DETAILS */}
          {activeTab === "details" && (
            <div className="space-y-4">
              {/* Invoice Number + Status Badge + Patient Name */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div
                    className="text-lg font-black text-slate-900 font-mono tracking-tight text-right"
                    dir="ltr"
                  >
                    {invoice.invoiceNumber || invoice.id}
                  </div>
                  <div className="text-xs font-medium text-slate-500 truncate">
                    {patientName}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${statusMeta.pill}`}
                >
                  {statusMeta.label}
                </span>
              </div>

              {/* Issue Date & Due Date */}
              <div className="grid grid-cols-2 gap-4 pt-1">
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-slate-400">
                    تاريخ الإصدار
                  </div>
                  <div className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 font-mono">
                    <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span dir="ltr">{issueDateStr}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-slate-400">
                    تاريخ الاستحقاق
                  </div>
                  <div className="text-xs font-bold text-slate-800 font-mono" dir="ltr">
                    {issueDateStr}
                  </div>
                </div>
              </div>

              {/* Doctor */}
              <div className="space-y-0.5">
                <div className="text-[11px] font-medium text-slate-400">الطبيب</div>
                <div className="text-sm font-bold text-slate-800">{doctorName}</div>
              </div>

              {/* Line Items Card */}
              <div className="border border-slate-200/80 rounded-xl p-4 space-y-3 bg-white">
                {displayItems.map((line) => (
                  <div
                    key={line.id}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">
                        {line.name}
                      </div>
                      <div
                        className="text-[11px] text-slate-400 font-mono text-right"
                        dir="ltr"
                      >
                        {line.qty} × {formatMoney(line.unitPrice)} EGP
                      </div>
                    </div>
                    <div
                      className="text-xs font-bold text-slate-800 font-mono shrink-0"
                      dir="ltr"
                    >
                      {formatMoney(line.totalPrice)} EGP
                    </div>
                  </div>
                ))}

                {status !== "REFUNDED" && status !== "CANCELLED" && (
                  <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                    <button
                      type="button"
                      onClick={openAddServicePanel}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#6d5ce7] hover:text-[#5b4ad6] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {showAddService ? "إلغاء إضافة خدمة" : "إضافة خدمة أخرى للفاتورة"}
                    </button>

                    {showAddService && (
                      <form
                        onSubmit={handleAddServiceToInvoice}
                        className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <select
                            required
                            value={addServiceId}
                            onChange={(e) => setAddServiceId(e.target.value)}
                            disabled={loadingServices}
                            className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#6d5ce7]"
                          >
                            <option value="">
                              {loadingServices ? "جاري تحميل الخدمات..." : "اختر الخدمة..."}
                            </option>
                            {availableServices.map((srv) => (
                              <option key={srv.id} value={srv.id}>
                                {srv.name}
                                {srv.specialty ? ` (${srv.specialty})` : ""} —{" "}
                                {formatMoney(Number(srv.price || 0))} EGP
                              </option>
                            ))}
                          </select>

                          <input
                            type="number"
                            min={1}
                            value={addServiceQty}
                            onChange={(e) =>
                              setAddServiceQty(Math.max(1, Number(e.target.value) || 1))
                            }
                            aria-label="الكمية"
                            className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-2 text-xs font-mono font-bold text-center outline-none focus:border-[#6d5ce7]"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={addingService || !addServiceId}
                          className="w-full py-2 rounded-lg bg-[#6d5ce7] hover:bg-[#5b4ad6] text-white text-xs font-bold disabled:opacity-50 transition cursor-pointer"
                        >
                          {addingService ? "جاري الإضافة..." : "حفظ وإضافة الخدمة للفاتورة"}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Totals Summary Box */}
              <div className="bg-slate-50/90 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3 text-slate-500">
                  <span>الإجمالي الفرعي</span>
                  <span className="font-mono font-semibold text-slate-700" dir="ltr">
                    {formatMoney(subtotal)} EGP
                  </span>
                </div>

                {discount > 0 && (
                  <div className="flex items-center justify-between gap-3 text-slate-500">
                    <span>الخصم</span>
                    <span className="font-mono font-semibold text-rose-600" dir="ltr">
                      -{formatMoney(discount)} EGP
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 text-slate-500">
                  <span>الضريبة ({taxPct}%)</span>
                  <span className="font-mono font-semibold text-slate-700" dir="ltr">
                    {formatMoney(tax)} EGP
                  </span>
                </div>

                <div className="border-t border-slate-200/80 pt-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-black text-slate-900">الإجمالي</span>
                  <span className="text-sm font-black text-slate-900 font-mono" dir="ltr">
                    {formatMoney(total)} EGP
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 text-slate-500">
                  <span>المدفوع</span>
                  <span className="font-mono font-semibold text-slate-700" dir="ltr">
                    {formatMoney(paid)} EGP
                  </span>
                </div>

                {remaining > 0 && (
                  <div className="flex items-center justify-between gap-3 text-amber-700 font-bold">
                    <span>المتبقي</span>
                    <span className="font-mono" dir="ltr">
                      {formatMoney(remaining)} EGP
                    </span>
                  </div>
                )}
              </div>

              {invoice.notes && (
                <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5 space-y-1 text-xs">
                  <div className="text-[11px] font-bold text-amber-900">
                    تفاصيل الاعتماد والملاحظات
                  </div>
                  <div className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {invoice.notes}
                  </div>
                </div>
              )}

              {/* Action Buttons Row */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {canCollect && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("payments")}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0" />
                    دفع / تحصيل
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => triggerPrint("invoice")}
                  className="bg-[#ede9fe] hover:bg-[#ddd6fe] text-[#5b4ad6] px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  طباعة / تنزيل PDF
                </button>

                <button
                  type="button"
                  onClick={() => triggerPrint("prescription")}
                  className="bg-[#ede9fe] hover:bg-[#ddd6fe] text-[#5b4ad6] px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                  طباعة روشتة A5 بالفاتورة
                </button>

                {canRefund && (
                  <button
                    type="button"
                    onClick={() => onRequestRefund(invoice)}
                    className="bg-[#ff4757] hover:bg-[#e83848] text-white px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    إرجاع فاتورة
                  </button>
                )}
              </div>

              {/* Change Status Dropdown */}
              <div className="pt-1 space-y-1.5">
                <label className="block text-xs font-medium text-slate-500">
                  تغيير الحالة
                </label>
                <div className="flex items-center gap-2.5">
                  <select
                    value={draftStatus}
                    disabled={savingStatus || status === "REFUNDED"}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="w-48 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 outline-none focus:border-[#6d5ce7] disabled:opacity-60 cursor-pointer"
                  >
                    {STATUS_SELECT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {savingStatus && (
                    <span className="text-[11px] font-semibold text-slate-400">
                      جاري الحفظ...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PAYMENTS */}
          {activeTab === "payments" && (
            <div className="space-y-4">
              {/* Mini Payment Summary */}
              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-[11px] text-slate-400">الإجمالي</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5 text-right" dir="ltr">
                    {formatMoney(total)} EGP
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                  <div className="text-[11px] text-emerald-700">المدفوع</div>
                  <div className="font-mono font-bold text-emerald-700 mt-0.5 text-right" dir="ltr">
                    {formatMoney(paid)} EGP
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
                  <div className="text-[11px] text-amber-700">المتبقي</div>
                  <div className="font-mono font-bold text-amber-700 mt-0.5 text-right" dir="ltr">
                    {formatMoney(remaining)} EGP
                  </div>
                </div>
              </div>

              {/* Recorded Payments List */}
              <div className="border border-slate-200/80 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-[#6d5ce7]" />
                  <h3 className="text-xs font-bold text-slate-800">
                    سجل الدفعات المسجلة
                  </h3>
                </div>
                {Array.isArray(invoice.payments) && invoice.payments.length > 0 ? (
                  <div className="divide-y divide-slate-100">
                    {invoice.payments.map((pay) => (
                      <div
                        key={pay.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-mono font-bold text-slate-800">
                            {pay.receiptNumber || "إيصال دفع"}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {pay.safe?.name || "الخزينة"} · {pay.paymentMethod?.name || "نقدي"} ·{" "}
                            <span dir="ltr" className="font-mono">
                              {formatDateSlash(pay.paidAt)}
                            </span>
                          </div>
                        </div>
                        <div
                          className="font-mono font-bold text-emerald-700 shrink-0"
                          dir="ltr"
                        >
                          +{formatMoney(Number(pay.amount ?? 0))} EGP
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    لا توجد دفعات مسجلة لهذه الفاتورة حتى الآن
                  </div>
                )}
              </div>

              {/* Collect Remaining Payment Form */}
              {canCollect && (
                <form
                  onSubmit={handleCollectSubmit}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-[#6d5ce7]" />
                    تسجيل دفعة جديدة
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        المبلغ (EGP)
                      </label>
                      <input
                        type="number"
                        required
                        min="0.01"
                        max={remaining}
                        step="0.01"
                        dir="ltr"
                        value={collectAmount}
                        onChange={(e) => setCollectAmount(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none focus:border-[#6d5ce7]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        الخزينة المستلمة للدفع *
                      </label>
                      <select
                        required={(liveSafes.length > 0 ? liveSafes : safes).length > 0}
                        value={selectedSafeId}
                        onChange={(e) => setSelectedSafeId(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-[#6d5ce7]"
                      >
                        {(liveSafes.length > 0 ? liveSafes : safes).length === 0 ? (
                          <option value="">الخزينة النشطة</option>
                        ) : (
                          <>
                            <option value="">-- اختر الخزينة --</option>
                            {(liveSafes.length > 0 ? liveSafes : safes).map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} (الرصيد: {formatMoney(Number(s.currentBalance ?? 0))} EGP)
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={collecting}
                    className="w-full bg-[#6d5ce7] hover:bg-[#5b4ad6] disabled:opacity-50 text-white py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    {collecting ? "جاري تسجيل الدفعة..." : "تأكيد وتحصيل الدفعة"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Clean Print Portal (Invoice PDF) */}
      {printMode === "invoice" &&
        typeof document !== "undefined" &&
        createPortal(
          <div id="invoice-print-portal" className="p-8 bg-white text-slate-900" dir="rtl">
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="flex items-center justify-between border-b-2 border-slate-800 pb-4">
                <div>
                  <h1 className="text-2xl font-black text-slate-900">
                    {centerSettings?.profile.centerName || "المركز الطبي المتكامل"}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">إيصال / فاتورة خدمات طبية</p>
                </div>
                <div className="text-left font-mono">
                  <div className="text-lg font-black">{invoice.invoiceNumber || invoice.id}</div>
                  <div className="text-xs text-slate-500">{issueDateStr}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500">المريض: </span>
                  <strong>{patientName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الطبيب: </span>
                  <strong>{doctorName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">الحالة: </span>
                  <strong>{statusMeta.label}</strong>
                </div>
                {invoice.patient?.phone && (
                  <div>
                    <span className="text-slate-500">الهاتف: </span>
                    <strong dir="ltr">{invoice.patient.phone}</strong>
                  </div>
                )}
              </div>

              <table className="w-full text-right text-sm border border-slate-200">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="p-3">الخدمة / البند</th>
                    <th className="p-3">الكمية</th>
                    <th className="p-3">السعر</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayItems.map((line) => (
                    <tr key={line.id}>
                      <td className="p-3 font-semibold">{line.name}</td>
                      <td className="p-3 font-mono">{line.qty}</td>
                      <td className="p-3 font-mono" dir="ltr">
                        {formatMoney(line.unitPrice)} EGP
                      </td>
                      <td className="p-3 font-mono font-bold" dir="ltr">
                        {formatMoney(line.totalPrice)} EGP
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="border-t-2 border-slate-200 pt-4 space-y-2 text-sm max-w-xs mr-auto">
                <div className="flex justify-between">
                  <span>الإجمالي الفرعي:</span>
                  <span className="font-mono" dir="ltr">{formatMoney(subtotal)} EGP</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between">
                    <span>الخصم:</span>
                    <span className="font-mono" dir="ltr">-{formatMoney(discount)} EGP</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>الضريبة ({taxPct}%):</span>
                  <span className="font-mono" dir="ltr">{formatMoney(tax)} EGP</span>
                </div>
                <div className="flex justify-between text-base font-black border-t border-slate-300 pt-2">
                  <span>الإجمالي:</span>
                  <span className="font-mono" dir="ltr">{formatMoney(total)} EGP</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>المدفوع:</span>
                  <span className="font-mono" dir="ltr">{formatMoney(paid)} EGP</span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* A5 Prescription + Integrated Invoice Modal */}
      {showRxModal && (
        <PrescriptionPrintModal
          isOpen={showRxModal}
          onClose={() => setShowRxModal(false)}
          profile={centerSettings?.profile}
          printTemplates={centerSettings?.printTemplates}
          currencyCode={centerSettings?.numbering.currency || "EGP"}
          initialIncludeInvoice={true}
          data={
            {
              visitDate: issueDateStr,
              referenceCode: invoice.invoiceNumber || invoice.id,
              doctorName,
              specialtyName,
              patientName,
              patientFileNumber: invoice.patient?.fileNumber || "",
              patientPhone: invoice.patient?.phone || "",
              medications: [],
              invoice: {
                id: invoice.id,
                invoiceNumber: invoice.invoiceNumber || invoice.id,
                issueDate: issueDateStr,
                status,
                subtotal,
                discount,
                tax,
                totalAmount: total,
                paidAmount: paid,
                items: displayItems.map((l) => ({
                  id: l.id,
                  name: l.name,
                  quantity: l.qty,
                  unitPrice: l.unitPrice,
                  totalPrice: l.totalPrice,
                })),
              },
            } as PrescriptionSheetData
          }
        />
      )}
    </>
  );
}
