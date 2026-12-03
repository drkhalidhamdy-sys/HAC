'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarOff, PlusCircle, CheckCircle2, XCircle } from "lucide-react";

export default function HrLeavesPage() {
  const [leaves, setLeaves] = useState([
    { id: "1", employee: "سارة أحمد (الاستقبال)", type: "إجازة اعتيادية", from: "2026-12-01", to: "2026-12-02", days: 2, status: "APPROVED" },
    { id: "2", employee: "محمود علي (الحسابات)", type: "إذن انصراف مبكر", from: "2026-11-30", to: "2026-11-30", days: 1, status: "PENDING" },
  ]);

  const [employee, setEmployee] = useState("");
  const [type, setType] = useState("إجازة اعتيادية");
  const [from, setFrom] = useState("2026-12-05");
  const [to, setTo] = useState("2026-12-05");
  const [days, setDays] = useState("1");

  const addLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setLeaves([{ id: Date.now().toString(), employee, type, from, to, days: Number(days || 1), status: "PENDING" }, ...leaves]);
    setEmployee("");
  };

  const setStatus = (id: string, status: "APPROVED" | "REJECTED") => {
    setLeaves(leaves.map((l) => (l.id === id ? { ...l, status } : l)));
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <CalendarOff className="w-6 h-6 text-teal-600" />
          إدارة الإجازات والأذونات
        </h1>

        <form onSubmit={addLeave} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الموظف *</label>
            <input value={employee} onChange={(e) => setEmployee(e.target.value)} placeholder="اسم الموظف" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع الإجازة / الإذن</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold">
              <option value="إجازة اعتيادية">إجازة اعتيادية</option>
              <option value="إجازة مرضية">إجازة مرضية</option>
              <option value="إجازة عارضة">إجازة عارضة</option>
              <option value="إذن تأخير / انصراف">إذن تأخير / انصراف</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">من تاريخ</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">عدد الأيام</label>
            <input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold" />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> تسجيل الطلب
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {leaves.map((l) => (
            <div key={l.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{l.employee} — <span className="text-teal-700">{l.type}</span></div>
                <div className="text-slate-500 mt-0.5">التاريخ: {l.from} • المدة: {l.days} يوم</div>
              </div>
              <div className="flex items-center gap-2">
                {l.status === "PENDING" ? (
                  <>
                    <button onClick={() => setStatus(l.id, "APPROVED")} className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> اعتماد
                    </button>
                    <button onClick={() => setStatus(l.id, "REJECTED")} className="bg-rose-600 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </>
                ) : (
                  <span className={`px-3 py-1 rounded-full font-bold ${l.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                    {l.status === "APPROVED" ? "معتمدة" : "مرفوضة"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
