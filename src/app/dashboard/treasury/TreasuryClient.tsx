'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Vault, ArrowUpRight, ArrowDownLeft, Lock, CheckCircle2,
  Copy, Check, PlusCircle, AlertTriangle, CalendarCheck
} from "lucide-react";

export default function TreasuryClient({
  safes = [],
  transactions = [],
  closings = [],
}: {
  safes: any[];
  transactions: any[];
  closings: any[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"MOVEMENTS" | "CLOSING" | "WHATSAPP">("MOVEMENTS");
  const [selectedSafeId, setSelectedSafeId] = useState(safes[0]?.id || "");

  // نموذج جرد وإقفال الخزينة
  const [closingDay, setClosingDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [actualBalance, setActualBalance] = useState("");
  const [closingLoading, setClosingLoading] = useState(false);

  // نموذج حركة مالية سريعة (إيداع / مصروف)
  const [txType, setTxType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [txAmount, setTxAmount] = useState("");
  const [txNotes, setTxNotes] = useState("");
  const [txLoading, setTxLoading] = useState(false);

  const [copied, setCopied] = useState(false);

  const selectedSafe = safes.find((s) => s.id === selectedSafeId) || safes[0];
  const totalLiquidity = safes.reduce((s, item) => s + Number(item.currentBalance ?? 0), 0);

  const handleSafeClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSafe || actualBalance === "") return;
    setClosingLoading(true);
    try {
      const res = await fetch("/api/finance/safe-closing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          safeId: selectedSafe.id,
          closingDate: closingDay,
          actualBalance: Number(actualBalance),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل إقفال الخزينة");
      setActualBalance("");
      router.refresh();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setClosingLoading(false);
    }
  };

  const handleQuickTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSafe || !txAmount || Number(txAmount) <= 0) return;
    setTxLoading(true);
    try {
      const res = await fetch("/api/finance/treasury-tx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          safeId: selectedSafe.id,
          type: txType,
          amount: Number(txAmount),
          notes: txNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تسجيل الحركة");
      setTxAmount("");
      setTxNotes("");
      router.refresh();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setTxLoading(false);
    }
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayIncome = transactions
    .filter((t) => t.type === "INCOME" && String(t.createdAt).startsWith(todayStr))
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const todayExpense = transactions
    .filter((t) => (t.type === "EXPENSE" || t.type === "REFUND") && String(t.createdAt).startsWith(todayStr))
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const whatsappSummary = `📊 *التقرير المالي اليومي للمركز* (${todayStr})
━━━━━━━━━━━━━━
💰 *إجمالي التحصيل اليومي:* ${todayIncome.toFixed(2)} EGP
💸 *إجمالي المصروفات والمرتجعات:* ${todayExpense.toFixed(2)} EGP
📈 *صافي حركة اليوم:* ${(todayIncome - todayExpense).toFixed(2)} EGP
━━━━━━━━━━━━━━
🏦 *أرصدة الخزائن الحالية:*
${safes.map((s) => `• ${s.name}: ${Number(s.currentBalance ?? 0).toFixed(2)} EGP`).join("\n")}`;

  const copyReport = () => {
    navigator.clipboard.writeText(whatsappSummary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen">
      {/* ترويسة الخزائن */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center">
            <Vault className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">الخزائن والجرد اليومي</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إدارة السيولة النقدية والبنكية، سجل الحركات، ومطابقة الإغلاق اليومي
            </p>
          </div>
        </div>

        <div className="bg-[#f4f7f9] px-5 py-3 rounded-2xl border border-slate-200/80 text-left">
          <span className="text-[11px] font-bold text-slate-500 block">إجمالي السيولة بالمركز</span>
          <span className="text-lg font-black text-[#0284c7] font-mono" dir="ltr">
            EGP {totalLiquidity.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* بطاقات الخزائن (Hercules Safe Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {safes.map((safe) => {
          const isSelected = safe.id === selectedSafe?.id;
          return (
            <button
              key={safe.id}
              type="button"
              onClick={() => setSelectedSafeId(safe.id)}
              className={`p-5 rounded-3xl border text-right transition cursor-pointer ${
                isSelected
                  ? "bg-white border-[#0284c7] ring-2 ring-[#0284c7]/20 shadow-sm"
                  : "bg-[#f4f7f9] border-slate-200/80 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800">{safe.name}</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              </div>
              <p className="text-xl font-black text-[#0284c7] mt-3 font-mono" dir="ltr">
                {Number(safe.currentBalance ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[11px] text-slate-400 font-bold mt-1 block">
                {isSelected ? "الخزينة النشطة حالياً" : "اضغط للتحديد"}
              </span>
            </button>
          );
        })}
      </div>

      {/* شريط التبويبات الموحد */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "MOVEMENTS", label: "سجل الحركات والصرف والإيداع" },
          { id: "CLOSING", label: "الجرد والإقفال اليومي" },
          { id: "WHATSAPP", label: "تقرير الإغلاق للواتساب" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black transition cursor-pointer ${
              activeTab === tab.id
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* التبويب 1: سجل الحركات وتسجيل حركة جديدة */}
      {activeTab === "MOVEMENTS" && (
        <div className="space-y-5">
          {selectedSafe && (
            <form
              onSubmit={handleQuickTx}
              className="bg-white p-5 rounded-3xl border border-slate-200/80 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">نوع الحركة ({selectedSafe.name})</label>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as any)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold bg-[#f8fafc]"
                >
                  <option value="EXPENSE">صرف / مصروف من الخزينة (-)</option>
                  <option value="INCOME">إيداع / تغذية الخزينة (+)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (EGP) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">البيان / السبب *</label>
                <input
                  type="text"
                  required
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="اكتب وصف الحركة المالية..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={txLoading}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 h-[36px] cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                {txLoading ? "جاري الحفظ..." : "تسجيل الحركة"}
              </button>
            </form>
          )}

          <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#f8fafc] border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5">النوع</th>
                  <th className="p-3.5">الخزينة</th>
                  <th className="p-3.5">المبلغ</th>
                  <th className="p-3.5">الرصيد بعد الحركة</th>
                  <th className="p-3.5">البيان</th>
                  <th className="p-3.5">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400 font-bold">
                      لا توجد حركات مسجلة حتى الآن
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx: any) => {
                    const isIn = tx.type === "INCOME" || tx.type === "TRANSFER_IN";
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80">
                        <td className="p-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[11px] ${
                              isIn ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {isIn ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                            {tx.type}
                          </span>
                        </td>
                        <td className="p-3.5 font-bold text-slate-700">{tx.safe?.name || "خزينة"}</td>
                        <td className={`p-3.5 font-mono font-black ${isIn ? "text-emerald-600" : "text-rose-600"}`} dir="ltr">
                          {isIn ? "+" : "-"}{Number(tx.amount ?? 0).toFixed(2)}
                        </td>
                        <td className="p-3.5 font-mono font-bold text-slate-700" dir="ltr">
                          {Number(tx.balanceAfter ?? 0).toFixed(2)}
                        </td>
                        <td className="p-3.5 text-slate-600">{tx.notes || tx.referenceId || "—"}</td>
                        <td className="p-3.5 text-slate-400 font-bold">
                          {tx.createdAt ? new Date(tx.createdAt).toLocaleString("ar-EG") : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* التبويب 2: الجرد والإقفال اليومي */}
      {activeTab === "CLOSING" && (
        <div className="space-y-5">
          {selectedSafe && (
            <form
              onSubmit={handleSafeClosing}
              className="bg-white p-6 rounded-3xl border border-slate-200/80 space-y-4 max-w-2xl"
            >
              <div className="flex items-center gap-2 text-[#0284c7]">
                <Lock className="w-5 h-5" />
                <h3 className="text-base font-black">اعتماد الجرد اليومي لـ: {selectedSafe.name}</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#f4f7f9] p-4 rounded-2xl">
                <div>
                  <span className="text-[11px] font-bold text-slate-500">الرصيد الدفتري المتوقع</span>
                  <p className="text-base font-black text-slate-800 font-mono mt-1" dir="ltr">
                    {Number(selectedSafe.currentBalance ?? 0).toFixed(2)} EGP
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">الجرد الفعلي بالدرج *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={actualBalance}
                    onChange={(e) => setActualBalance(e.target.value)}
                    placeholder="أدخل المبلغ المعدود..."
                    className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-mono font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">يوم الإقفال</label>
                  <input
                    type="date"
                    value={closingDay}
                    onChange={(e) => setClosingDay(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={closingLoading}
                className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-6 py-2.5 rounded-2xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4" />
                {closingLoading ? "جاري الاعتماد..." : "اعتماد وإقفال اليومية"}
              </button>
            </form>
          )}

          <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden">
            <table className="w-full text-right text-xs">
              <thead className="bg-[#f8fafc] border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-3.5">الخزينة</th>
                  <th className="p-3.5">تاريخ الإقفال</th>
                  <th className="p-3.5">المتوقع</th>
                  <th className="p-3.5">الفعلي</th>
                  <th className="p-3.5">الفرق (عجز / زيادة)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400 font-bold">
                      لا توجد سجلات إقفال سابقة
                    </td>
                  </tr>
                ) : (
                  closings.map((c: any) => {
                    const diff = Number(c.difference ?? 0);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80">
                        <td className="p-3.5 font-bold text-slate-800">{c.safe?.name || "خزينة"}</td>
                        <td className="p-3.5 font-mono text-slate-600">
                          {new Date(c.closingDate).toISOString().slice(0, 10)}
                        </td>
                        <td className="p-3.5 font-mono" dir="ltr">{Number(c.expectedBalance ?? 0).toFixed(2)}</td>
                        <td className="p-3.5 font-mono font-bold" dir="ltr">{Number(c.actualBalance ?? 0).toFixed(2)}</td>
                        <td className="p-3.5">
                          {Math.abs(diff) < 0.01 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" /> مطابق (0.00)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[11px]" dir="ltr">
                              <AlertTriangle className="w-3 h-3" /> {diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* التبويب 3: تقرير الواتساب */}
      {activeTab === "WHATSAPP" && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 space-y-4 max-w-xl">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900">ملخص الإغلاق اليومي للواتساب</h3>
            <button
              type="button"
              onClick={copyReport}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "تم النسخ!" : "نسخ التقرير"}
            </button>
          </div>
          <pre className="bg-[#f4f7f9] p-4 rounded-2xl text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-800 border border-slate-200">
            {whatsappSummary}
          </pre>
        </div>
      )}
    </div>
  );
}
