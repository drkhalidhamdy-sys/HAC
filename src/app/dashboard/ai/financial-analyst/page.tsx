import { Bot, Sparkles, TrendingUp, Stethoscope, MessageSquare } from 'lucide-react';

export default function AICopilotPage() {
  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Bot className="w-7 h-7 text-teal-600" />
          المساعد الذكي للمركز الطبي (AI Copilot)
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          المحلل المالي الذكي، مساعد الطبيب داخل غرفة الكشف، وتوقعات الذروة والمواعيد
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <TrendingUp className="w-6 h-6 text-teal-600" />
          <h3 className="font-bold text-slate-800 text-sm">المحلل المالي الذكي</h3>
          <p className="text-xs text-slate-500">تحليل الإيرادات والمصروفات واكتشاف التخصصات الأعلى ربحية.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <Stethoscope className="w-6 h-6 text-blue-600" />
          <h3 className="font-bold text-slate-800 text-sm">مساعد الطبيب السريري</h3>
          <p className="text-xs text-slate-500">اقتراح قوالب الروشتات وتنبيهات التداخلات الدوائية.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <MessageSquare className="w-6 h-6 text-emerald-600" />
          <h3 className="font-bold text-slate-800 text-sm">أتمتة رسائل الواتساب</h3>
          <p className="text-xs text-slate-500">تذكير المرضى بالمواعيد وإرسال التقرير اليومي لإدارة المركز.</p>
        </div>
      </div>

      <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-5 flex items-center gap-3">
        <Sparkles className="w-6 h-6 text-teal-600 shrink-0" />
        <div className="text-sm text-slate-700">
          وحدة المساعد الذكي جاهزة للربط مع مفتاح API الخاص بالمركز لتشغيل المحادثة التحليلية الفورية.
        </div>
      </div>
    </div>
  );
}