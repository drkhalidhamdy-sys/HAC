'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { updateAppointmentStatusAction } from "./actions";
import { ArrowRight, Clock, UserCheck, Stethoscope, CheckCircle2, Phone } from "lucide-react";

const STATUS_META: Record<string, { label: string; badge: string }> = {
  SCHEDULED: { label: "محجوز (لم يصل بعد)", badge: "bg-slate-100 text-slate-700" },
  CONFIRMED: { label: "مؤكد", badge: "bg-blue-50 text-blue-700" },
  ARRIVED: { label: "وصل (في الانتظار)", badge: "bg-amber-100 text-amber-800" },
  WAITING: { label: "في الانتظار", badge: "bg-amber-100 text-amber-800" },
  IN_PROGRESS: { label: "داخل العيادة الآن", badge: "bg-teal-100 text-teal-800" },
  COMPLETED: { label: "تم الكشف", badge: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "ملغي", badge: "bg-rose-100 text-rose-700" },
};

export default function WaitingListClient({ appointments, doctors }: any) {
  const router = useRouter();
  const [selectedDoctor, setSelectedDoctor] = useState("ALL");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filtered = appointments.filter((a: any) =>
    selectedDoctor === "ALL" ? true : a.doctorId === selectedDoctor
  );

  const waitingCount = filtered.filter((a: any) => ["ARRIVED", "WAITING"].includes(a.status)).length;
  const inProgressCount = filtered.filter((a: any) => a.status === "IN_PROGRESS").length;
  const scheduledCount = filtered.filter((a: any) => ["SCHEDULED", "CONFIRMED"].includes(a.status)).length;

  const changeStatus = async (id: string, status: string) => {
    setUpdatingId(id);
    try {
      await updateAppointmentStatusAction(id, status);
      router.refresh();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/dashboard/appointments" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى الاستقبال والمواعيد
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/appointments/reception-log" className="text-xs font-bold bg-white border border-slate-200 px-3.5 py-2 rounded-xl text-slate-700">
            دفتر الاستقبال اليومي
          </Link>
          <Link href="/dashboard/appointments/booking" className="text-xs font-bold bg-teal-600 text-white px-3.5 py-2 rounded-xl">
            + حجز موعد جديد
          </Link>
        </div>
      </div>

      {/* العنوان وفلتر العيادات */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="w-6 h-6 text-teal-600" />
            قائمة الانتظار والوصول الحية (اليوم)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تتبع وصول المرضى وتنظيم أولوية الدخول للعيادات لحظة بلحظة
          </p>
        </div>

        <select
          value={selectedDoctor}
          onChange={(e) => setSelectedDoctor(e.target.value)}
          className="border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700"
        >
          <option value="ALL">جميع العيادات والأطباء</option>
          {doctors.map((d: any) => (
            <option key={d.id} value={d.id}>عيادة د. {d.name}</option>
          ))}
        </select>
      </div>

      {/* مؤشرات سريعة */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl">
          <div className="text-xs text-amber-800 font-bold">في صالة الانتظار حالياً</div>
          <div className="text-2xl font-black text-amber-900 mt-1">{waitingCount}</div>
        </div>
        <div className="bg-teal-50 border border-teal-200 p-4 rounded-xl">
          <div className="text-xs text-teal-800 font-bold">داخل العيادات الآن</div>
          <div className="text-2xl font-black text-teal-900 mt-1">{inProgressCount}</div>
        </div>
        <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl">
          <div className="text-xs text-slate-600 font-bold">حجوزات قادمة اليوم</div>
          <div className="text-2xl font-black text-slate-800 mt-1">{scheduledCount}</div>
        </div>
      </div>

      {/* جدول قائمة الانتظار */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            لا توجد مواعيد مسجلة لهذا اليوم. يمكنك إضافة حجز جديد من «المواعيد».
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b">
                <tr>
                  <th className="p-3.5">الدور</th>
                  <th className="p-3.5">المريض</th>
                  <th className="p-3.5">الطبيب / العيادة</th>
                  <th className="p-3.5">الخدمة</th>
                  <th className="p-3.5">الحالة الحالية</th>
                  <th className="p-3.5">إجراءات الحركة</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((app: any, idx: number) => {
                  const meta = STATUS_META[app.status] || { label: app.status, badge: "bg-slate-100 text-slate-700" };
                  return (
                    <tr key={app.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-black text-teal-700">#{idx + 1}</td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-800">{app.patient?.fullName || app.patient?.name || "مريض"}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" /> {app.patient?.phone || "—"}
                        </div>
                      </td>
                      <td className="p-3.5 text-xs font-bold text-slate-700">
                        د. {app.doctor?.name || "—"}
                      </td>
                      <td className="p-3.5 text-xs text-slate-600">
                        {app.service?.name || "كشف"}
                      </td>
                      <td className="p-3.5">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${meta.badge}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {["SCHEDULED", "CONFIRMED"].includes(app.status) && (
                            <button
                              disabled={updatingId === app.id}
                              onClick={() => changeStatus(app.id, "ARRIVED")}
                              className="bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" /> تسجيل وصول
                            </button>
                          )}

                          {["ARRIVED", "WAITING"].includes(app.status) && (
                            <button
                              disabled={updatingId === app.id}
                              onClick={() => changeStatus(app.id, "IN_PROGRESS")}
                              className="bg-teal-600 hover:bg-teal-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                            >
                              <Stethoscope className="w-3.5 h-3.5" /> إدخال للعيادة
                            </button>
                          )}

                          <Link
                            href={`/dashboard/consultation?appointmentId=${app.id}`}
                            className="bg-slate-800 hover:bg-slate-900 text-white px-3 py-1.5 rounded-lg text-xs font-bold"
                          >
                            شاشة الكشف
                          </Link>

                          {app.status === "IN_PROGRESS" && (
                            <button
                              disabled={updatingId === app.id}
                              onClick={() => changeStatus(app.id, "COMPLETED")}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> إنهاء
                            </button>
                          )}
                        </div>
                      </td>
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
