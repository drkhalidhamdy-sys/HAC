"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, FilePlus2, Send } from "lucide-react";

export default function MyRequestsPage() {
  const [requests, setRequests] = useState([
    { id: "1", type: "طلب سلفة مالية", details: "سلفة بقيمة 1000 ج.م تخصم من الراتب", date: "2026-11-28", status: "قيد المراجعة" },
    { id: "2", type: "طلب إجازة اعتيادية", details: "يوم الخميس القادم", date: "2026-11-20", status: "معتمد" },
  ]);
  const [type, setType] = useState("طلب إجازة اعتيادية");
  const [details, setDetails] = useState("");

  const submitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!details.trim()) return;
    setRequests([{ id: Date.now().toString(), type, details, date: new Date().toLocaleDateString("ar-EG"), status: "قيد المراجعة" }, ...requests]);
    setDetails("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/workspace" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى مساحتي
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <FilePlus2 className="w-6 h-6 text-teal-600" />
          طلباتي الإدارية والمالية (إجازة / سلفة / إذن)
        </h1>

        <form onSubmit={submitRequest} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع الطلب</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold">
              <option value="طلب إجازة اعتيادية">طلب إجازة اعتيادية</option>
              <option value="طلب سلفة مالية">طلب سلفة مالية</option>
              <option value="طلب إذن انصراف / تأخير">طلب إذن انصراف / تأخير</option>
              <option value="طلب مستلزمات للعيادة">طلب مستلزمات للعيادة</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">تفاصيل الطلب والسبب *</label>
            <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="اكتب التاريخ أو المبلغ المطلوب والسبب..." className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px]">
            <Send className="w-3.5 h-3.5" /> إرسال الطلب
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {requests.map((r) => (
            <div key={r.id} className="p-4 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{r.type}</div>
                <div className="text-slate-500 mt-0.5">{r.details} • ({r.date})</div>
              </div>
              <span className={r.status === "معتمد" ? "px-3 py-1 rounded-full font-bold bg-emerald-50 text-emerald-700" : "px-3 py-1 rounded-full font-bold bg-amber-50 text-amber-800"}>
                {r.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
