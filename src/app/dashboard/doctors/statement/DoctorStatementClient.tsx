'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { recordDoctorPayoutAction } from "../../invoices/doctor-expenses/actions";
import { ArrowRight, Wallet, FileSpreadsheet, Send } from "lucide-react";

export default function DoctorStatementClient({ doctors, safes, invoices, expenses }: any) {
  const router = useRouter();
  const [selectedDoctorId, setSelectedDoctorId] = useState(doctors[0]?.id || "");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [selectedSafeId, setSelectedSafeId] = useState(safes[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const doctor = doctors.find((d: any) => d.id === selectedDoctorId);
  const commissionRate = Number(doctor?.commissionRate ?? doctor?.percentage ?? 50);

  // فواتير الطبيب المدفوعة
  const docInvoices = invoices.filter((i: any) => i.doctorId === selectedDoctorId && i.status === "PAID");
  const totalRevenue = docInvoices.reduce((acc: number, i: any) => acc + Number(i.netAmount || i.totalAmount || 0), 0);
  const doctorEarnedShare = (totalRevenue * commissionRate) / 100;

  // المصروفات المحملة على الطبيب
  const docExpenses = expenses.filter((e: any) => e.description?.includes(`[DOC_EXP:${selectedDoctorId}|`));
  const totalDoctorExpensesShare = docExpenses.reduce((acc: number, e: any) => {
    const match = e.description.match(/\|DOC:([0-9.]+)\|/);
    return acc + (match ? Number(match[1]) : 0);
  }, 0);

  // الدفعات المسددة للطبيب
  const docPayouts = expenses.filter((e: any) => e.description?.includes(`[DOC_PAYOUT:${selectedDoctorId}]`));
  const totalPaidOut = docPayouts.reduce((acc: number, e: any) => acc + Number(e.amount || 0), 0);

  const netBalanceDue = doctorEarnedShare - totalDoctorExpensesShare - totalPaidOut;

  const handlePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payoutAmount || 0);
    if (!selectedDoctorId || amt <= 0) return;
    setLoading(true);
    try {
      await recordDoctorPayoutAction({
        doctorId: selectedDoctorId,
        safeId: selectedSafeId,
        amount: amt,
        notes,
      });
      alert(`✅ تم صرف دفعة بقيمة ${amt} ج.م للطبيب وخصمها من الخزينة وكشف الحساب.`);
      setPayoutAmount("");
      setNotes("");
      router.refresh();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/doctors" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى قسم الأطباء
        </Link>
        <Link href="/dashboard/invoices/doctor-expenses" className="text-xs font-bold bg-amber-600 text-white px-3.5 py-2 rounded-xl">
          + تسجيل مصروف طبيب بنسبة تحمل
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-teal-600" />
              كشف حساب الطبيب وصرف المستحقات
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              ملخص الإيرادات، نسبة الطبيب ({commissionRate}%)، حصة المصروفات المحمّلة عليه، والدفعات المسددة
            </p>
          </div>

          <select
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            className="border-2 border-teal-600 rounded-xl px-4 py-2 text-sm font-bold text-teal-800 bg-teal-50/30"
          >
            {doctors.map((d: any) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>

        {/* بطاقات الملخص المالي للطبيب */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">إجمالي إيرادات العيادة</div>
            <div className="text-lg font-black text-slate-800 mt-1">{totalRevenue.toLocaleString()} ج.م</div>
            <div className="text-[11px] text-teal-700 mt-0.5">نصيب الطبيب ({commissionRate}%): {doctorEarnedShare.toLocaleString()} ج.م</div>
          </div>

          <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200">
            <div className="text-xs text-rose-700">خصم مصروفات محمّلة</div>
            <div className="text-lg font-black text-rose-700 mt-1">- {totalDoctorExpensesShare.toLocaleString()} ج.م</div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200">
            <div className="text-xs text-amber-700">إجمالي الدفعات المسددة</div>
            <div className="text-lg font-black text-amber-700 mt-1">- {totalPaidOut.toLocaleString()} ج.م</div>
          </div>

          <div className="p-4 rounded-xl bg-teal-600 text-white">
            <div className="text-xs text-teal-100">صافي المستحق للطبيب حالياً</div>
            <div className="text-xl font-black mt-1">{netBalanceDue.toLocaleString()} ج.م</div>
          </div>
        </div>

        {/* نموذج صرف دفعة للطبيب */}
        <form onSubmit={handlePayout} className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">صرف من خزينة</label>
            <select
              value={selectedSafeId}
              onChange={(e) => setSelectedSafeId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
            >
              {safes.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({Number(s.currentBalance ?? s.balance ?? 0).toLocaleString()} ج.م)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">مبلغ الدفعة (ج.م)</label>
            <input
              type="number"
              step="0.01"
              min="1"
              placeholder="0.00"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات الدفعة</label>
            <input
              type="text"
              placeholder="دفعة تحت الحساب / تسوية أسبوعية"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="bg-slate-900 hover:bg-black text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px]"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? "جاري الصرف..." : "صرف دفعة للطبيب"}
          </button>
        </form>
      </div>
    </div>
  );
}
