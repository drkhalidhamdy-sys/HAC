import { prisma } from '@/lib/security';
import { Landmark, FileCheck2, Flame, Trash2, ReceiptText } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function GovernmentPage() {
  let licenses: any[] = [];
  try {
    licenses = await (prisma as any).governmentLicense.findMany({
      orderBy: { expiryDate: 'asc' },
    });
  } catch {
    licenses = [];
  }

  const categories = [
    { title: 'تراخيص المنشأة والأطباء', icon: FileCheck2, desc: 'العلاج الحر، نقابة الأطباء، مزاولة المهنة' },
    { title: 'الضرائب والتأمينات الاجتماعية', icon: ReceiptText, desc: 'الملف الضريبي، القيمة المضافة، وتأمينات الموظفين' },
    { title: 'النفايات الطبية الخطرة', icon: Trash2, desc: 'عقد المحرقة وسجل تسليم النفايات الدوري' },
    { title: 'الحماية المدنية واللوحات الإعلانية', icon: Flame, desc: 'تراخيص الدفاع المدني وإعلانات الواجهة' },
  ];

  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Landmark className="w-7 h-7 text-teal-600" />
          المصالح الحكومية والتراخيص والامتثال
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          متابعة صلاحية التراخيص الطبية، الضرائب والتأمينات، عقود النفايات الطبية، وتنبيهات التجديد
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {categories.map((cat, idx) => {
          const Icon = cat.icon;
          return (
            <div key={idx} className="bg-white p-5 rounded-xl border border-slate-200 space-y-2">
              <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm">{cat.title}</h3>
              <p className="text-xs text-slate-500">{cat.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">الجهة / الترخيص</th>
              <th className="p-4">رقم الترخيص</th>
              <th className="p-4">تاريخ الانتهاء</th>
              <th className="p-4">حالة الامتثال</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {licenses.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-slate-400">
                  لا توجد تراخيص مسجلة بعد. السجل جاهز لإضافة التراخيص وتفعيل تنبيهات التجديد التلقائية.
                </td>
              </tr>
            ) : (
              licenses.map((lic) => (
                <tr key={lic.id} className="hover:bg-slate-50">
                  <td className="p-4 font-bold text-slate-800">{lic.title}</td>
                  <td className="p-4 font-mono text-xs text-slate-500">{lic.licenseNumber || '-'}</td>
                  <td className="p-4 text-slate-600">
                    {lic.expiryDate ? new Date(lic.expiryDate).toLocaleDateString('ar-EG') : '-'}
                  </td>
                  <td className="p-4">
                    <span className="px-2.5 py-1 rounded-full text-xs bg-emerald-50 text-emerald-700 font-medium">
                      ساري
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}