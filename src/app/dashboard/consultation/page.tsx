import { prisma } from "@/lib/security";
import Link from "next/link";
import ConsultationClient from "./ConsultationClient";
import { Stethoscope, Calendar, User, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ConsultationPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;

  if (id) {
    const appointment = await prisma.appointment.findUnique({
      where: { id },
      include: { patient: true, doctor: true },
    });

    if (appointment) {
      const [existingConsultation, previousConsultations, services] = await Promise.all([
        prisma.consultation.findUnique({ where: { appointmentId: id } }),
        prisma.consultation.findMany({
          where: { patientId: appointment.patientId, NOT: { appointmentId: id } },
          orderBy: { createdAt: "desc" },
        }),
        prisma.service.findMany({ take: 20 }),
      ]);

      return (
        <ConsultationClient
          appointment={JSON.parse(JSON.stringify(appointment))}
          patient={JSON.parse(JSON.stringify(appointment.patient))}
          doctor={JSON.parse(JSON.stringify(appointment.doctor))}
          existingConsultation={JSON.parse(JSON.stringify(existingConsultation))}
          previousConsultations={JSON.parse(JSON.stringify(previousConsultations))}
          services={JSON.parse(JSON.stringify(services))}
        />
      );
    }
  }

  const appointments = await prisma.appointment.findMany({
    include: { patient: true, doctor: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Stethoscope className="w-7 h-7 text-teal-600" />
            عيادة الطبيب والروشتة الإلكترونية (EMR)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            اختر المريض من قائمة المواعيد لفتح ملفه الطبي، تسجيل التشخيص، وطباعة الروشتة
          </p>
        </div>
        <Link
          href="/dashboard/appointments"
          className="bg-slate-800 text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          + حجز موعد جديد
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {appointments.length === 0 ? (
          <div className="p-10 text-center text-slate-500 space-y-3">
            <Calendar className="w-10 h-10 mx-auto text-slate-300" />
            <p>لا توجد مواعيد مسجلة حالياً لبدء الكشف.</p>
            <Link href="/dashboard/appointments" className="text-teal-600 font-bold underline text-sm">
              انتقل إلى الاستقبال والمواعيد لحجز أول موعد
            </Link>
          </div>
        ) : (
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-slate-600 border-b">
              <tr>
                <th className="p-4">المريض</th>
                <th className="p-4">الطبيب المعالج</th>
                <th className="p-4">الحالة</th>
                <th className="p-4">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {appointments.map((app: any) => (
                <tr key={app.id} className="hover:bg-slate-50">
                  <td className="p-4 font-bold text-slate-800 flex items-center gap-2">
                    <User className="w-4 h-4 text-teal-600" />
                    {app.patient?.fullName || app.patient?.name || "مريض"}
                  </td>
                  <td className="p-4 text-slate-600">{app.doctor?.name || "-"}</td>
                  <td className="p-4">
                    <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-teal-50 text-teal-700">
                      {app.status}
                    </span>
                  </td>
                  <td className="p-4">
                    <Link
                      href={`/dashboard/consultation?id=${app.id}`}
                      className="bg-teal-600 hover:bg-teal-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1"
                    >
                      🩺 فتح شاشة الكشف والروشتة <ArrowLeft className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
