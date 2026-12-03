'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Megaphone, Send } from "lucide-react";

export default function AnnouncementsPage() {
  const [items, setItems] = useState([
    {
      id: "1",
      title: "تعميم بخصوص مواعيد إغلاق الخزينة اليومية",
      target: "جميع المستخدمين",
      body: "يرجى من جميع موظفي الاستقبال والحسابات مطابقة النقدية وإغلاق الوردية قبل الساعة 10:30 مساءً يومياً.",
      date: new Date().toLocaleDateString("ar-EG"),
    },
  ]);

  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("جميع المستخدمين");
  const [body, setBody] = useState("");

  const publish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !body) return;
    setItems([{ id: Date.now().toString(), title, target, body, date: new Date().toLocaleDateString("ar-EG") }, ...items]);
    setTitle("");
    setBody("");
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/management" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى الإدارة
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-teal-600" />
          التعميمات الإدارية
        </h1>

        <form onSubmit={publish} className="space-y-3 bg-slate-50 p-4 rounded-xl">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">عنوان التعميم *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="عنوان القرار أو التعميم الإداري"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">الفئة المستهدفة</label>
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-bold"
              >
                <option value="جميع المستخدمين">جميع المستخدمين</option>
                <option value="قسم الاستقبال">قسم الاستقبال</option>
                <option value="الأطباء والتمريض">الأطباء والتمريض</option>
                <option value="الحسابات والخزينة">الحسابات والخزينة</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">نص التعميم *</label>
            <textarea
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب تفاصيل التعميم الإداري..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
              required
            />
          </div>
          <button
            type="submit"
            className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> نشر التعميم الآن
          </button>
        </form>

        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="border border-slate-200 rounded-xl p-4 space-y-1.5">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-slate-800 text-sm">{item.title}</h3>
                <span className="text-[11px] bg-teal-50 text-teal-700 px-2.5 py-0.5 rounded-full font-bold">
                  {item.target}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{item.body}</p>
              <div className="text-[11px] text-slate-400">تاريخ النشر: {item.date}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
