'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, PlusCircle, Wallet, Receipt, Search, CheckCircle2 } from "lucide-react";
import GlobalActionModal, { ModalActionType } from "@/components/GlobalActionModal";
import { filterAndRankByName } from "@/lib/name-search";

export default function CleanInvoicesView({ invoices = [], initialInvoices = [] }: any) {
  const router = useRouter();
  const list = invoices.length ? invoices : initialInvoices;
  const [popupModal, setPopupModal] = useState<ModalActionType>(null);
  const [search, setSearch] = useState("");

  const filtered = filterAndRankByName(
    list,
    search,
    (inv: any) => [inv.patient?.name || inv.patient?.fullName || inv.patientName],
    (inv: any) => [inv.invoiceNumber, inv.doctor?.fullName || inv.doctor?.name]
  );

  return (
    <div className="p-6 md:p-8 w-full space-y-6">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-800">إدارة الفواتير والتحصيل</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إصدار فواتير الخدمات الطبية، التحصيل النقدي أو الإلكتروني، والترحيل التلقائي للخزينة
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPopupModal("invoice")}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            + فاتورة جديدة
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#0284c7]" />
            <h2 className="text-sm font-black text-slate-800">سجل الفواتير الصادرة ({filtered.length})</h2>
          </div>
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم المريض..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-1.5 text-xs outline-none focus:border-[#0284c7]"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs font-bold text-slate-400">
            لا توجد فواتير مسجلة بعد. اضغط على «+ فاتورة جديدة» أعلاه لإصدار أول فاتورة.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#f8fafc] border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5">#</th>
                  <th className="p-3.5">المريض</th>
                  <th className="p-3.5">الخدمات</th>
                  <th className="p-3.5">الإجمالي</th>
                  <th className="p-3.5">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv: any, idx: number) => (
                  <tr key={inv.id || idx} className="hover:bg-slate-50/80">
                    <td className="p-3.5 font-mono text-slate-400">{idx + 1}</td>
                    <td className="p-3.5 font-black text-slate-800">
                      {inv.patient?.name || inv.patient?.fullName || inv.patientName || "مريض نقدي"}
                    </td>
                    <td className="p-3.5 text-slate-600">{inv.serviceName || "خدمات طبية"}</td>
                    <td className="p-3.5 font-black text-[#0284c7] font-mono" dir="ltr">
                      EGP {Number(inv.totalAmount ?? inv.amount ?? 0).toFixed(2)}
                    </td>
                    <td className="p-3.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                        <CheckCircle2 className="w-3 h-3" /> مدفوعة
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <GlobalActionModal
        actionType={popupModal}
        onClose={() => setPopupModal(null)}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
