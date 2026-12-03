import { Briefcase, CheckSquare, Clock, Bell } from 'lucide-react';

export default function WorkspacePage() {
  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Briefcase className="w-7 h-7 text-teal-600" />
          مساحتي (My Workspace)
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          المهام اليومية وإثبات التنفيذ، سجل الحضور والانصراف، الإشعارات، وطلبات الإجازة والسلف
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <CheckSquare className="w-5 h-5 text-teal-600" /> المهام اليومية
          </div>
          <p className="text-xs text-slate-500">لا توجد مهام معلقة حالياً. تظهر هنا مهام متابعة المرضى وتجديد التراخيص تلقائياً.</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <Clock className="w-5 h-5 text-blue-600" /> الحضور والانصراف
          </div>
          <p className="text-xs text-slate-500">مرتبط بسجل جهاز البصمة ومسيرات الرواتب في الموارد البشرية.</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <Bell className="w-5 h-5 text-amber-600" /> التنبيهات والإشعارات
          </div>
          <p className="text-xs text-slate-500">تنبيهات نواقص المخزن، مواعيد الصيانة، والتراخيص الحكومية.</p>
        </div>
      </div>
    </div>
  );
}