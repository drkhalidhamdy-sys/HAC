import { prisma } from '@/lib/security';
import { TrendingUp, Landmark, PieChart, Layers } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function FinancePage() {
  const safes: any[] = await prisma.safe.findMany();
  const totalLiquidity = safes.reduce(
    (sum, s) => sum + Number(s.currentBalance ?? s.balance ?? 0),
    0
  );

  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <TrendingUp className="w-7 h-7 text-teal-600" />
          المالية والتحليل والأصول الثابتة
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          أرصدة الخزائن والحسابات البنكية، القوائم المالية، سجل الأصول الثابتة، وتحليل ربحية التخصصات
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Landmark className="w-4 h-4 text-teal-600" /> إجمالي السيولة بالخزائن
          </div>
          <div className="text-2xl font-bold text-slate-800 mt-2 font-mono">
            {totalLiquidity.toFixed(2)} ج.م
          </div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <PieChart className="w-4 h-4 text-blue-600" /> عدد الخزائن النشطة
          </div>
          <div className="text-2xl font-bold text-slate-800 mt-2">{safes.length}</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Layers className="w-4 h-4 text-purple-600" /> الأصول الثابتة والإهلاك
          </div>
          <div className="text-sm font-bold text-slate-700 mt-3">مربوط بسجل الأجهزة الطبية</div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">اسم الخزينة / الحساب</th>
              <th className="p-4">الحالة</th>
              <th className="p-4">الرصيد الحالي</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {safes.map((safe) => (
              <tr key={safe.id} className="hover:bg-slate-50">
                <td className="p-4 font-bold text-slate-800">{safe.name}</td>
                <td className="p-4 text-slate-600">{safe.isClosed ? 'مغلقة' : 'نشطة'}</td>
                <td className="p-4 font-mono font-bold text-teal-700">
                  {Number(safe.currentBalance ?? safe.balance ?? 0).toFixed(2)} ج.م
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}