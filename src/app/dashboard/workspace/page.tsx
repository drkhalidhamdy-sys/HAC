"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Clock,
  CheckSquare,
  Megaphone,
  FilePlus2,
  StickyNote,
  LogIn,
  LogOut,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";

export default function WorkspaceHubPage() {
  const [checkedInAt, setCheckedInAt] = useState<string | null>(null);
  const [checkedOutAt, setCheckedOutAt] = useState<string | null>(null);

  const [myTasks, setMyTasks] = useState([
    { id: "1", title: "مراجعة مواعيد مرضى الفترة المسائية وتأكيد الحضور", done: false, proof: "" },
    { id: "2", title: "تجهيز كشف حساب الوردية قبل التسليم", done: false, proof: "" },
  ]);

  const handleCheckIn = () => {
    setCheckedInAt(new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }));
  };

  const handleCheckOut = () => {
    setCheckedOutAt(new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }));
  };

  const completeTask = (id: string) => {
    const proof = prompt("أدخل ملاحظة إثبات تنفيذ المهمة:");
    if (proof === null) return;
    setMyTasks(myTasks.map((t) => (t.id === id ? { ...t, done: true, proof: proof || "تم التنفيذ" } : t)));
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-teal-600" />
            مساحتي الشخصية (My Workspace)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            بوابتك اليومية لتسجيل الحضور، إنجاز المهام المكلف بها، متابعة التعميمات، وتقديم الطلبات الإدارية
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
          <div className="text-xs">
            <div className="text-slate-500">حالة الوردية اليوم:</div>
            <div className="font-bold text-slate-800">
              {checkedInAt ? "حضور: " + checkedInAt : "لم يتم تسجيل الحضور بعد"}
              {checkedOutAt ? " • انصراف: " + checkedOutAt : ""}
            </div>
          </div>
          {!checkedInAt && (
            <button
              onClick={handleCheckIn}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <LogIn className="w-4 h-4" /> تسجيل حضور الآن
            </button>
          )}
          {checkedInAt && !checkedOutAt && (
            <button
              onClick={handleCheckOut}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" /> تسجيل انصراف
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/dashboard/workspace/my-tasks" className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-teal-500 transition space-y-2">
          <CheckSquare className="w-6 h-6 text-teal-600" />
          <div className="font-bold text-slate-800 text-sm">مهامي وإثبات التنفيذ</div>
          <p className="text-xs text-slate-500">عرض المهام المسندة إليك وإرفاق ما يثبت إنجازها</p>
          <div className="text-xs font-bold text-teal-700 flex items-center gap-1 pt-1">فتح <ArrowLeft className="w-3.5 h-3.5" /></div>
        </Link>

        <Link href="/dashboard/workspace/my-requests" className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-teal-500 transition space-y-2">
          <FilePlus2 className="w-6 h-6 text-amber-600" />
          <div className="font-bold text-slate-800 text-sm">طلباتي (إجازة / سلفة / إذن)</div>
          <p className="text-xs text-slate-500">تقديم طلب إجازة أو سلفة مالية ومتابعة حالة الموافقة</p>
          <div className="text-xs font-bold text-teal-700 flex items-center gap-1 pt-1">فتح <ArrowLeft className="w-3.5 h-3.5" /></div>
        </Link>

        <Link href="/dashboard/management/announcements" className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-teal-500 transition space-y-2">
          <Megaphone className="w-6 h-6 text-rose-600" />
          <div className="font-bold text-slate-800 text-sm">التعميمات الإدارية</div>
          <p className="text-xs text-slate-500">الاطلاع على أحدث القرارات والتعليمات الصادرة من الإدارة</p>
          <div className="text-xs font-bold text-teal-700 flex items-center gap-1 pt-1">فتح <ArrowLeft className="w-3.5 h-3.5" /></div>
        </Link>

        <Link href="/dashboard/workspace/notes" className="bg-white p-5 rounded-2xl border border-slate-200 hover:border-teal-500 transition space-y-2">
          <StickyNote className="w-6 h-6 text-indigo-600" />
          <div className="font-bold text-slate-800 text-sm">مفكرتي وملاحظاتي</div>
          <p className="text-xs text-slate-500">مساحة خاصة لتدوين الملاحظات السريعة أثناء العمل</p>
          <div className="text-xs font-bold text-teal-700 flex items-center gap-1 pt-1">فتح <ArrowLeft className="w-3.5 h-3.5" /></div>
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-800 text-base flex items-center gap-2">
            <Clock className="w-5 h-5 text-teal-600" />
            مهامي العاجلة لليوم
          </h2>
          <Link href="/dashboard/workspace/my-tasks" className="text-xs font-bold text-teal-700 hover:underline">
            عرض كل المهام +
          </Link>
        </div>

        <div className="divide-y border rounded-xl">
          {myTasks.map((t) => (
            <div key={t.id} className="p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
              <div>
                <div className={t.done ? "font-bold text-sm line-through text-slate-400" : "font-bold text-sm text-slate-800"}>
                  {t.title}
                </div>
                {t.proof && (
                  <div className="mt-1 text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded inline-block font-bold">
                    ✓ إثبات التنفيذ: {t.proof}
                  </div>
                )}
              </div>
              {!t.done ? (
                <button
                  onClick={() => completeTask(t.id)}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-3.5 py-2 rounded-xl font-bold flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> إتمام وإرفاق إثبات
                </button>
              ) : (
                <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">تم الإنجاز</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
