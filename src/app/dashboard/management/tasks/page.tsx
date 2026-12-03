'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckSquare, PlusCircle, CheckCircle2 } from "lucide-react";

export default function ManagementTasksPage() {
  const [tasks, setTasks] = useState([
    { id: "1", title: "جرد مستلزمات عيادة الجلدية والليزر", assignee: "مسؤول المخزن", due: "اليوم 5:00 م", status: "PENDING", proof: "" },
    { id: "2", title: "تأكيد حجوزات مرضى الغد عبر الهاتف", assignee: "فريق الاستقبال", due: "اليوم 8:00 م", status: "DONE", proof: "تم الاتصال بجميع الـ 18 مريض وتأكيد الحضور" },
  ]);

  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("اليوم");

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !assignee) return;
    setTasks([{ id: Date.now().toString(), title, assignee, due, status: "PENDING", proof: "" }, ...tasks]);
    setTitle("");
    setAssignee("");
  };

  const completeWithProof = (id: string) => {
    const proof = prompt("أدخل ملاحظة أو رابط إثبات تنفيذ المهمة:");
    if (proof === null) return;
    setTasks(tasks.map((t) => (t.id === id ? { ...t, status: "DONE", proof: proof || "تم التنفيذ" } : t)));
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/management" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الإدارة
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <CheckSquare className="w-6 h-6 text-teal-600" />
          تكليف المهام الإدارية وإثبات التنفيذ
        </h1>

        <form onSubmit={addTask} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">المهمة المطلوبة *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="وصف المهمة المطلوب إنجازها..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الموظف / القسم المكلف *</label>
            <input
              type="text"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="اسم الموظف أو القسم"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <button
            type="submit"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]"
          >
            <PlusCircle className="w-4 h-4" /> إسناد المهمة
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {tasks.map((t) => (
            <div key={t.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{t.title}</div>
                <div className="text-slate-500 mt-0.5">
                  المكلف: <b>{t.assignee}</b> • الموعد: {t.due}
                </div>
                {t.proof && (
                  <div className="mt-1 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg inline-block font-bold">
                    ✓ إثبات التنفيذ: {t.proof}
                  </div>
                )}
              </div>
              {t.status === "PENDING" ? (
                <button
                  onClick={() => completeWithProof(t.id)}
                  className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> تسجيل إثبات التنفيذ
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
