import { prisma } from '@/lib/security';
import { Settings, ShieldAlert, Trash2, Building } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const logs = await prisma.auditLog.findMany({
    take: 15,
    orderBy: { createdAt: 'desc' },
    include: { user: true },
  });

  return (
    <div className="p-6 w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Settings className="w-7 h-7 text-teal-600" />
          الإعدادات والإدارة وسجل التدقيق (Audit & Governance)
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          ملف المركز، المستخدمون والصلاحيات (RBAC)، سجل التدقيق غير القابل للتعديل، وسجل الحذف
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
            <Building className="w-4 h-4 text-teal-600" /> ملف المركز والترقيم
          </div>
          <p className="text-xs text-slate-500">إعدادات اسم المركز، العملة، الضريبة، وترويسة الطباعة.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
            <ShieldAlert className="w-4 h-4 text-amber-600" /> سجل التدقيق (Audit Log)
          </div>
          <p className="text-xs text-slate-500">توثيق إلزامي لكل عملية إنشاء أو تعديل مالي وإداري.</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-1">
          <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
            <Trash2 className="w-4 h-4 text-rose-600" /> سجل الحذف (Recycle Bin)
          </div>
          <p className="text-xs text-slate-500">مراجعة السجلات المحذوفة ومن قام بحذفها لصلاحية المدير فقط.</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
        <div className="p-4 border-b border-slate-100 font-bold text-slate-800 text-sm">
          آخر الحركات المسجلة في سجل الرقابة (Audit Trail)
        </div>
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
            <tr>
              <th className="p-3">التوقيت</th>
              <th className="p-3">المستخدم</th>
              <th className="p-3">الإجراء</th>
              <th className="p-3">الجدول / الكيان</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-slate-400">
                  لا توجد سجلات رقابة بعد.
                </td>
              </tr>
            ) : (
              logs.map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="p-3 text-slate-500">
                    {new Date(log.createdAt).toLocaleString('ar-EG')}
                  </td>
                  <td className="p-3 font-medium text-slate-800">
                    {log.user?.name || log.user?.email || 'النظام'}
                  </td>
                  <td className="p-3 font-mono text-teal-700 font-bold">{log.action}</td>
                  <td className="p-3 text-slate-600">{log.entity}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}