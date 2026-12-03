'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileText, PlusCircle, Search, CheckCircle2, Clock,
  RotateCcw, Banknote, AlertCircle, Printer, Receipt
} from "lucide-react";
import GlobalActionModal, { ModalActionType } from "@/components/GlobalActionModal";

const STATUS_TABS = [
  { id: "ALL", label: "الكل" },
  { id: "PAID", label: "مدفوعة" },
  { id: "PARTIAL", label: "جزئي" },
  { id: "NEW", label: "صادرة / معلقة" },
  { id: "REFUNDED", label: "مرتجع" },
  { id: "CANCELLED", label: "ملغاة" },
];

export default function InvoicesListClient({
  initialInvoices = [],
  safes = [],
}: {
  initialInvoices: any[];
  safes?: any[];
}) {
  const router = useRouter();
  const [popupModal, setPopupModal] = useState<ModalActionType>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // نافذة مرتجع فاتورة (للمديرين)
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundDate, setRefundDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [refunding, setRefunding] = useState(false);

  const filteredInvoices = initialInvoices.filter((inv: any) => {
    if (statusFilter !== "ALL" && (inv.status || "PAID") !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const pName = (inv.patient?.fullName || inv.patient?.name || "").toLowerCase();
    const dName = (inv.doctor?.fullName || inv.doctor?.name || "").toLowerCase();
    const code = String(inv.invoiceNumber || inv.id || "").toLowerCase();
    return pName.includes(q) || dName.includes(q) || code.includes(q);
  });

  const totalPaid = initialInvoices
    .filter((i) => i.status !== "CANCELLED" && i.status !== "REFUNDED")
    .reduce((s, i) => s + Number(i.paidAmount ?? i.totalAmount ?? 0), 0);

  const totalOutstanding = initialInvoices
    .filter((i) => i.status === "NEW" || i.status === "PARTIAL" || i.status === "DEFERRED")
    .reduce((s, i) => s + Math.max(0, Number(i.totalAmount ?? 0) - Number(i.paidAmount ?? 0)), 0);

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget || !refundReason.trim()) return;
    setRefunding(true);
    try {
      const res = await fetch("/api/finance/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: refundTarget.id,
          reason: refundReason.trim(),
          accountingDate: refundDate,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "تعذر تنفيذ المرتجع");
      }
      setRefundTarget(null);
      setRefundReason("");
      router.refresh();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setRefunding(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "PAID":
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]"><CheckCircle2 className="w-3 h-3" /> مدفوعة</span>;
      case "PARTIAL":
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-bold text-[11px]"><Clock className="w-3 h-3" /> مدفوعة جزئياً</span>;
      case "REFUNDED":
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-bold text-[11px]"><RotateCcw className="w-3 h-3" /> مرتجع</span>;
      case "CANCELLED":
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-bold text-[11px]">ملغاة</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#dff0fc] text-[#0284c7] font-bold text-[11px]">صادرة</span>;
    }
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* ترويسة الصفحة على نمط هيركليز */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">الفواتير والتحصيل</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إصدار الفواتير المقفلة، التحصيل المرتبط بالخزائن، وإدارة المرتجعات
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPopupModal("invoice")}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          فاتورة جديدة
        </button>
      </div>

      {/* بطاقات الملخص المالي السريع (Hercules KPI Strip) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500">إجمالي المحصل</span>
            <p className="text-xl font-black text-emerald-600 mt-1 font-mono" dir="ltr">
              EGP {totalPaid.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Banknote className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500">المديونيات المستحقة</span>
            <p className="text-xl font-black text-amber-600 mt-1 font-mono" dir="ltr">
              EGP {totalOutstanding.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-500">عدد الفواتير</span>
            <p className="text-xl font-black text-[#0284c7] mt-1 font-mono">
              {initialInvoices.length}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
            <Receipt className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* جدول الفواتير وتبويبات الحالة */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-[#0284c7] text-white"
                    : "bg-[#f4f7f9] text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[250px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم الفاتورة أو اسم المريض..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-1.5 text-xs outline-none focus:border-[#0284c7]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-[#f8fafc] border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="p-3.5">رقم الفاتورة</th>
                <th className="p-3.5">المريض</th>
                <th className="p-3.5">الطبيب والتخصص</th>
                <th className="p-3.5">الإجمالي</th>
                <th className="p-3.5">المدفوع</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5">التاريخ</th>
                <th className="p-3.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400 font-bold">
                    لا توجد فواتير مطابقة للبحث الحالي
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv: any, idx: number) => {
                  const pName = inv.patient?.fullName || inv.patient?.name || "مريض";
                  const dName = inv.doctor?.fullName || inv.doctor?.name || "—";
                  const sName = inv.specialty?.name || "";
                  const total = Number(inv.totalAmount ?? inv.subtotal ?? 0);
                  const paid = Number(inv.paidAmount ?? 0);
                  const canRefund = inv.status !== "REFUNDED" && inv.status !== "CANCELLED" && paid > 0;

                  return (
                    <tr key={inv.id || idx} className="hover:bg-slate-50/80 transition">
                      <td className="p-3.5 font-mono font-black text-[#0284c7]">
                        {inv.invoiceNumber || `INV-${idx + 1}`}
                      </td>
                      <td className="p-3.5 font-black text-slate-800">{pName}</td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-700">{dName}</div>
                        {sName && <div className="text-[11px] text-slate-400">{sName}</div>}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-slate-800" dir="ltr">
                        {total.toFixed(2)}
                      </td>
                      <td className="p-3.5 font-mono font-bold text-emerald-600" dir="ltr">
                        {paid.toFixed(2)}
                      </td>
                      <td className="p-3.5">{renderStatusBadge(inv.status || "PAID")}</td>
                      <td className="p-3.5 text-slate-500 font-bold">
                        {inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("ar-EG") : "—"}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#dff0fc] text-slate-600 hover:text-[#0284c7] transition cursor-pointer"
                            title="طباعة الفاتورة"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => setRefundTarget(inv)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                              title="مرتجع فاتورة (مدير النظام فقط)"
                            >
                              <RotateCcw className="w-3 h-3" /> مرتجع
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

      {/* نافذة إصدار فاتورة جديدة المنبثقة */}
      <GlobalActionModal
        actionType={popupModal}
        onClose={() => setPopupModal(null)}
        onSuccess={() => router.refresh()}
      />

      {/* نافذة مرتجع فاتورة (بصلاحية المدير وتاريخ محاسبي) */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRefundTarget(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-rose-600">
              <RotateCcw className="w-5 h-5" />
              <h3 className="text-base font-black">مرتجع فاتورة: {refundTarget.invoiceNumber}</h3>
            </div>
            <p className="text-xs text-slate-500">
              سيتم خصم المبلغ المدفوع ({Number(refundTarget.paidAmount || 0).toFixed(2)} EGP) من نفس الخزينة وعكس مستحقات الطبيب.
            </p>
            <form onSubmit={handleRefundSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">سبب المرتجع (إلزامي) *</label>
                <input
                  type="text"
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="اكتب سبب المرتجع بوضوح..."
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">التاريخ المحاسبي للمرتجع</label>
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
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={refunding}
                  className="px-5 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                >
                  {refunding ? "جاري التنفيذ..." : "تأكيد المرتجع"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
