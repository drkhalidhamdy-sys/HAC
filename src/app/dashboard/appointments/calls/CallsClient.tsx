'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, PhoneCall, PlusCircle, CalendarPlus } from "lucide-react";

interface CallRecord {
  id: string;
  callerName: string;
  phone: string;
  type: "INCOMING" | "OUTGOING" | "FOLLOWUP";
  inquiry: string;
  createdAt: string;
}

export default function CallsClient() {
  const [calls, setCalls] = useState<CallRecord[]>([
    {
      id: "1",
      callerName: "أحمد محمود",
      phone: "01012345678",
      type: "INCOMING",
      inquiry: "استفسار عن مواعيد عيادة الباطنة وسعر الكشف",
      createdAt: new Date().toLocaleTimeString("ar-EG"),
    },
  ]);

  const [callerName, setCallerName] = useState("");
  const [phone, setPhone] = useState("");
  const [type, setType] = useState<"INCOMING" | "OUTGOING" | "FOLLOWUP">("INCOMING");
  const [inquiry, setInquiry] = useState("");

  const addCall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!callerName || !phone) return;
    setCalls([
      {
        id: Date.now().toString(),
        callerName,
        phone,
        type,
        inquiry,
        createdAt: new Date().toLocaleTimeString("ar-EG"),
      },
      ...calls,
    ]);
    setCallerName("");
    setPhone("");
    setInquiry("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/appointments" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى الاستقبال والمواعيد
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <PhoneCall className="w-6 h-6 text-teal-600" />
          سجل المكالمات والاستفسارات
        </h1>

        <form onSubmit={addCall} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم المتصل *</label>
            <input
              type="text"
              value={callerName}
              onChange={(e) => setCallerName(e.target.value)}
              placeholder="الاسم الثلاثي"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف *</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نوع المكالمة</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            >
              <option value="INCOMING">استفسار وارد</option>
              <option value="OUTGOING">تأكيد حجز صادر</option>
              <option value="FOLLOWUP">متابعة ما بعد الكشف</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1">تفاصيل الاستفسار / الملاحظات</label>
            <input
              type="text"
              value={inquiry}
              onChange={(e) => setInquiry(e.target.value)}
              placeholder="التخصص المطلوب، الأسعار، نتيجة التواصل..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
            />
          </div>
          <button
            type="submit"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px]"
          >
            <PlusCircle className="w-4 h-4" /> تسجيل المكالمة
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {calls.map((c) => (
            <div key={c.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">
                  {c.callerName} <span className="text-teal-700 font-mono mr-2">({c.phone})</span>
                </div>
                <div className="text-slate-600 mt-1">{c.inquiry || "—"}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">الوقت: {c.createdAt}</div>
              </div>
              <Link
                href="/dashboard/appointments/booking"
                className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5"
              >
                <CalendarPlus className="w-3.5 h-3.5" /> تحويل لحجز موعد
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
