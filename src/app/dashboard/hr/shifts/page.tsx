'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, PlusCircle } from "lucide-react";

export default function HrShiftsPage() {
  const [shifts, setShifts] = useState([
    { id: "1", name: "الوردية الصباحية (Reception & Nursing)", time: "09:00 ص - 04:00 م", staff: "سارة أحمد، مريم خالد" },
    { id: "2", name: "الوردية المسائية (Evening Clinics)", time: "04:00 م - 11:00 م", staff: "محمود علي، نورهان طارق" },
  ]);
  const [name, setName] = useState("");
  const [time, setTime] = useState("09:00 ص - 05:00 م");
  const [staff, setStaff] = useState("");

  const addShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    setShifts([...shifts, { id: Date.now().toString(), name, time, staff: staff || "غير محدد" }]);
    setName("");
    setStaff("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <CalendarClock className="w-6 h-6 text-teal-600" />
          الورديات وجداول العمل
        </h1>

        <form onSubmit={addShift} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الوردية *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: وردية الطوارئ الليلية" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">مواعيد العمل</label>
            <input value={time} onChange={(e) => setTime(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">الموظفون المكلفون</label>
            <input value={staff} onChange={(e) => setStaff(e.target.value)} placeholder="أسماء الموظفين" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" />
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 h-[36px]">
            <PlusCircle className="w-4 h-4" /> إضافة وردية
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shifts.map((s) => (
            <div key={s.id} className="border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="font-bold text-slate-800 text-sm">{s.name}</div>
              <div className="text-xs font-bold text-teal-700 bg-teal-50 inline-block px-2.5 py-1 rounded-lg">{s.time}</div>
              <div className="text-xs text-slate-600">الفريق المكلف: <b>{s.staff}</b></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
