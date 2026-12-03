import { Megaphone, UserPlus, Share2, Award, Building } from 'lucide-react';

export default function CRMPage() {
  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Megaphone className="w-7 h-7 text-teal-600" />
          التسويق والمبيعات وخدمة العملاء (CRM)
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          إدارة العملاء المحتملين (Leads)، تتبع مصادر المرضى، نقاط الولاء، واتفاقيات الشركات
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <UserPlus className="w-6 h-6 text-teal-600" />
          <h3 className="font-bold text-slate-800 text-sm">العملاء المحتملون (Leads)</h3>
          <p className="text-xs text-slate-500">تسجيل الاستفسارات الهاتفية وتحويلها لملفات مرضى بنقرة واحدة.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <Share2 className="w-6 h-6 text-blue-600" />
          <h3 className="font-bold text-slate-800 text-sm">مصادر المرضى والحملات</h3>
          <p className="text-xs text-slate-500">قياس عائد إعلانات فيسبوك، جوجل، وترشيحات المرضى.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <Award className="w-6 h-6 text-amber-600" />
          <h3 className="font-bold text-slate-800 text-sm">برنامج نقاط الولاء</h3>
          <p className="text-xs text-slate-500">احتساب نقاط تلقائية للمرضى مع كل فاتورة مدفوعة.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <Building className="w-6 h-6 text-purple-600" />
          <h3 className="font-bold text-slate-800 text-sm">اتفاقيات الشركات والتأمين</h3>
          <p className="text-xs text-slate-500">قوائم أسعار ونسب تحمل خاصة للمؤسسات المتعاقدة.</p>
        </div>
      </div>
    </div>
  );
}