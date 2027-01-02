'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getAuthHeaders } from "@/lib/firebase";
import { recordDoctorExpenseAction } from "./actions";
import { Percent, Calculator, CheckCircle2, AlertCircle } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { canViewSafeBalance } from "@/lib/permissions";

export default function DoctorExpensesClient({ doctors, safes, recentExpenses }: any) {
  const router = useRouter();
  const { dbUser } = useAuth();
  const canSeeSafeBalance = Boolean(
    dbUser && canViewSafeBalance(dbUser.role, dbUser.permissions)
  );
  const [doctorId, setDoctorId] = useState(doctors[0]?.id || "");
  const [safeId, setSafeId] = useState(safes[0]?.id || "");
  const [title, setTitle] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [centerSharePercent, setCenterSharePercent] = useState("50");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const numericTotal = Number(totalAmount || 0);
  const numericCenterPct = Math.min(100, Math.max(0, Number(centerSharePercent || 0)));
  const centerShareAmount = (numericTotal * numericCenterPct) / 100;
  const doctorShareAmount = numericTotal - centerShareAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorId || !title || numericTotal <= 0) return;
    setLoading(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await recordDoctorExpenseAction({
        doctorId,
        safeId,
        title,
        totalAmount: numericTotal,
        centerSharePercent: numericCenterPct,
        notes,
        authToken: headers.Authorization,
      });
      setFeedback({
        type: "success",
        text: `تم تسجيل المصروف بنجاح — حصة المركز (${numericCenterPct}%): ${res.centerAmount} ج.م | حصة الطبيب (${100 - numericCenterPct}%): ${res.doctorAmount} ج.م`,
      });
      setTitle("");
      setTotalAmount("");
      setNotes("");
      router.refresh();
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "تعذر تسجيل مصروف الطبيب",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Percent className="w-6 h-6 text-teal-600" />
          تسجيل مصروف طبيب (مع نسبة تحمل المركز)
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          توزيع تلقائي للمصروف بين المركز والطبيب، مع خصم الإجمالي من الخزينة وتقييد نصيب الطبيب في كشف حسابه
        </p>

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الطبيب المعني *</label>
            <select
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              required
            >
              {doctors.map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">خزينة الصرف *</label>
            <select
              value={safeId}
              onChange={(e) => setSafeId(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              required
            >
              {safes.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {canSeeSafeBalance && (s.currentBalance ?? s.balance) != null
                    ? `${s.name} (${Number(s.currentBalance ?? s.balance).toLocaleString()} ج.م)`
                    : s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">بيان / سبب المصروف *</label>
            <input
              type="text"
              placeholder="مثال: مستلزمات جراحية خاصة / خامات ليزر"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">إجمالي قيمة المصروف (ج.م) *</label>
            <input
              type="number"
              step="0.01"
              min="1"
              placeholder="0.00"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-teal-700 mb-1">نسبة تحمل المركز من المصروف (%) *</label>
            <input
              type="number"
              min="0"
              max="100"
              value={centerSharePercent}
              onChange={(e) => setCenterSharePercent(e.target.value)}
              className="w-full border-2 border-teal-500 rounded-xl px-3 py-2 text-sm font-bold text-teal-800 bg-teal-50/40"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات إضافية</label>
            <input
              type="text"
              placeholder="اختياري..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>

          {/* معاينة حية للتوزيع */}
          <div className="md:col-span-2 lg:col-span-3 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
              <Calculator className="w-4 h-4 text-teal-600" />
              التوزيع المحاسبي الفوري:
            </div>
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <span className="text-slate-500 text-xs">يتحمله المركز ({numericCenterPct}%): </span>
                <span className="font-black text-slate-800">{centerShareAmount.toLocaleString()} ج.م</span>
              </div>
              <div>
                <span className="text-slate-500 text-xs">يُخصم من الطبيب ({100 - numericCenterPct}%): </span>
                <span className="font-black text-rose-600">{doctorShareAmount.toLocaleString()} ج.م</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="bg-teal-600 hover:bg-teal-700 text-white px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              {loading ? "جاري الحفظ..." : "اعتماد وصرف المصروف"}
            </button>
          </div>
        </form>
      </div>

      {/* سجل مصروفات الأطباء الأخيرة */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b bg-slate-50 font-bold text-sm text-slate-700">
          سجل مصروفات الأطباء المسجلة
        </div>
        {recentExpenses.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">لا توجد مصروفات أطباء مسجلة بعد</div>
        ) : (
          <div className="divide-y">
            {recentExpenses.map((exp: any) => (
              <div key={exp.id} className="p-4 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <div className="font-bold text-slate-800">{exp.description.replace(/\[DOC_EXP:[^\]]+\]\s*/, "")}</div>
                  <div className="text-slate-400 mt-0.5">{new Date(exp.createdAt).toLocaleString("ar-EG")}</div>
                </div>
                <div className="font-black text-rose-600 text-sm">
                  {Number(exp.amount).toLocaleString()} ج.م
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
