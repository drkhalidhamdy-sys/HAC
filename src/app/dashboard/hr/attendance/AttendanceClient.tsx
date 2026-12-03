'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, LogIn, LogOut } from "lucide-react";

export default function AttendanceClient({ users }: any) {
  const initialStaff = users.length > 0
    ? users.map((u: any) => ({ id: u.id, name: u.name || u.email, role: u.role || "موظف", checkIn: null as string | null, checkOut: null as string | null }))
    : [
        { id: "1", name: "سارة أحمد (الاستقبال)", role: "RECEPTIONIST", checkIn: "09:00 ص", checkOut: null },
        { id: "2", name: "محمود علي (الحسابات)", role: "ACCOUNTANT", checkIn: "09:12 ص", checkOut: null },
        { id: "3", name: "أ. مريم خالد (تمريض)", role: "NURSE", checkIn: null, checkOut: null },
      ];

  const [records, setRecords] = useState(initialStaff);

  const handleCheckIn = (id: string) => {
    const now = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    setRecords(records.map((r: any) => (r.id === id ? { ...r, checkIn: now } : r)));
  };

  const handleCheckOut = (id: string) => {
    const now = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
    setRecords(records.map((r: any) => (r.id === id ? { ...r, checkOut: now } : r)));
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/hr" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى الموارد البشرية (HR)
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="w-6 h-6 text-teal-600" />
            سجل الحضور والانصراف اليومي ({new Date().toLocaleDateString("ar-EG")})
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل حضور وانصراف الموظفين والورديات بضغطة واحدة
          </p>
        </div>

        <div className="border rounded-xl overflow-hidden">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b">
              <tr>
                <th className="p-3.5">الموظف</th>
                <th className="p-3.5">المسمى / الدور</th>
                <th className="p-3.5">وقت الحضور</th>
                <th className="p-3.5">وقت الانصراف</th>
                <th className="p-3.5">تسجيل الحركة</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {records.map((r: any) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="p-3.5 font-bold text-slate-800">{r.name}</td>
                  <td className="p-3.5 text-xs text-slate-500">{r.role}</td>
                  <td className="p-3.5 text-xs font-bold text-emerald-700">{r.checkIn || "لم يسجل بعد"}</td>
                  <td className="p-3.5 text-xs font-bold text-amber-700">{r.checkOut || "—"}</td>
                  <td className="p-3.5 flex gap-2">
                    {!r.checkIn && (
                      <button
                        onClick={() => handleCheckIn(r.id)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                      >
                        <LogIn className="w-3.5 h-3.5" /> تسجيل حضور
                      </button>
                    )}
                    {r.checkIn && !r.checkOut && (
                      <button
                        onClick={() => handleCheckOut(r.id)}
                        className="bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                      >
                        <LogOut className="w-3.5 h-3.5" /> تسجيل انصراف
                      </button>
                    )}
                    {r.checkIn && r.checkOut && (
                      <span className="text-xs font-bold text-slate-400">اكتملت الوردية</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
