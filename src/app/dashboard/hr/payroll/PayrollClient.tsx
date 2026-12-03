'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { recordEmployeePaymentAction } from "./actions";
import { ArrowRight, Banknote, CheckCircle2 } from "lucide-react";

export default function PayrollClient({ safes, users, recentPayments }: any) {
  const router = useRouter();
  const [employeeName, setEmployeeName] = useState(users[0]?.name || "");
  const [paymentType, setPaymentType] = useState<"ADVANCE" | "SALARY" | "BONUS">("ADVANCE");
  const [amount, setAmount] = useState("");
  const [safeId, setSafeId] = useState(safes[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeName || Number(amount) <= 0) return;
    setLoading(true);
    try {
      await recordEmployeePaymentAction({
        employeeName,
        paymentType,
        amount: Number(amount),
        safeId,
        notes,
      });
      alert("✅ تم تسجيل العملية المالية للموظف وخصمها من الخزينة بنجاح!");
      setAmount("");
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
      <div className="flex items-center justify-between">
        <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
        </Link>
        <Link href="/dashboard/hr/attendance" className="text-xs font-bold bg-slate-800 text-white px-3.5 py-2 rounded-xl">
          سجل الحضور والانصراف
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Banknote className="w-6 h-6 text-teal-600" />
            الرواتب والسلف والحوافز (مربوطة بالخزينة)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            صرف سلف الموظفين والرواتب والمكافآت مع الخصم المباشر من رصيد الخزينة المختارة
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الموظف *</label>
            <input
              type="text"
              list="employees-list"
              value={employeeName}
              onChange={(e) => setEmployeeName(e.target.value)}
              placeholder="اكتب أو اختر اسم الموظف"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
              required
            />
            <datalist id="employees-list">
              {users.map((u: any) => (
                <option key={u.id} value={u.name || u.email} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع الصرف</label>
            <select
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as any)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
            >
              <option value="ADVANCE">سلفة موظف</option>
              <option value="SALARY">راتب شهري</option>
              <option value="BONUS">حافز / مكافأة</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.م) *</label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">خزينة الصرف</label>
            <select
              value={safeId}
              onChange={(e) => setSafeId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            >
              {safes.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({Number(s.currentBalance ?? s.balance ?? 0).toLocaleString()} ج.م)
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px]"
          >
            <CheckCircle2 className="w-4 h-4" />
            {loading ? "جاري الصرف..." : "اعتماد وصرف"}
          </button>

          <div className="md:col-span-5">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات إضافية (مثال: سلفة تخصم من راتب الشهر القادم)..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
        </form>

        <div className="divide-y border rounded-xl">
          {recentPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">لا توجد حركات رواتب أو سلف مسجلة بعد</div>
          ) : (
            recentPayments.map((p: any) => (
              <div key={p.id} className="p-4 flex justify-between items-center text-xs">
                <div>
                  <div className="font-bold text-slate-800">
                    {p.description.replace(/\[HR_[^\]]+\]\s*/, "")}
                  </div>
                  <div className="text-slate-400 mt-0.5">{new Date(p.createdAt).toLocaleString("ar-EG")}</div>
                </div>
                <div className="font-black text-rose-600 text-sm">{Number(p.amount).toLocaleString()} ج.م</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
