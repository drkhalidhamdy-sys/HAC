"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckSquare, PlusCircle, CheckCircle2 } from "lucide-react";

export default function MyTasksPage() {
  const [tasks, setTasks] = useState([
    { id: "1", title: "مراجعة ملفات مرضى اليوم قبل بدء العيادات", priority: "عاجل", done: false, proof: "" },
    { id: "2", title: "تسليم تقرير عهدة الاستقبال للمحاسب", priority: "متوسط", done: true, proof: "تم التسليم والمطابقة" },
  ]);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("عاجل");

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setTasks([{ id: Date.now().toString(), title, priority, done: false, proof: "" }, ...tasks]);
    setTitle("");
  };

  const markDone = (id: string) => {
    const proof = prompt("أدخل ملاحظة أو إثبات تنفيذ المهمة:");
    if (proof === null) return;
    setTasks(tasks.map((t) => (t.id === id ? { ...t, done: true, proof: proof || "تم التنفيذ" } : t)));
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/workspace" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى مساحتي
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <CheckSquare className="w-6 h-6 text-teal-600" />
          مهامي الشخصية والمكلف بها
        </h1>

        <form onSubmit={addTask} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">عنوان المهمة *</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="أضف مهمة جديدة لقائمتك..." className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الأولوية</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold">
              <option value="عاجل">عاجل</option>
              <option value="متوسط">متوسط</option>
              <option value="عادي">عادي</option>
            </select>
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> إضافة مهمة
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {tasks.map((t) => (
            <div key={t.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{t.title}</div>
                <div className="text-slate-500 mt-0.5">الأولوية: <b>{t.priority}</b></div>
                {t.proof && <div className="mt-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded inline-block font-bold">✓ {t.proof}</div>}
              </div>
              {!t.done ? (
                <button onClick={() => markDone(t.id)} className="bg-slate-800 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> تأكيد التنفيذ
                </button>
              ) : (
                <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">مكتملة</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
