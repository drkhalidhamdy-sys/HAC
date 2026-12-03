import Link from "next/link";
import { prisma } from "@/lib/security";
import { ArrowRight, Award } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function PatientLoyaltyPage() {
  const [patients, invoices] = await Promise.all([
    (prisma as any).patient.findMany({ orderBy: { createdAt: "desc" } }),
    (prisma as any).invoice.findMany({ where: { status: "PAID" } }),
  ]);

  // احتساب 1 نقطة لكل 10 جنيهات مدفوعة تلقائياً
  const loyaltyRows = patients.map((p: any) => {
    const paidSum = invoices
      .filter((i: any) => i.patientId === p.id)
      .reduce((acc: number, i: any) => acc + Number(i.paidAmount || i.netAmount || 0), 0);
    const points = Math.floor(paidSum / 10);
    const tier = points >= 500 ? "بلاتيني (VIP)" : points >= 200 ? "ذهبي" : "فضي / أساسي";
    return { ...p, paidSum, points, tier };
  });

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/dashboard/patients" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى قسم المرضى
        </Link>
        <Link href="/dashboard/crm/loyalty-settings" className="text-xs font-bold bg-slate-800 text-white px-3.5 py-2 rounded-xl">
          إعدادات نقاط الولاء
        </Link>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Award className="w-6 h-6 text-amber-500" />
          برنامج نقاط الولاء للمرضى
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          يتم احتساب النقاط تلقائياً بناءً على إجمالي مدفوعات المريض بالمركز (1 نقطة لكل 10 ج.م)
        </p>

        <div className="mt-5 overflow-x-auto border rounded-xl">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b">
              <tr>
                <th className="p-3">المريض</th>
                <th className="p-3">الهاتف</th>
                <th className="p-3">إجمالي المدفوعات</th>
                <th className="p-3">رصيد النقاط</th>
                <th className="p-3">فئة العضوية</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loyaltyRows.map((row: any) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-800">{row.fullName || row.name}</td>
                  <td className="p-3 text-xs text-slate-500">{row.phone || "—"}</td>
                  <td className="p-3 text-xs font-bold">{row.paidSum.toLocaleString()} ج.م</td>
                  <td className="p-3 font-black text-amber-600">{row.points} نقطة</td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800">
                      {row.tier}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
