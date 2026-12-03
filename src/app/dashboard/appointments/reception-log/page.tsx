import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { ClipboardList, PlusCircle, Calendar } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ReceptionLogPage() {
  let appointments: any[] = [];
  let doctors: any[] = [];

  // التحقق الديناميكي من الحقول والعلاقات المتاحة في موديل Appointment
  const aptModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "Appointment");
  const fieldNames = aptModel?.fields.map((f) => f.name) || [];

  const includeObj: any = {};
  if (fieldNames.includes("patient")) includeObj.patient = true;
  if (fieldNames.includes("doctor")) includeObj.doctor = true;
  if (fieldNames.includes("service")) includeObj.service = true;

  const orderByObj: any = fieldNames.includes("createdAt")
    ? { createdAt: "desc" }
    : fieldNames.includes("date")
    ? { date: "desc" }
    : fieldNames.includes("appointmentDate")
    ? { appointmentDate: "desc" }
    : undefined;

  try {
    appointments = await (prisma as any).appointment.findMany({
      ...(Object.keys(includeObj).length > 0 ? { include: includeObj } : {}),
      ...(orderByObj ? { orderBy: orderByObj } : {}),
      take: 100,
    });
  } catch {
    try {
      appointments = await (prisma as any).appointment.findMany({ take: 100 });
    } catch {}
  }

  try {
    doctors = await (prisma as any).user.findMany({ where: { role: "DOCTOR" } });
  } catch {}

  const serializedApts = JSON.parse(JSON.stringify(appointments));
  const serializedDocs = JSON.parse(JSON.stringify(doctors));

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-teal-600" />
            سجل الاستقبال وحركة المواعيد
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة سجل المواعيد اليومية، حالات الحضور، والجدول الزمني للعيادات
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/appointments/booking?view=calendar"
            className="text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl flex items-center gap-1.5"
          >
            <Calendar className="w-4 h-4" />
            التقويم الكامل
          </Link>
          <Link
            href="/dashboard/appointments/booking"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            + حجز موعد جديد
          </Link>
        </div>
      </div>

      {/* جدول سجل الاستقبال */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b bg-slate-50 font-bold text-sm text-slate-800">
          سجل الحجوزات المسجلة ({serializedApts.length})
        </div>

        {serializedApts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            لا توجد مواعيد مسجلة في سجل الاستقبال حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b">
                <tr>
                  <th className="p-3.5">المريض</th>
                  <th className="p-3.5">الطبيب</th>
                  <th className="p-3.5">التاريخ / الوقت</th>
                  <th className="p-3.5">الحالة</th>
                  <th className="p-3.5">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {serializedApts.map((apt: any) => {
                  const rawDate = apt.date || apt.appointmentDate || apt.createdAt;
                  const formattedDate = rawDate
                    ? new Date(rawDate).toLocaleDateString("ar-EG")
                    : "-";
                  return (
                    <tr key={apt.id} className="hover:bg-slate-50">
                      <td className="p-3.5 text-xs font-bold text-slate-800">
                        {apt.patient?.name || apt.patient?.fullName || apt.patientName || "مريض"}
                      </td>
                      <td className="p-3.5 text-xs text-slate-700">
                        د. {apt.doctor?.name || apt.doctor?.fullName || apt.doctorName || "غير محدد"}
                      </td>
                      <td className="p-3.5 text-xs font-mono text-slate-600">
                        {formattedDate} {apt.time || apt.startTime || ""}
                      </td>
                      <td className="p-3.5 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full font-bold bg-teal-50 text-teal-700">
                          {apt.status || "مجدول"}
                        </span>
                      </td>
                      <td className="p-3.5 text-xs text-slate-500">{apt.notes || "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
