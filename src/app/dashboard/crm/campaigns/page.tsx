'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, HeartHandshake, Send } from "lucide-react";

export default function CrmCampaignsPage() {
  const [campaigns, setCampaigns] = useState([
    { id: "1", title: "تذكير بموعد المتابعة الدورية", channel: "WhatsApp تلقائي", sentCount: 142, status: "نشط" },
    { id: "2", title: "عرض الفحص الشامل لنهاية العام", channel: "SMS + WhatsApp", sentCount: 380, status: "مكتمل" },
  ]);
  const [title, setTitle] = useState("");
  const [channel, setChannel] = useState("WhatsApp تلقائي");

  const createCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;
    setCampaigns([{ id: Date.now().toString(), title, channel, sentCount: 0, status: "جاهز للإرسال" }, ...campaigns]);
    setTitle("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/crm" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى علاقات العملاء والولاء
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <HeartHandshake className="w-6 h-6 text-teal-600" />
          حملات التواصل وتذكير المرضى (CRM)
        </h1>

        <form onSubmit={createCampaign} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end bg-slate-50 p-4 rounded-xl">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الحملة أو الرسالة *</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: تهنئة وتذكير جلسة الليزر" className="w-full border rounded-xl px-3 py-2 text-xs bg-white" required />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">قناة الإرسال</label>
            <select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-xs bg-white font-bold">
              <option value="WhatsApp تلقائي">WhatsApp تلقائي</option>
              <option value="رسائل نصية SMS">رسائل نصية SMS</option>
            </select>
          </div>
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 h-[36px]">
            <Send className="w-3.5 h-3.5" /> إنشاء الحملة
          </button>
        </form>

        <div className="divide-y border rounded-xl">
          {campaigns.map((c) => (
            <div key={c.id} className="p-4 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-slate-800 text-sm">{c.title}</div>
                <div className="text-slate-500 mt-0.5">القناة: {c.channel} • المستفيدون: {c.sentCount} مريض</div>
              </div>
              <span className="px-3 py-1 rounded-full bg-teal-50 text-teal-700 font-bold">{c.status}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
