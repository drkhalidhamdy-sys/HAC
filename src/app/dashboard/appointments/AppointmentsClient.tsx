'use client';
import Link from "next/link";

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import AppointmentsCalendarView from './AppointmentsCalendarView';
import { createAppointment, updateAppointmentStatus } from '@/actions/operations';
import { Calendar, Clock, Plus, UserCheck, Stethoscope, CheckCircle2, XCircle } from 'lucide-react';

interface AppointmentItem {
  id: string;
  appointmentDate: string;
  timeSlot: string;
  type: string;
  status: string;
  notes: string | null;
  patient: { id: string; fullName: string; fileNumber: string; phone: string };
  doctor: { id: string; fullName: string };
  specialty: { id: string; name: string };
  invoice: { id: string; invoiceNumber: string } | null;
}

export default function AppointmentsClient({
  initialAppointments,
  patients,
  doctors,
  specialties,
  currentUserId,
}: {
  initialAppointments: AppointmentItem[];
  patients: { id: string; fullName: string; fileNumber: string }[];
  doctors: { id: string; fullName: string; specialtyId: string }[];
  specialties: { id: string; name: string }[];
  currentUserId: string;
}) {
  const searchParams = useSearchParams();
  const [viewMode, setViewMode] = useState<"table" | "calendar">(searchParams.get("view") === "calendar" ? "calendar" : "table");
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    patientId: '',
    specialtyId: '',
    doctorId: '',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: '10:00 ص',
    type: 'EXAMINATION',
    notes: '',
  });

  const filteredDoctors = form.specialtyId
    ? doctors.filter((d) => d.specialtyId === form.specialtyId)
    : doctors;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await createAppointment({ ...form, userId: currentUserId });
      setShowModal(false);
      setForm({
        patientId: '',
        specialtyId: '',
        doctorId: '',
        appointmentDate: new Date().toISOString().split('T')[0],
        timeSlot: '10:00 ص',
        type: 'EXAMINATION',
        notes: '',
      });
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء حجز الموعد');
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(
    appointmentId: string,
    status: 'SCHEDULED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW'
  ) {
    try {
      await updateAppointmentStatus({ appointmentId, status, userId: currentUserId });
    } catch (err: any) {
      alert(err.message);
    }
  }

  const statusBadge: Record<string, { label: string; color: string }> = {
    SCHEDULED: { label: 'محجوز', color: 'bg-blue-50 text-blue-700' },
    ARRIVED: { label: 'في الانتظار', color: 'bg-amber-50 text-amber-700' },
    IN_PROGRESS: { label: 'داخل العيادة', color: 'bg-purple-50 text-purple-700' },
    COMPLETED: { label: 'مكتمل', color: 'bg-emerald-50 text-emerald-700' },
    CANCELLED: { label: 'ملغي', color: 'bg-rose-50 text-rose-700' },
    NO_SHOW: { label: 'لم يحضر', color: 'bg-slate-100 text-slate-600' },
  };

  return (
    <div className="p-6 w-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Calendar className="w-7 h-7 text-teal-600" />
            جدول المواعيد وحركة العيادات
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            حجز المواعيد، متابعة قائمة انتظار المرضى، وتحديث حالة الكشف لحظياً
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-100 p-1 rounded-lg flex items-center text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-md transition ${viewMode === "table" ? "bg-white text-teal-700 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
            >
              عرض الجدول
            </button>
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`px-3 py-1.5 rounded-md transition ${viewMode === "calendar" ? "bg-white text-teal-700 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}
            >
              عرض التقويم
            </button>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-lg font-medium flex items-center gap-2 shadow-sm transition"
          >
            <Plus className="w-5 h-5" />
            حجز موعد جديد
          </button>
        </div>
      </div>

      {viewMode === "calendar" ? (
        <AppointmentsCalendarView appointments={initialAppointments as any} doctors={doctors as any} />
      ) : (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm">
            <tr>
              <th className="p-4">التاريخ والوقت</th>
              <th className="p-4">المريض</th>
              <th className="p-4">التخصص والطبيب</th>
              <th className="p-4">نوع الزيارة</th>
              <th className="p-4">الحالة</th>
              <th className="p-4">إجراءات سريعة</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {initialAppointments.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  لا توجد مواعيد مسجلة بعد. اضغط على حجز موعد جديد للبدء.
                </td>
              </tr>
            ) : (
              initialAppointments.map((app) => {
                const badge = statusBadge[app.status] || statusBadge.SCHEDULED;
                return (
                  <tr key={app.id} className="hover:bg-slate-50 transition">
                    <td className="p-4">
                      <div className="font-medium text-slate-800">
                        {new Date(app.appointmentDate).toLocaleDateString('ar-EG')}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3.5 h-3.5" />
                        {app.timeSlot}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="font-medium text-slate-800">{app.patient.fullName}</div>
                      <div className="text-xs text-teal-700 font-mono">
                        {app.patient.fileNumber}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="font-medium text-slate-800">د. {app.doctor.fullName}</div>
                      <div className="text-xs text-slate-500">{app.specialty.name}</div>
                    </td>
                    <td className="p-4 text-slate-600">
                      {app.type === 'FOLLOW_UP' ? 'إعادة / متابعة' : 'كشف جديد'}
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${badge.color}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1.5">
                        {app.status === 'SCHEDULED' && (
                          <button
                            onClick={() => handleStatusChange(app.id, 'ARRIVED')}
                            className="p-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-md text-xs flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" /> حضر
                          </button>
                        )}
                        {(app.status === 'SCHEDULED' || app.status === 'ARRIVED') && (
                          <button
                            onClick={() => handleStatusChange(app.id, 'IN_PROGRESS')}
                            className="p-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 rounded-md text-xs flex items-center gap-1"
                          >
                            <Stethoscope className="w-3.5 h-3.5" /> كشف
                          </button>
                        )}
                        {app.status !== 'COMPLETED' && app.status !== 'CANCELLED' && (
                          <>
                            <button
                              onClick={() => handleStatusChange(app.id, 'COMPLETED')}
                              className="p-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md text-xs flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> إتمام
                            </button>
                            <button
                              onClick={() => handleStatusChange(app.id, 'CANCELLED')}
                              className="p-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-md text-xs"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                     <Link href={`/dashboard/consultation/${app.id}`} className="bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 mr-1">🩺 بدء الكشف</Link></td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      )}

      {showModal && (
        
      <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-2xl my-auto animate-in fade-in zoom-in-95 duration-150 shadow-2xl rounded-3xl">
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-xl font-bold text-slate-800">حجز موعد جديد بالعيادة</h2>
            {error && (
              <div className="bg-rose-50 text-rose-700 p-3 rounded-lg text-sm">{error}</div>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">المريض *</label>
                <select
                  required
                  value={form.patientId}
                  onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                >
                  <option value="">-- اختر المريض --</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fileNumber} - {p.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">التخصص *</label>
                  <select
                    required
                    value={form.specialtyId}
                    onChange={(e) =>
                      setForm({ ...form, specialtyId: e.target.value, doctorId: '' })
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="">-- اختر التخصص --</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">الطبيب *</label>
                  <select
                    required
                    value={form.doctorId}
                    onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="">-- اختر الطبيب --</option>
                    {filteredDoctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        د. {d.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">التاريخ *</label>
                  <input
                    required
                    type="date"
                    value={form.appointmentDate}
                    onChange={(e) => setForm({ ...form, appointmentDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">الوقت *</label>
                  <input
                    required
                    type="text"
                    placeholder="مثال: 05:30 م"
                    value={form.timeSlot}
                    onChange={(e) => setForm({ ...form, timeSlot: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">النوع</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                  >
                    <option value="EXAMINATION">كشف جديد</option>
                    <option value="FOLLOW_UP">متابعة / إعادة</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
                >
                  {loading ? 'جاري الحجز...' : 'تأكيد الحجز'}
                </button>
              </div>
            </form>
          </div>
        </div>
      
        </div>
      </div>
    )}
    </div>
  );
}