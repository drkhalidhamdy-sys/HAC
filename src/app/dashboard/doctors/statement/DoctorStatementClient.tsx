'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getAuthHeaders } from "@/lib/firebase";
import { recordDoctorPayoutAction } from "../../invoices/doctor-expenses/actions";
import { CheckCircle2, AlertCircle, FileSpreadsheet, Send, X } from "lucide-react";

interface DoctorLedgerRow {
  id: string;
  doctorId: string;
  invoiceId?: string | null;
  type: string;
  amount: number;
  notes?: string | null;
  createdAt?: string | null;
}

function classifyLedgerType(rawType: string): "EARNING" | "PAYOUT" | "DEDUCTION" | "REFUND" {
  const tp = (rawType || "").toUpperCase();
  if (tp.includes("REFUND") || tp.includes("REVERSAL")) {
    return "REFUND";
  }
  if (
    tp.includes("PAY") ||
    tp.includes("SETTLE") ||
    tp.includes("WITHDRAW") ||
    tp === "DEBIT"
  ) {
    return "PAYOUT";
  }
  if (tp.includes("DEDUCT")) {
    return "DEDUCTION";
  }
  return "EARNING";
}

const LEDGER_LABELS: Record<
  "EARNING" | "PAYOUT" | "DEDUCTION" | "REFUND",
  { text: string; cls: string }
> = {
  EARNING: { text: "مستحق / عمولة", cls: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  PAYOUT: { text: "دفعة مسددة", cls: "text-amber-700 bg-amber-50 border-amber-200" },
  DEDUCTION: { text: "خصم / مستلزمات", cls: "text-rose-700 bg-rose-50 border-rose-200" },
  REFUND: { text: "مرتجع فاتورة", cls: "text-rose-700 bg-rose-50 border-rose-200" },
};

export default function DoctorStatementClient({
  doctors,
  safes,
  invoices,
  expenses,
  ledgers = [],
}: {
  doctors: any[];
  safes: any[];
  invoices: any[];
  expenses: any[];
  ledgers?: DoctorLedgerRow[];
}) {
  const router = useRouter();
  const [selectedDoctorId, setSelectedDoctorId] = useState(doctors[0]?.id || "");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [selectedSafeId, setSelectedSafeId] = useState(safes[0]?.id || "");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const doctor = doctors.find((d: any) => d.id === selectedDoctorId);
  const commissionRate = Number(doctor?.commissionRate ?? doctor?.percentage ?? 50);

  // حركات سجل مستحقات الطبيب (المستوردة والمسجلة بالنظام)
  const docLedgers = ledgers.filter((l) => l.doctorId === selectedDoctorId);
  const ledgerInvoiceIds = new Set(
    docLedgers.map((l) => l.invoiceId).filter(Boolean) as string[]
  );

  // فواتير الطبيب المدفوعة
  const docInvoices = invoices.filter(
    (i: any) => i.doctorId === selectedDoctorId && i.status === "PAID"
  );
  const totalRevenue = docInvoices.reduce(
    (acc: number, i: any) => acc + Number(i.netAmount || i.totalAmount || 0),
    0
  );
  // الفواتير التي ليس لها قيد مسجل بالفعل في doctor_ledgers لتفادي الازدواج
  const unledgeredRevenue = docInvoices
    .filter((i: any) => !ledgerInvoiceIds.has(i.id))
    .reduce((acc: number, i: any) => acc + Number(i.netAmount || i.totalAmount || 0), 0);

  let ledgerEarnings = 0;
  let ledgerRefunds = 0;
  let ledgerDeductions = 0;
  let ledgerPayouts = 0;
  for (const row of docLedgers) {
    const amt = Math.abs(Number(row.amount || 0));
    const kind = classifyLedgerType(row.type);
    if (kind === "PAYOUT") {
      ledgerPayouts += amt;
    } else if (kind === "REFUND") {
      ledgerRefunds += amt;
    } else if (kind === "DEDUCTION") {
      ledgerDeductions += amt;
    } else {
      ledgerEarnings += amt;
    }
  }

  const doctorEarnedShare = Number(
    (
      Number(((unledgeredRevenue * commissionRate) / 100).toFixed(2)) +
      ledgerEarnings -
      ledgerRefunds
    ).toFixed(2)
  );

  // المصروفات المحملة على الطبيب من جدول المصروفات
  const docExpenses = expenses.filter((e: any) =>
    e.description?.includes(`[DOC_EXP:${selectedDoctorId}|`)
  );
  const expenseShareFromExpenses = docExpenses.reduce((acc: number, e: any) => {
    const match = e.description.match(/\|DOC:([0-9.]+)\|/);
    return acc + (match ? Number(match[1]) : 0);
  }, 0);
  const totalDoctorExpensesShare = Number(
    (expenseShareFromExpenses + ledgerDeductions).toFixed(2)
  );

  // الدفعات المسددة للطبيب (من المصروفات + سجل مستحقات الطبيب)
  const docPayouts = expenses.filter((e: any) =>
    e.description?.includes(`[DOC_PAYOUT:${selectedDoctorId}]`)
  );
  const expensePayoutsTotal = docPayouts.reduce(
    (acc: number, e: any) => acc + Number(e.amount || 0),
    0
  );
  const totalPaidOut = Number((expensePayoutsTotal + ledgerPayouts).toFixed(2));

  const netBalanceDue = Number(
    (doctorEarnedShare - totalDoctorExpensesShare - totalPaidOut).toFixed(2)
  );

  const handlePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(payoutAmount || 0);
    if (!selectedDoctorId || amt <= 0) return;
    setLoading(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      await recordDoctorPayoutAction({
        doctorId: selectedDoctorId,
        safeId: selectedSafeId,
        amount: amt,
        notes,
        authToken: headers.Authorization,
      });
      setFeedback({
        type: "success",
        text: `تم صرف دفعة بقيمة ${amt.toLocaleString()} ج.م للطبيب وخصمها من الخزينة وكشف الحساب.`,
      });
      setPayoutAmount("");
      setNotes("");
      router.refresh();
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "تعذر صرف الدفعة للطبيب",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-6 h-6 text-teal-600" />
              كشف حساب الطبيب وصرف المستحقات
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              ملخص الإيرادات، مستحقات وعمولات الطبيب ({commissionRate}%)، حصة المصروفات المحمّلة عليه، والدفعات المسددة
            </p>
          </div>

          <select
            value={selectedDoctorId}
            onChange={(e) => {
              setSelectedDoctorId(e.target.value);
              setFeedback(null);
            }}
            className="border-2 border-teal-600 rounded-xl px-4 py-2 text-sm font-bold text-teal-800 bg-teal-50/30"
          >
            {doctors.map((d: any) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>

        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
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

        {/* بطاقات الملخص المالي للطبيب */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">إجمالي المستحقات والعمولات</div>
            <div className="text-lg font-black text-slate-800 mt-1 font-mono tabular-nums">
              {doctorEarnedShare.toLocaleString()} ج.م
            </div>
            <div className="text-[11px] text-teal-700 mt-0.5">
              إيراد فواتير العيادة: {totalRevenue.toLocaleString()} ج.م
              {ledgerRefunds > 0 && (
                <span className="text-rose-600 font-semibold mr-1.5">
                  · مرتجعات مخصومة: -{ledgerRefunds.toLocaleString()} ج.م
                </span>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200">
            <div className="text-xs text-rose-700">خصم مصروفات ومستلزمات</div>
            <div className="text-lg font-black text-rose-700 mt-1 font-mono tabular-nums">
              - {totalDoctorExpensesShare.toLocaleString()} ج.م
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200">
            <div className="text-xs text-amber-700">إجمالي الدفعات المسددة</div>
            <div className="text-lg font-black text-amber-700 mt-1 font-mono tabular-nums">
              - {totalPaidOut.toLocaleString()} ج.م
            </div>
          </div>

          <div className="p-4 rounded-xl bg-teal-600 text-white">
            <div className="text-xs text-teal-100">صافي المستحق للطبيب حالياً</div>
            <div className="text-xl font-black mt-1 font-mono tabular-nums">
              {netBalanceDue.toLocaleString()} ج.م
            </div>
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
            className="bg-slate-900 hover:bg-black text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px] cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? "جاري الصرف..." : "صرف دفعة للطبيب"}
          </button>
        </form>
      </div>

      {/* جدول حركات سجل مستحقات الطبيب */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              سجل حركات مستحقات الطبيب
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يشمل العمولات والدفعات والخصومات المسجلة والمستوردة للطبيب المختار
            </p>
          </div>
        </div>

        {docLedgers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            لا توجد حركات مسجلة في سجل مستحقات هذا الطبيب حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold">
                <tr>
                  <th className="px-5 py-3">التاريخ</th>
                  <th className="px-5 py-3">نوع الحركة</th>
                  <th className="px-5 py-3">المبلغ</th>
                  <th className="px-5 py-3">البيان / ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {docLedgers.map((entry) => {
                  const kind = classifyLedgerType(entry.type);
                  const badge = LEDGER_LABELS[kind];
                  const dateLabel = entry.createdAt
                    ? String(entry.createdAt).slice(0, 10)
                    : "—";
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-slate-600">{dateLabel}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-block px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${badge.cls}`}>
                          {badge.text}
                        </span>
                      </td>
                      <td
                        className={`px-5 py-3 font-mono tabular-nums font-bold ${
                          kind === "REFUND" || kind === "DEDUCTION"
                            ? "text-rose-700"
                            : kind === "PAYOUT"
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }`}
                        dir="ltr"
                      >
                        {kind === "EARNING" ? "+" : "-"}
                        {Math.abs(Number(entry.amount || 0)).toLocaleString()} EGP
                      </td>
                      <td className="px-5 py-3 text-slate-600">{entry.notes || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
