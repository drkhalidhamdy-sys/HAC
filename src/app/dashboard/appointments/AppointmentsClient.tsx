'use client';

import { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppointmentsCalendarView from './AppointmentsCalendarView';
import { getAuthHeaders } from '@/lib/firebase';
import { filterAndRankByName } from '@/lib/name-search';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';

interface AppointmentItem {
  id: string;
  appointmentDate: string;
  timeSlot: string;
  type: string;
  status: string;
  notes: string | null;
  serviceNames?: string[];
  patient: { id: string; fullName: string; fileNumber: string; phone: string };
  doctor: { id: string; fullName: string };
  specialty: { id: string; name: string };
  invoice: { id: string; invoiceNumber: string } | null;
}

type AppointmentStatus =
  | 'SCHEDULED'
  | 'ARRIVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; badgeClass: string }
> = {
  SCHEDULED: {
    label: 'مجدول',
    badgeClass: 'bg-[#dff0fc] text-[#0369a1]',
  },
  ARRIVED: {
    label: 'قيد الانتظار',
    badgeClass: 'bg-amber-50 text-amber-700',
  },
  IN_PROGRESS: {
    label: 'داخل العيادة',
    badgeClass: 'bg-sky-100 text-sky-800',
  },
  COMPLETED: {
    label: 'مكتمل',
    badgeClass: 'bg-emerald-50 text-emerald-700',
  },
  CANCELLED: {
    label: 'ملغي',
    badgeClass: 'bg-rose-50 text-rose-700',
  },
  NO_SHOW: {
    label: 'لم يحضر',
    badgeClass: 'bg-slate-100 text-slate-600',
  },
};

const STATUS_OPTIONS: { value: AppointmentStatus; label: string }[] = [
  { value: 'SCHEDULED', label: 'مجدول' },
  { value: 'ARRIVED', label: 'قيد الانتظار' },
  { value: 'IN_PROGRESS', label: 'داخل العيادة' },
  { value: 'COMPLETED', label: 'مكتمل' },
  { value: 'CANCELLED', label: 'ملغي' },
  { value: 'NO_SHOW', label: 'لم يحضر' },
];

function formatShortArabicDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
    }).format(d);
  } catch {
    return d.toISOString().slice(5, 10);
  }
}

function toDateInputValue(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

type ModalState =
  | null
  | { kind: 'CREATE' }
  | { kind: 'EDIT'; appointment: AppointmentItem }
  | { kind: 'RESCHEDULE'; appointment: AppointmentItem };

export default function AppointmentsClient({
  initialAppointments,
  patients,
  doctors,
  specialties,
  currentUserId: _currentUserId,
}: {
  initialAppointments: AppointmentItem[];
  patients: { id: string; fullName: string; fileNumber: string }[];
  doctors: { id: string; fullName: string; specialtyId: string }[];
  specialties: { id: string; name: string }[];
  currentUserId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [appointmentsList, setAppointmentsList] =
    useState<AppointmentItem[]>(initialAppointments);
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>(
    searchParams.get('view') === 'calendar' ? 'calendar' : 'list'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [modal, setModal] = useState<ModalState>(null);
  const [loading, setLoading] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    specialtyId: '',
    doctorId: '',
    appointmentDate: new Date().toISOString().split('T')[0],
    timeSlot: '10:00',
    type: 'EXAMINATION',
    status: 'SCHEDULED' as AppointmentStatus,
    notes: '',
  });

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const filteredDoctors = useMemo(
    () =>
      form.specialtyId
        ? doctors.filter((d) => d.specialtyId === form.specialtyId)
        : doctors,
    [doctors, form.specialtyId]
  );

  const filteredAppointments = useMemo(() => {
    const base = appointmentsList.filter(
      (app) => statusFilter === 'ALL' || app.status === statusFilter
    );
    return filterAndRankByName(
      base,
      searchQuery,
      (app) => [app.patient.fullName, app.doctor.fullName],
      (app) => [app.patient.fileNumber, app.patient.phone, app.specialty.name]
    );
  }, [appointmentsList, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setForm({
      patientId: '',
      specialtyId: '',
      doctorId: '',
      appointmentDate: new Date().toISOString().split('T')[0],
      timeSlot: '10:00',
      type: 'EXAMINATION',
      status: 'SCHEDULED',
      notes: '',
    });
    setModalError('');
    setModal({ kind: 'CREATE' });
  };

  const openEditModal = (app: AppointmentItem) => {
    setForm({
      patientId: app.patient.id,
      specialtyId: app.specialty.id,
      doctorId: app.doctor.id,
      appointmentDate: toDateInputValue(app.appointmentDate),
      timeSlot: app.timeSlot || '10:00',
      type: app.type || 'EXAMINATION',
      status: (STATUS_META[app.status as AppointmentStatus]
        ? app.status
        : 'SCHEDULED') as AppointmentStatus,
      notes: app.notes || '',
    });
    setModalError('');
    setModal({ kind: 'EDIT', appointment: app });
  };

  const openRescheduleModal = (app: AppointmentItem) => {
    setForm({
      patientId: app.patient.id,
      specialtyId: app.specialty.id,
      doctorId: app.doctor.id,
      appointmentDate: toDateInputValue(app.appointmentDate),
      timeSlot: app.timeSlot || '10:00',
      type: app.type || 'EXAMINATION',
      status: (STATUS_META[app.status as AppointmentStatus]
        ? app.status
        : 'SCHEDULED') as AppointmentStatus,
      notes: app.notes || '',
    });
    setModalError('');
    setModal({ kind: 'RESCHEDULE', appointment: app });
  };

  const refreshFromApi = async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/appointments', {
        headers: { ...headers },
        cache: 'no-store',
      });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          setAppointmentsList(
            list.map((a: any) => ({
              id: a.id,
              appointmentDate: a.appointmentDate || a.date,
              timeSlot: a.timeSlot || '09:00',
              type: a.type || 'EXAMINATION',
              status: a.status || 'SCHEDULED',
              notes: a.notes ?? null,
              patient: {
                id: a.patient?.id || a.patientId || '',
                fullName: a.patient?.fullName || a.patientName || 'مريض',
                fileNumber: a.patient?.fileNumber || '',
                phone: a.patient?.phone || '',
              },
              doctor: {
                id: a.doctor?.id || a.doctorId || '',
                fullName: a.doctor?.fullName || a.doctorName || 'طبيب',
              },
              specialty: {
                id: a.specialty?.id || a.specialtyId || '',
                name: a.specialty?.name || '',
              },
              invoice: a.invoice
                ? { id: a.invoice.id, invoiceNumber: a.invoice.invoiceNumber }
                : null,
            }))
          );
        }
      }
    } catch {
      // fallback to server refresh
    }
    router.refresh();
  };

  async function handleSubmitModal(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;

    setLoading(true);
    setModalError('');
    try {
      const headers = await getAuthHeaders();

      if (modal.kind === 'CREATE') {
        const res = await fetch('/api/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            patientId: form.patientId,
            specialtyId: form.specialtyId,
            doctorId: form.doctorId,
            appointmentDate: form.appointmentDate,
            timeSlot: form.timeSlot,
            type: form.type,
            status: 'SCHEDULED',
            notes: form.notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'حدث خطأ أثناء حجز الموعد');

        setModal(null);
        await refreshFromApi();
        showFeedback('success', 'تم حجز الموعد الجديد بنجاح');
      } else if (modal.kind === 'EDIT') {
        const res = await fetch('/api/appointments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            id: modal.appointment.id,
            patientId: form.patientId,
            specialtyId: form.specialtyId,
            doctorId: form.doctorId,
            appointmentDate: form.appointmentDate,
            timeSlot: form.timeSlot,
            type: form.type,
            status: form.status,
            notes: form.notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تحديث بيانات الموعد');

        setModal(null);
        await refreshFromApi();
        showFeedback('success', 'تم تحديث بيانات الموعد بنجاح');
      } else if (modal.kind === 'RESCHEDULE') {
        const res = await fetch('/api/appointments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            id: modal.appointment.id,
            appointmentDate: form.appointmentDate,
            timeSlot: form.timeSlot,
            notes: form.notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر إعادة جدولة الموعد');

        setModal(null);
        await refreshFromApi();
        showFeedback('success', 'تم تعديل تاريخ ووقت الموعد بنجاح');
      }
    } catch (err: any) {
      setModalError(err?.message || 'حدث خطأ غير متوقع');
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(
    appointmentId: string,
    nextStatus: AppointmentStatus
  ) {
    const previous = appointmentsList.find((a) => a.id === appointmentId)?.status;
    if (!previous || previous === nextStatus) return;

    setUpdatingStatusId(appointmentId);
    setAppointmentsList((prev) =>
      prev.map((a) => (a.id === appointmentId ? { ...a, status: nextStatus } : a))
    );

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: appointmentId, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث حالة الموعد');

      showFeedback(
        'success',
        `تم تحديث الحالة إلى «${STATUS_META[nextStatus]?.label || nextStatus}»`
      );
      router.refresh();
    } catch (err: any) {
      setAppointmentsList((prev) =>
        prev.map((a) => (a.id === appointmentId ? { ...a, status: previous } : a))
      );
      showFeedback('error', err?.message || 'تعذر تحديث حالة الموعد');
    } finally {
      setUpdatingStatusId(null);
    }
  }

  return (
    <div className="p-6 md:p-8 w-full space-y-5 bg-[#f8fafc] min-h-screen">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">المواعيد</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إدارة وحجز المواعيد، متابعة الحالة وتعديل مواعيد العيادات لحظياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="bg-white border border-slate-200/80 p-1 rounded-xl flex items-center text-xs font-bold">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#0284c7] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              عرض القائمة
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-[#0284c7] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              عرض التقويم
            </button>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            حجز موعد جديد
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {viewMode === 'calendar' ? (
        <AppointmentsCalendarView
          appointments={appointmentsList as any}
          doctors={doctors as any}
        />
      ) : (
        <div className="space-y-3">
          {/* Search & Status Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم المريض أو رقم الملف أو الطبيب أو التخصص..."
                className="w-full bg-white border border-slate-200/90 rounded-xl pr-10 pl-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:border-[#0284c7]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 shadow-2xs focus:outline-none focus:border-[#0284c7] min-w-[150px] cursor-pointer"
            >
              <option value="ALL">كل الحالات ({appointmentsList.length})</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Stacked Appointment Cards Matching Reference Layout with System Colors */}
          {filteredAppointments.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center mx-auto">
                <Calendar className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                {appointmentsList.length === 0
                  ? 'لا توجد مواعيد مسجلة بعد'
                  : 'لا توجد مواعيد مطابقة للبحث أو الفلتر الحالي'}
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white px-4 py-2 rounded-xl text-xs font-black cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                حجز موعد جديد
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAppointments.map((app) => {
                const statusKey = (STATUS_META[app.status as AppointmentStatus]
                  ? app.status
                  : 'SCHEDULED') as AppointmentStatus;
                const badge = STATUS_META[statusKey];
                const visitTypeLabel =
                  app.type === 'FOLLOW_UP' ? 'متابعة' : 'كشف جديد';
                const serviceLabel =
                  app.serviceNames && app.serviceNames.length > 0
                    ? app.serviceNames.join(' + ')
                    : visitTypeLabel;
                const doctorDisplay = app.doctor.fullName.trim().startsWith('د.')
                  ? app.doctor.fullName.trim()
                  : `د. ${app.doctor.fullName}`;

                return (
                  <div
                    key={app.id}
                    className="bg-white rounded-2xl border border-slate-200/80 px-5 py-3.5 shadow-2xs hover:border-[#bae6fd] hover:shadow-xs transition-all flex flex-wrap items-center justify-between gap-4"
                  >
                    {/* Right Side (RTL start): Date/Time + Patient Name, Doctor & Service */}
                    <div className="flex items-center gap-5 min-w-0">
                      <div className="w-16 shrink-0 text-center">
                        <div className="text-[11px] font-medium text-slate-400 leading-tight">
                          {formatShortArabicDate(app.appointmentDate)}
                        </div>
                        <div
                          className="text-sm font-black text-slate-900 font-mono tabular-nums mt-0.5 leading-tight"
                          dir="ltr"
                        >
                          {app.timeSlot || '09:00'}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[15px] font-bold text-slate-900 truncate leading-tight">
                            {app.patient.fullName}
                          </span>
                        </div>

                        <div className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5 truncate leading-tight">
                          <span>{doctorDisplay}</span>
                        </div>

                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 leading-tight">
                          <span>{serviceLabel}</span>
                          {app.notes && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[260px]">{app.notes}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Left Side (RTL end): Status Pill + Status Select + Edit + Reschedule */}
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>

                      <select
                        value={statusKey}
                        disabled={updatingStatusId === app.id}
                        onChange={(e) =>
                          handleStatusChange(
                            app.id,
                            e.target.value as AppointmentStatus
                          )
                        }
                        aria-label={`تغيير حالة موعد ${app.patient.fullName}`}
                        className="min-w-[132px] bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs focus:outline-none focus:border-[#0284c7] disabled:opacity-60 cursor-pointer"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => openEditModal(app)}
                        title="تعديل بيانات الموعد"
                        aria-label={`تعديل موعد ${app.patient.fullName}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-[#0284c7] hover:bg-[#dff0fc]/60 transition cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openRescheduleModal(app)}
                        title="إعادة جدولة التاريخ والوقت"
                        aria-label={`إعادة جدولة موعد ${app.patient.fullName}`}
                        className="p-2 rounded-lg text-slate-500 hover:text-[#0284c7] hover:bg-[#dff0fc]/60 transition cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit / Reschedule Modal */}
      {modal && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full overflow-hidden shadow-xl my-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {modal.kind === 'CREATE'
                    ? 'حجز موعد جديد بالعيادة'
                    : modal.kind === 'EDIT'
                      ? 'تعديل بيانات الموعد'
                      : 'إعادة جدولة الموعد'}
                </h2>
                {modal.kind !== 'CREATE' && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {modal.appointment.patient.fullName} ({modal.appointment.patient.fileNumber})
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-6 space-y-4">
              {modalError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {modal.kind !== 'RESCHEDULE' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      المريض *
                    </label>
                    <select
                      required
                      value={form.patientId}
                      onChange={(e) =>
                        setForm({ ...form, patientId: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر المريض --</option>
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} ({p.fileNumber})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        التخصص *
                      </label>
                      <select
                        required
                        value={form.specialtyId}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            specialtyId: e.target.value,
                            doctorId: '',
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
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
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        الطبيب *
                      </label>
                      <select
                        required
                        value={form.doctorId}
                        onChange={(e) =>
                          setForm({ ...form, doctorId: e.target.value })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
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
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    التاريخ *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.appointmentDate}
                    onChange={(e) =>
                      setForm({ ...form, appointmentDate: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الوقت *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="مثال: 18:00"
                    dir="ltr"
                    value={form.timeSlot}
                    onChange={(e) =>
                      setForm({ ...form, timeSlot: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {modal.kind !== 'RESCHEDULE' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      نوع الزيارة
                    </label>
                    <select
                      value={form.type}
                      onChange={(e) =>
                        setForm({ ...form, type: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="EXAMINATION">كشف جديد</option>
                      <option value="FOLLOW_UP">متابعة</option>
                    </select>
                  </div>

                  {modal.kind === 'EDIT' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        الحالة
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            status: e.target.value as AppointmentStatus,
                          })
                        }
                        className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="أضف أي ملاحظات خاصة بالموعد..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2 text-slate-600 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2 rounded-xl text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'جاري الحفظ...'
                    : modal.kind === 'CREATE'
                      ? 'تأكيد الحجز'
                      : modal.kind === 'EDIT'
                        ? 'حفظ التعديلات'
                        : 'حفظ الموعد الجديد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}