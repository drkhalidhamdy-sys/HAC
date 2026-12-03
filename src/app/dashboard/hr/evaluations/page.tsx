'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, PlusCircle } from "lucide-react";

export default function HrEvaluationsPage() {
  const [items, setItems] = useState([
    { id: "1", employee: "سارة أحمد (الاستقبال)", score: "95%", notes: "التزام ممتاز بالمواعيد وسرعة التعامل مع المرضى", month: "نوفمبر 2026" },
    { id: "2", employee: "محمود علي (الحسابات)", score: "92%", notes: "دقة عالية في مطابقة الخزائن والإغلاق اليومي", month: "نوفمبر 2026" },
  ]);
  const [employee, setEmployee] = useState("");
  const [score, setScore] = useState("90%");
  const [notes, setNotes] = useState("");

  const addEval = (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setItems([{ id: Date.now().toString(), employee, score, notes, month: "نوفمبر 2026" }, ...items]);
    setEmployee("");
    setNotes("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Award className="w-6 h-6 text-amber-500" />
          تقييم الأداء والانضباط الوظيفي
        </h1>

        <form onSubmit={addEval} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الموظف *</label>
            <input value={employee} onChange={(e) => setEmployee(e.target.value)} placeholder="اسم الموظف" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نسبة التقييم</label>
            <input value={score} onChange={(e) => setScore(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات الإدارة</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات التقييم" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> حفظ التقييم
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {items.map((item) => (
            <div key={item.id} className="p-4 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{item.employee}</div>
                <div className="text-slate-500 mt-0.5">{item.notes || "—"} • ({item.month})</div>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 font-black text-sm">{item.score}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
