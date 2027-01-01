'use client';

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, Plus, RotateCcw, Search, X } from "lucide-react";
import GlobalActionModal, { ModalActionType } from "@/components/GlobalActionModal";
import { getAuthHeaders } from "@/lib/firebase";
import InvoiceTrackingModal, { InvoiceTrackingItem } from "./InvoiceTrackingModal";
import { filterAndRankByName } from "@/lib/name-search";

const STATUS_FILTER_OPTIONS = [
  { id: "ALL", label: "كل الحالات" },
  { id: "PAID", label: "مدفوعة" },
  { id: "PARTIAL", label: "مدفوعة جزئياً" },
  { id: "NEW", label: "صادرة / معلقة" },
  { id: "DEFERRED", label: "مؤجلة / آجل" },
  { id: "REFUNDED", label: "مرتجع" },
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

function getStatusBadge(status: string): { label: string; pill: string } {
  switch (status) {
    case "PAID":
      return { label: "مدفوعة", pill: "bg-emerald-100/90 text-emerald-700" };
    case "PARTIAL":
      return { label: "مدفوعة جزئياً", pill: "bg-amber-100/90 text-amber-700" };
    case "DEFERRED":
      return { label: "مؤجلة", pill: "bg-indigo-100/90 text-indigo-700" };
    case "REFUNDED":
      return { label: "مرتجع", pill: "bg-rose-100/90 text-rose-700" };
    case "CANCELLED":
      return { label: "ملغاة", pill: "bg-slate-100 text-slate-500" };
    default:
      return { label: "صادرة", pill: "bg-sky-100/90 text-sky-700" };
  }
}

export default function InvoicesListClient({
  initialInvoices = [],
  safes = [],
}: {
  initialInvoices: any[];
  safes?: any[];
}) {
  const router = useRouter();
  const [invoicesList, setInvoicesList] = useState<InvoiceTrackingItem[]>(initialInvoices);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [selectedInvoiceTab, setSelectedInvoiceTab] = useState<"details" | "payments">("details");
  const [popupModal, setPopupModal] = useState<ModalActionType>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // نافذة اختيار فاتورة للإرجاع (من الزر العلوي أو الإجراء السريع)
  const [refundPickerOpen, setRefundPickerOpen] = useState(false);
  const [refundPickerSearch, setRefundPickerSearch] = useState("");

  // نافذة مرتجع فاتورة
  const [refundTarget, setRefundTarget] = useState<InvoiceTrackingItem | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundDate, setRefundDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [refundSafeId, setRefundSafeId] = useState(() => safes[0]?.id || "");
  const [refunding, setRefunding] = useState(false);
  const [refundError, setRefundError] = useState("");

  useEffect(() => {
    setInvoicesList(initialInvoices);
  }, [initialInvoices]);

  useEffect(() => {
    if (!refundSafeId && safes[0]?.id) {
      setRefundSafeId(safes[0].id);
    }
  }, [safes, refundSafeId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("action") === "refund") {
      setRefundPickerOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const openRefundModalForInvoice = (inv: InvoiceTrackingItem) => {
    setSelectedInvoiceId(null);
    setRefundPickerOpen(false);
    setRefundError("");
    setRefundReason("");
    setRefundDate(new Date().toISOString().slice(0, 10));
    setRefundSafeId(safes[0]?.id || "");
    setRefundTarget(inv);
  };

  const handleInvoiceUpdated = (updated: InvoiceTrackingItem) => {
    setInvoicesList((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );
    router.refresh();
  };

  const filteredInvoices = useMemo(() => {
    const base = invoicesList.filter((inv) => {
      const invStatus = inv.status || "NEW";
      return statusFilter === "ALL" || invStatus === statusFilter;
    });

    const tieBreaker = (a: (typeof invoicesList)[number], b: (typeof invoicesList)[number]) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    };

    return filterAndRankByName(
      base,
      search,
      (inv) => [
        inv.patient?.fullName || inv.patient?.name,
        inv.doctor?.fullName || inv.doctor?.name,
      ],
      (inv) => [String(inv.invoiceNumber || inv.id || "")],
      tieBreaker
    );
  }, [invoicesList, search, statusFilter]);

  const refundableInvoices = useMemo(() => {
    const active = invoicesList.filter(
      (inv) => inv.status !== "REFUNDED" && inv.status !== "CANCELLED"
    );
    const tieBreaker = (a: InvoiceTrackingItem, b: InvoiceTrackingItem) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    };
    return filterAndRankByName(
      active,
      refundPickerSearch,
      (inv) => [
        inv.patient?.fullName || inv.patient?.name,
        inv.doctor?.fullName || inv.doctor?.name,
      ],
      (inv) => [String(inv.invoiceNumber || inv.id || "")],
      tieBreaker
    );
  }, [invoicesList, refundPickerSearch]);

  const selectedInvoice = useMemo(
    () =>
      selectedInvoiceId
        ? invoicesList.find((inv) => inv.id === selectedInvoiceId) || null
        : null,
    [invoicesList, selectedInvoiceId]
  );

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget || !refundReason.trim()) return;
    setRefunding(true);
    setRefundError("");
    try {
      const authHeaders = await getAuthHeaders();
      const needsSafeFallback =
        Number(refundTarget.paidAmount || 0) > 0 &&
        (!Array.isArray(refundTarget.payments) ||
          refundTarget.payments.every((p) => Number(p.amount || 0) <= 0));

      const res = await fetch("/api/finance/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          invoiceId: refundTarget.id,
          reason: refundReason.trim(),
          accountingDate: refundDate,
          ...(needsSafeFallback && refundSafeId ? { safeId: refundSafeId } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "تعذر تنفيذ المرتجع");
      }
      const trimmedReason = refundReason.trim();
      const refundedInvNum = refundTarget.invoiceNumber || "";
      setInvoicesList((prev) =>
        prev.map((item) => {
          if (item.id !== refundTarget.id) return item;
          const existingNotes = (item.notes || "").trim();
          const refundNote = `مرتجع: ${trimmedReason}`;
          const mergedNotes = existingNotes
            ? `${existingNotes} | ${refundNote}`
            : refundNote;
          return {
            ...item,
            status: "REFUNDED",
            paidAmount: 0,
            notes: mergedNotes,
          };
        })
      );
      setRefundTarget(null);
      setRefundReason("");
      setToastMsg(`تم إرجاع الفاتورة ${refundedInvNum} بنجاح`);
      router.refresh();
    } catch (err: any) {
      setRefundError(err.message || "تعذر تنفيذ المرتجع");
    } finally {
      setRefunding(false);
    }
  };

  const refundTargetPaid = Number(refundTarget?.paidAmount || 0);
  const refundTargetHasPayments =
    Array.isArray(refundTarget?.payments) &&
    refundTarget!.payments!.some((p) => Number(p.amount || 0) > 0);

  return (
    <div className="min-h-screen bg-[#f6f7fb] p-5 sm:p-8 w-full">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-2xl font-black text-slate-900">الفواتير</h1>
            <p className="text-xs font-medium text-slate-500">
              إصدار الفواتير ومتابعة حالتها وتنفيذ المرتجعات
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRefundPickerSearch("");
                setRefundPickerOpen(true);
              }}
              className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/80 px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إرجاع فاتورة
            </button>

            <button
              type="button"
              onClick={() => setPopupModal("invoice")}
              className="bg-[#6d5ce7] hover:bg-[#5b4ad6] text-white px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              فاتورة جديدة
            </button>
          </div>
        </div>

        {toastMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Search & Status Filter Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث برقم الفاتورة أو اسم المريض"
              className="w-full bg-white border border-slate-200/90 rounded-xl pr-10 pl-4 py-2.5 text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-[#6d5ce7] transition shadow-2xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="تصفية الفواتير حسب الحالة"
            className="sm:w-44 bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#6d5ce7] transition shadow-2xs cursor-pointer"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Invoices Stacked Cards List */}
        {filteredInvoices.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center text-sm font-medium text-slate-400">
            لا توجد فواتير مطابقة للبحث الحالي
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredInvoices.map((inv, idx) => {
              const pName = inv.patient?.fullName || inv.patient?.name || "مريض";
              const total = Number(inv.totalAmount ?? inv.subtotal ?? 0);
              const paid = Number(inv.paidAmount ?? 0);
              const remaining = Math.max(0, Number((total - paid).toFixed(2)));
              const status = inv.status || "NEW";
              const badge = getStatusBadge(status);
              const invNum = inv.invoiceNumber || `INV-${idx + 1}`;
              const dateStr = formatDateSlash(inv.createdAt);
              const canRefundRow = status !== "REFUNDED" && status !== "CANCELLED";
              const canPayRow = remaining > 0 && status !== "REFUNDED" && status !== "CANCELLED";

              return (
                <div
                  key={inv.id || idx}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedInvoiceTab("details");
                    setSelectedInvoiceId(inv.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedInvoiceTab("details");
                      setSelectedInvoiceId(inv.id);
                    }
                  }}
                  className="bg-white border border-slate-200/85 hover:border-[#6d5ce7]/45 hover:shadow-sm rounded-xl px-4 py-2.5 flex items-center justify-between gap-4 transition cursor-pointer"
                >
                  {/* Right Side: Invoice Code + Patient Name & Date */}
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      className="text-xs font-bold font-mono text-slate-600 shrink-0"
                      dir="ltr"
                    >
                      {invNum}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate leading-tight">
                        {pName}
                      </div>
                      <div
                        className="text-[11px] font-mono text-slate-400 text-right leading-tight"
                        dir="ltr"
                      >
                        {dateStr}
                      </div>
                    </div>
                  </div>

                  {/* Left Side: Amount + Status Badge + Quick Refund Action */}
                  <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                    <span
                      className="text-sm font-bold font-mono tabular-nums text-slate-900"
                      dir="ltr"
                    >
                      EGP {formatMoney(total)}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.pill}`}
                    >
                      {badge.label}
                    </span>
                    {canPayRow && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedInvoiceTab("payments");
                          setSelectedInvoiceId(inv.id);
                        }}
                        title="تحصيل / دفع الفاتورة واختيار الخزينة"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70 text-[11px] font-bold transition cursor-pointer"
                      >
                        <Banknote className="w-3 h-3 shrink-0" />
                        <span>دفع</span>
                      </button>
                    )}
                    {canRefundRow && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRefundModalForInvoice(inv);
                        }}
                        title="إرجاع الفاتورة"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/70 text-[11px] font-bold transition cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        <span>إرجاع</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Invoice Details Popup Modal */}
      {selectedInvoice && (
        <InvoiceTrackingModal
          invoice={selectedInvoice}
          safes={safes}
          initialTab={selectedInvoiceTab}
          onClose={() => setSelectedInvoiceId(null)}
          onInvoiceUpdated={handleInvoiceUpdated}
          onRequestRefund={openRefundModalForInvoice}
        />
      )}

      {/* New Invoice Modal */}
      <GlobalActionModal
        actionType={popupModal}
        onClose={() => setPopupModal(null)}
        onSuccess={() => router.refresh()}
      />

      {/* Pick Invoice to Refund Modal */}
      {refundPickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setRefundPickerOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-4 text-right max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-600">
                <RotateCcw className="w-5 h-5" />
                <h3 className="text-base font-black">إرجاع فاتورة</h3>
              </div>
              <button
                type="button"
                onClick={() => setRefundPickerOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              اختر الفاتورة المراد عمل مرتجع لها لإدخال سبب الإرجاع وتنفيذ المرتجع المالي وعكس المستحقات.
            </p>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={refundPickerSearch}
                onChange={(e) => setRefundPickerSearch(e.target.value)}
                placeholder="ابحث برقم الفاتورة أو اسم المريض..."
                className="w-full border border-slate-300 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-rose-500"
              />
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-xl flex-1 min-h-[160px]">
              {refundableInvoices.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 font-medium">
                  لا توجد فواتير متاحة للإرجاع
                </div>
              ) : (
                refundableInvoices.slice(0, 60).map((inv) => {
                  const pName = inv.patient?.fullName || inv.patient?.name || "مريض";
                  const total = Number(inv.totalAmount ?? inv.subtotal ?? 0);
                  const paid = Number(inv.paidAmount ?? 0);
                  const badge = getStatusBadge(inv.status || "NEW");
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => openRefundModalForInvoice(inv)}
                      className="w-full px-3.5 py-2.5 hover:bg-rose-50/50 flex items-center justify-between gap-3 text-right transition cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-slate-700" dir="ltr">
                            {inv.invoiceNumber || "—"}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {pName}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {formatDateSlash(inv.createdAt)} · المدفوع: {formatMoney(paid)} EGP
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono font-bold text-slate-800" dir="ltr">
                          {formatMoney(total)} EGP
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.pill}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Refund Invoice Confirmation Modal */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setRefundTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-600">
                <RotateCcw className="w-5 h-5" />
                <h3 className="text-base font-bold">
                  إرجاع فاتورة: {refundTarget.invoiceNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                aria-label="إغلاق"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">المريض</span>
                <span className="font-bold text-slate-800">
                  {refundTarget.patient?.fullName || refundTarget.patient?.name || "مريض"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">إجمالي الفاتورة</span>
                <span className="font-mono font-bold text-slate-900" dir="ltr">
                  {formatMoney(Number(refundTarget.totalAmount ?? refundTarget.subtotal ?? 0))} EGP
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">المبلغ المدفوع</span>
                <span className="font-mono font-bold text-rose-600" dir="ltr">
                  {formatMoney(refundTargetPaid)} EGP
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              {refundTargetPaid > 0
                ? `سيتم استرداد المبلغ المدفوع (${formatMoney(refundTargetPaid)} EGP) وخصمه من الخزينة وعكس مستحقات الطبيب والمستلزمات تلقائياً.`
                : "هذه الفاتورة غير مسددة نقدياً؛ سيتم تحويل حالتها إلى «مرتجع» وإلغاء الرصيد المستحق وعكس أي مستحقات أو نقاط مرتبطة بها."}
            </p>

            {refundError && (
              <div className="bg-rose-50 text-rose-700 px-3.5 py-2.5 rounded-xl text-xs font-medium">
                {refundError}
              </div>
            )}

            <form onSubmit={handleRefundSubmit} className="space-y-3">
              {refundTargetPaid > 0 && !refundTargetHasPayments && safes.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الخزينة المخصوم منها مبلغ المرتجع
                  </label>
                  <select
                    value={refundSafeId}
                    onChange={(e) => setRefundSafeId(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-rose-500 bg-white"
                  >
                    {safes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  سبب الإرجاع / المرتجع (إلزامي) *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="اكتب سبب إرجاع الفاتورة بوضوح..."
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  التاريخ المحاسبي للمرتجع
                </label>
                <input
                  type="date"
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={refunding}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#ff4757] hover:bg-[#e83848] text-white cursor-pointer disabled:opacity-50"
                >
                  {refunding ? "جاري التنفيذ..." : "تأكيد إرجاع الفاتورة"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
