import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { Users, Clock, CheckCircle2, PlusCircle, Calendar } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function WaitingListPage() {
  let appointments: any[] = [];
  let doctors: any[] = [];

  const aptModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "Appointment");
  const fieldNames = aptModel?.fields.map((f) => f.name) || [];

  const includeObj: any = {};
  if (fieldNames.includes("patient")) includeObj.patient = true;
  if (fieldNames.includes("doctor")) includeObj.doctor = true;
  if (fieldNames.includes("service")) includeObj.service = true;

  const orderByObj: any = fieldNames.includes("createdAt")
    ? { createdAt: "desc" }
    : fieldNames.includes("appointmentDate")
    ? { appointmentDate: "desc" }
    : fieldNames.includes("date")
    ? { date: "desc" }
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

  const todayIso = new Date().toISOString().split("T")[0];
  const todayList = appointments.filter((apt: any) => {
    const raw = apt.date || apt.appointmentDate || apt.createdAt;
    if (!raw) return true;
    return new Date(raw).toISOString().split("T")[0] === todayIso;
  });

  const displayList = todayList.length > 0 ? todayList : appointments;

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-teal-600" />
            قائمة الانتظار الحية (الاستقبال والعيادات)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة المرضى المتواجدين بالمركز وترتيب الدخول للعيادات لحظة بلحظة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/appointments/calendar"
            className="text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 rounded-xl flex items-center gap-1.5"
          >
            <Calendar className="w-4 h-4" />
            عرض التقويم
          </Link>
          <Link
            href="/dashboard/appointments/booking"
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4" />
            + إضافة لقائمة الانتظار
          </Link>
        </div>
      </div>

      {/* إحصائيات سريعة */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold">إجمالي الحالات بالقائمة</div>
            <div className="text-2xl font-black text-slate-800 mt-1">{displayList.length}</div>
          </div>
          <Clock className="w-8 h-8 text-amber-500 bg-amber-50 p-1.5 rounded-xl" />
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold">الأطباء المناوبون</div>
            <div className="text-2xl font-black text-teal-700 mt-1">{doctors.length}</div>
          </div>
          <Users className="w-8 h-8 text-teal-600 bg-teal-50 p-1.5 rounded-xl" />
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 font-bold">تم الكشف اليوم</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              {displayList.filter((a: any) => a.status === "COMPLETED").length}
            </div>
          </div>
          <CheckCircle2 className="w-8 h-8 text-emerald-600 bg-emerald-50 p-1.5 rounded-xl" />
        </div>
      </div>

      {/* بطاقات الانتظار */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b bg-slate-50 font-bold text-sm text-slate-800">
          المرضى في الانتظار ({displayList.length})
        </div>

        {displayList.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            لا يوجد مرضى في قائمة الانتظار حالياً. اضغط على «+ إضافة لقائمة الانتظار» لتسجيل حضور مريض.
          </div>
        ) : (
          <div className="divide-y">
            {displayList.map((apt: any, idx: number) => {
              const patientName =
                apt.patient?.name || apt.patient?.fullName || apt.patientName || "مريض";
              const doctorName =
                apt.doctor?.name || apt.doctor?.fullName || apt.doctorName || "طبيب العيادة";
              return (
                <div
                  key={apt.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="font-bold text-sm text-slate-800">{patientName}</div>
                      <div className="text-xs text-slate-500">
                        د. {doctorName} {apt.time || apt.startTime ? `• ${apt.time || apt.startTime}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      {apt.status === "COMPLETED"
                        ? "تم الكشف"
                        : apt.status === "IN_PROGRESS"
                        ? "داخل العيادة"
                        : "في الانتظار"}
                    </span>
                    {apt.patientId && (
                      <Link
                        href={`/dashboard/emr/${apt.patientId}`}
                        className="text-xs font-bold bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-1.5 rounded-xl"
                      >
                        فتح الملف الطبي (EMR)
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
