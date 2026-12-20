import { db } from "@/db/index.ts";
import { appointments } from "@/db/schema.ts";
import { desc } from "drizzle-orm";
import Link from "next/link";
import { Users, Clock, Stethoscope } from "lucide-react";

export const dynamic = "force-dynamic";

const WAITING_HALL_STATUSES = new Set(["ARRIVED", "WAITING", "CHECKED_IN"]);

function getStatusBadge(status: string | null | undefined) {
  const normalized = String(status || "").toUpperCase();
  switch (normalized) {
    case "ARRIVED":
    case "WAITING":
    case "CHECKED_IN":
      return {
        label: "في صالة الانتظار",
        className: "bg-amber-50 text-amber-800 border border-amber-200",
      };
    case "IN_PROGRESS":
      return {
        label: "داخل العيادة",
        className: "bg-teal-50 text-teal-800 border border-teal-200",
      };
    case "COMPLETED":
      return {
        label: "تم الكشف",
        className: "bg-emerald-50 text-emerald-800 border border-emerald-200",
      };
    case "CANCELLED":
      return {
        label: "ملغي",
        className: "bg-rose-50 text-rose-800 border border-rose-200",
      };
    case "NO_SHOW":
      return {
        label: "لم يحضر",
        className: "bg-slate-100 text-slate-600 border border-slate-200",
      };
    case "CONFIRMED":
      return {
        label: "مؤكد",
        className: "bg-blue-50 text-blue-800 border border-blue-200",
      };
    default:
      return {
        label: "مجدول",
        className: "bg-slate-100 text-slate-700 border border-slate-200",
      };
  }
}

export default async function WaitingListPage() {
  let aptList: any[] = [];

  try {
    aptList = await db.query.appointments.findMany({
      with: {
        patient: true,
        doctor: {
          with: {
            specialty: true,
          },
        },
        specialty: true,
      },
      orderBy: [desc(appointments.createdAt)],
      limit: 200,
    });
  } catch (error) {
    console.error("WaitingListPage query error:", error);
  }

  const todayIso = new Date().toISOString().split("T")[0];
  const todayList = aptList.filter((apt: any) => {
    const raw = apt.appointmentDate || apt.createdAt;
    if (!raw) return true;
    return new Date(raw).toISOString().split("T")[0] === todayIso;
  });

  const displayList = todayList.length > 0 ? todayList : aptList;

  // Patients currently waiting in the waiting hall to enter the doctor
  const waitingPatients = aptList.filter((apt: any) =>
    WAITING_HALL_STATUSES.has(String(apt.status || "").toUpperCase())
  );

  // Group waiting patients by specialty (only specialties with >= 1 waiting patient)
  const specialtyMap = new Map<string, { id: string; name: string; count: number }>();
  for (const apt of waitingPatients) {
    const specObj = apt.specialty || apt.doctor?.specialty;
    const specId = specObj?.id || apt.specialtyId || "general";
    const specName = specObj?.name || "عيادة عامة";
    const existing = specialtyMap.get(specId);
    if (existing) {
      existing.count += 1;
    } else {
      specialtyMap.set(specId, { id: specId, name: specName, count: 1 });
    }
  }

  const waitingBySpecialty = Array.from(specialtyMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.name.localeCompare(b.name, "ar");
  });

  return (
    <div className="p-6 w-full space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-teal-600 shrink-0" />
            قائمة الانتظار الحية (الاستقبال والعيادات)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة المرضى المتواجدين بالمركز وترتيب الدخول للعيادات لحظة بلحظة
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* البطاقة الرئيسية: إجمالي صالة الانتظار */}
        <div className="bg-white p-4 rounded-2xl border border-amber-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <div className="text-xs text-slate-600 font-bold">صالة الانتظار</div>
            <div className="text-2xl font-black text-amber-700 tabular-nums mt-1">
              {waitingPatients.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              إجمالي المنتظرين للدخول للطبيب
            </div>
          </div>
          <Clock className="w-8 h-8 shrink-0 text-amber-600 bg-amber-50 p-1.5 rounded-xl" />
        </div>

        {/* بطاقات تلقائية لكل تخصص له مرضى في صالة الانتظار */}
        {waitingBySpecialty.map((spec) => (
          <div
            key={spec.id}
            className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3 min-w-0 overflow-hidden"
          >
            <div className="min-w-0">
              <div className="text-xs text-slate-600 font-bold break-words">
                {spec.name}
              </div>
              <div className="text-2xl font-black text-teal-700 tabular-nums mt-1">
                {spec.count}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                منتظرون في صالة الانتظار
              </div>
            </div>
            <Stethoscope className="w-8 h-8 shrink-0 text-teal-600 bg-teal-50 p-1.5 rounded-xl" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b bg-slate-50 font-bold text-sm text-slate-800">
          المرضى بالقائمة ({displayList.length})
        </div>

        {displayList.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            لا يوجد مرضى في قائمة الانتظار حالياً.
          </div>
        ) : (
          <div className="divide-y">
            {displayList.map((apt: any, idx: number) => {
              const patientName = apt.patient?.fullName || apt.patient?.name || "مريض";
              const doctorName = apt.doctor?.fullName || apt.doctor?.name || "طبيب العيادة";
              const specialtyName = apt.specialty?.name || apt.doctor?.specialty?.name || "";
              const badge = getStatusBadge(apt.status);
              return (
                <div
                  key={apt.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 shrink-0 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-800">{patientName}</div>
                      <div className="text-xs text-slate-500">
                        د. {doctorName}
                        {specialtyName ? ` • ${specialtyName}` : ""}
                        {apt.timeSlot ? ` • ${apt.timeSlot}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${badge.className}`}>
                      {badge.label}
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

