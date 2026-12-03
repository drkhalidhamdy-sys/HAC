import { FileBarChart2, FileSpreadsheet, Printer, Share } from 'lucide-react';

export default function ReportsPage() {
  const reportSections = [
    'تقارير الاستقبال والمواعيد',
    'تقارير المرضى والملف الطبي',
    'تقارير الأطباء والعمولات',
    'تقارير الحسابات والخزائن والمرتجعات',
    'تقارير المخزن والنواقص',
    'تقارير الأجهزة والصيانة والتراخيص',
  ];

  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <FileBarChart2 className="w-7 h-7 text-teal-600" />
          مركز التقارير وصانع التقارير المخصصة
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          تقارير تفصيلية لكل قسم من أقسام النظام الـ 15 + تقرير الواتساب اليومي + قوالب الطباعة
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {reportSections.map((title, idx) => (
          <div key={idx} className="bg-white p-5 rounded-xl border border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-teal-600" />
              <span className="font-bold text-slate-800 text-sm">{title}</span>
            </div>
            <div className="flex gap-1.5 text-slate-400">
              <Printer className="w-4 h-4" />
              <Share className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}