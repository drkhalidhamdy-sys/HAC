'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { filterAndRankByName } from '@/lib/name-search';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  FlaskConical,
  FolderOpen,
  HeartPulse,
  Pill,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  UserCheck,
  UserSearch,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import {
  ADULT_TEETH_LOWER_LEFT,
  ADULT_TEETH_LOWER_RIGHT,
  ADULT_TEETH_UPPER_LEFT,
  ADULT_TEETH_UPPER_RIGHT,
  GeneralMedicalProfile,
  resolveSpecialtyTemplate,
  summarizeChronicConditions,
} from '@/lib/specialty-emr';
import GeneralMedicalProfilePanel from './GeneralMedicalProfilePanel';
import CrossSpecialtyFilesPanel, {
  ConsultationRecordItem,
  MedicalEntryRecordItem,
  SpecialtySummaryItem,
} from './CrossSpecialtyFilesPanel';
import type { UnifiedCenterSettings } from '@/lib/center-settings';
import PrescriptionPrintModal from '@/components/prescription/PrescriptionPrintModal';
import type {
  PrescriptionEmbeddedInvoice,
  PrescriptionSheetData,
} from '@/components/prescription/PrescriptionA5Sheet';

interface QueueAppointment {
  id: string;
  patientId: string;
  patientName: string;
  patientFileNumber: string;
  patientPhone: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  roomName: string;
  appointmentDate: string;
  isToday: boolean;
  timeSlot: string;
  type: string;
  status: string;
  notes: string;
}

interface PatientSummaryOption {
  id: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  gender: string;
  birthDate: string;
}

interface DoctorOption {
  id: string;
  fullName: string;
  specialtyId: string;
  specialtyName: string;
  userId: string | null;
}

interface SpecialtyOption {
  id: string;
  name: string;
}

interface ServiceOption {
  id: string;
  name: string;
  price: number;
  specialtyId: string;
}

interface ClinicalBundle {
  patient: {
    id: string;
    fileNumber: string;
    fullName: string;
    phone: string;
    gender: string;
    birthDate: string;
    nationalId: string;
    address: string;
    allergies: string;
    chronicDiseases: string;
    generalMedicalProfile: GeneralMedicalProfile;
  };
  activeAppointment: QueueAppointment | null;
  consultations: ConsultationRecordItem[];
  medicalEntries: MedicalEntryRecordItem[];
  specialtySummaries: SpecialtySummaryItem[];
  invoices?: (PrescriptionEmbeddedInvoice & { appointmentId?: string | null })[];
}

interface ConsultationBootstrapResponse {
  currentUser: { id: string; name: string; email: string; role: string };
  currentDoctor: {
    id: string;
    fullName: string;
    specialtyId: string;
    specialtyName: string;
  } | null;
  autoSelectedAppointment: QueueAppointment | null;
  queue: QueueAppointment[];
  patients: PatientSummaryOption[];
  specialties: SpecialtyOption[];
  doctors: DoctorOption[];
  services: ServiceOption[];
  centerSettings?: UnifiedCenterSettings;
  clinicalBundle: ClinicalBundle | null;
}

type WorkspaceTab = 'specialty' | 'general' | 'other_specialties';

function computeAge(birthDate?: string): string {
  if (!birthDate) return '—';
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age >= 0 ? `${age} سنة` : '—';
}

function statusArabic(status: string): string {
  switch (status) {
    case 'IN_PROGRESS':
      return 'جاري الكشف';
    case 'CHECKED_IN':
    case 'WAITING':
      return 'في الانتظار';
    case 'CONFIRMED':
      return 'مؤكد';
    case 'SCHEDULED':
      return 'محجوز';
    case 'COMPLETED':
      return 'مكتمل';
    default:
      return status;
  }
}

export default function ConsultationWorkspaceClient({
  initialAppointmentId = '',
  initialPatientId = '',
}: {
  initialAppointmentId?: string;
  initialPatientId?: string;
}) {
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [switchingPatient, setSwitchingPatient] = useState(false);
  const [error, setError] = useState('');

  const [payload, setPayload] = useState<ConsultationBootstrapResponse | null>(
    null
  );
  const [autoLoadedBanner, setAutoLoadedBanner] = useState(false);

  // Entry picker state
  const [patientSearch, setPatientSearch] = useState('');

  // Workspace state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('specialty');
  const [activeDoctorId, setActiveDoctorId] = useState('');
  const [activeSpecialtyId, setActiveSpecialtyId] = useState('');
  const [editingConsultationId, setEditingConsultationId] = useState<string | null>(null);

  // Active Visit Form State
  const [vitals, setVitals] = useState({
    bp: '',
    hr: '',
    temp: '',
    spo2: '',
    sugar: '',
    weight: '',
  });
  const [complaint, setComplaint] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [notes, setNotes] = useState('');
  const [nextVisit, setNextVisit] = useState('');
  const [specialtyData, setSpecialtyData] = useState<Record<string, unknown>>({});
  const [meds, setMeds] = useState<{ name: string; dose: string; duration: string }[]>([]);
  const [newMed, setNewMed] = useState({ name: '', dose: '', duration: '' });
  const [orders, setOrders] = useState<
    { category: 'LAB' | 'RADIOLOGY'; title: string; notes: string }[]
  >([]);
  const [newOrder, setNewOrder] = useState<{
    category: 'LAB' | 'RADIOLOGY';
    title: string;
    notes: string;
  }>({ category: 'LAB', title: '', notes: '' });
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [markCompleted, setMarkCompleted] = useState(true);
  const [savingVisit, setSavingVisit] = useState(false);
  const [showRxPrintModal, setShowRxPrintModal] = useState(false);
  const [visitBanner, setVisitBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged(() => {
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const hydrateVisitForm = useCallback(
    (
      bundle: ClinicalBundle | null,
      data: ConsultationBootstrapResponse,
      overrideSpecId?: string
    ) => {
      if (!bundle) return;

      const resolvedDoctorId =
        bundle.activeAppointment?.doctorId ||
        data.currentDoctor?.id ||
        data.doctors[0]?.id ||
        '';
      const matchedDoctor = data.doctors.find((d) => d.id === resolvedDoctorId);
      const resolvedSpecId =
        overrideSpecId ||
        bundle.activeAppointment?.specialtyId ||
        data.currentDoctor?.specialtyId ||
        matchedDoctor?.specialtyId ||
        data.specialties[0]?.id ||
        '';

      setActiveDoctorId(resolvedDoctorId);
      setActiveSpecialtyId(resolvedSpecId);

      // Check if an existing consultation already exists for this active appointment
      const existingForApt = bundle.activeAppointment
        ? bundle.consultations.find(
            (c) => c.appointmentId === bundle.activeAppointment?.id
          )
        : null;

      if (existingForApt) {
        setEditingConsultationId(existingForApt.id);
        setVitals({
          bp: existingForApt.vitals.bp || '',
          hr: existingForApt.vitals.hr || existingForApt.vitals.pulse || '',
          temp: existingForApt.vitals.temp || '',
          spo2: existingForApt.vitals.spo2 || '',
          sugar:
            existingForApt.vitals.sugar ||
            existingForApt.vitals.bloodSugarRandom ||
            '',
          weight:
            existingForApt.vitals.weight || existingForApt.vitals.weightKg || '',
        });
        setComplaint(existingForApt.complaint || '');
        setDiagnosis(existingForApt.diagnosis || '');
        setNotes(existingForApt.notes || '');
        setNextVisit(String(existingForApt.specialtyData?.nextVisit || ''));
        setSpecialtyData(existingForApt.specialtyData || {});
        setMeds(existingForApt.prescription || []);
      } else {
        setEditingConsultationId(null);
        const gpVitals = bundle.patient.generalMedicalProfile.vitals;
        setVitals({
          bp: gpVitals.bp || '',
          hr: gpVitals.pulse || '',
          temp: gpVitals.temp || '37.0',
          spo2: gpVitals.spo2 || '',
          sugar: gpVitals.bloodSugarRandom || '',
          weight: gpVitals.weightKg || '',
        });
        setComplaint('');
        setDiagnosis('');
        setNotes('');
        setNextVisit('');
        setSpecialtyData({});
        setMeds([]);
      }
      setOrders([]);
      setSelectedServices([]);
      setMarkCompleted(true);
      setVisitBanner(null);
    },
    []
  );

  const fetchConsultationData = useCallback(
    async (opts?: {
      patientId?: string;
      appointmentId?: string;
      auto?: boolean;
      preserveTab?: boolean;
    }) => {
      const isInitial = !payload;
      if (isInitial) setLoading(true);
      else setSwitchingPatient(true);
      setError('');

      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams();
        if (opts?.appointmentId) params.set('appointmentId', opts.appointmentId);
        if (opts?.patientId) params.set('patientId', opts.patientId);
        if (opts?.auto) params.set('auto', '1');

        const res = await fetch(`/api/consultation?${params.toString()}`, {
          headers,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر تحميل شاشة الكشف الطبي');
        }

        const typed = data as ConsultationBootstrapResponse;
        setPayload(typed);

        if (
          opts?.auto &&
          !opts.appointmentId &&
          !opts.patientId &&
          typed.autoSelectedAppointment &&
          typed.clinicalBundle
        ) {
          setAutoLoadedBanner(true);
        } else {
          setAutoLoadedBanner(false);
        }

        if (typed.clinicalBundle) {
          hydrateVisitForm(typed.clinicalBundle, typed);
          if (!opts?.preserveTab) setActiveTab('specialty');
        }
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل البيانات'
        );
      } finally {
        setLoading(false);
        setSwitchingPatient(false);
      }
    },
    [hydrateVisitForm, payload]
  );

  // Initial load once Firebase Auth state is initialized
  useEffect(() => {
    if (!authReady) return;
    fetchConsultationData({
      appointmentId: initialAppointmentId || undefined,
      patientId: initialPatientId || undefined,
      auto: !initialAppointmentId && !initialPatientId,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady]);

  const activeSpecialtyName = useMemo(() => {
    if (!payload) return 'تخصص عام';
    return (
      payload.specialties.find((s) => s.id === activeSpecialtyId)?.name ||
      payload.clinicalBundle?.activeAppointment?.specialtyName ||
      payload.currentDoctor?.specialtyName ||
      'تخصص عام'
    );
  }, [payload, activeSpecialtyId]);

  const activeDoctorName = useMemo(() => {
    if (!payload) return '';
    return (
      payload.doctors.find((d) => d.id === activeDoctorId)?.fullName ||
      payload.currentDoctor?.fullName ||
      payload.clinicalBundle?.activeAppointment?.doctorName ||
      ''
    );
  }, [payload, activeDoctorId]);

  const activeTemplate = useMemo(
    () => resolveSpecialtyTemplate(activeSpecialtyName),
    [activeSpecialtyName]
  );

  const filteredPatients = useMemo(() => {
    if (!payload) return [];
    if (!patientSearch.trim()) return [];
    return filterAndRankByName(
      payload.patients,
      patientSearch,
      (p) => [p.fullName],
      (p) => [p.phone, p.fileNumber]
    ).slice(0, 30);
  }, [payload, patientSearch]);

  const sameSpecialtyConsultations = useMemo(() => {
    if (!payload?.clinicalBundle) return [];
    return payload.clinicalBundle.consultations.filter((c) =>
      activeSpecialtyId
        ? c.specialtyId === activeSpecialtyId
        : c.specialtyName === activeSpecialtyName
    );
  }, [payload, activeSpecialtyId, activeSpecialtyName]);

  const otherSpecialtiesCount = useMemo(() => {
    if (!payload?.clinicalBundle) return 0;
    return payload.clinicalBundle.specialtySummaries.filter((s) =>
      activeSpecialtyId
        ? s.specialtyId !== activeSpecialtyId
        : s.specialtyName !== activeSpecialtyName
    ).length;
  }, [payload, activeSpecialtyId, activeSpecialtyName]);

  const relevantServices = useMemo(() => {
    if (!payload) return [];
    const matched = payload.services.filter(
      (s) => !activeSpecialtyId || s.specialtyId === activeSpecialtyId
    );
    return matched.length > 0 ? matched : payload.services.slice(0, 16);
  }, [payload, activeSpecialtyId]);

  function loadExistingVisitToEditor(c: ConsultationRecordItem) {
    setEditingConsultationId(c.id);
    setVitals({
      bp: c.vitals.bp || '',
      hr: c.vitals.hr || c.vitals.pulse || '',
      temp: c.vitals.temp || '',
      spo2: c.vitals.spo2 || '',
      sugar: c.vitals.sugar || c.vitals.bloodSugarRandom || '',
      weight: c.vitals.weight || c.vitals.weightKg || '',
    });
    setComplaint(c.complaint || '');
    setDiagnosis(c.diagnosis || '');
    setNotes(c.notes || '');
    setNextVisit(String(c.specialtyData?.nextVisit || ''));
    setSpecialtyData(c.specialtyData || {});
    setMeds(c.prescription || []);
    setVisitBanner({
      type: 'success',
      text: `تم تحميل زيارة بتاريخ ${new Date(c.createdAt).toLocaleDateString('ar-EG')} للتعديل أو المراجعة`,
    });
  }

  function startNewVisitForm() {
    setEditingConsultationId(null);
    const gpVitals = payload?.clinicalBundle?.patient.generalMedicalProfile.vitals;
    setVitals({
      bp: gpVitals?.bp || '',
      hr: gpVitals?.pulse || '',
      temp: gpVitals?.temp || '37.0',
      spo2: gpVitals?.spo2 || '',
      sugar: gpVitals?.bloodSugarRandom || '',
      weight: gpVitals?.weightKg || '',
    });
    setComplaint('');
    setDiagnosis('');
    setNotes('');
    setNextVisit('');
    setSpecialtyData({});
    setMeds([]);
    setOrders([]);
    setSelectedServices([]);
    setVisitBanner(null);
  }

  function toggleTooth(toothNum: string) {
    const current = Array.isArray(specialtyData.selectedTeeth)
      ? (specialtyData.selectedTeeth as string[])
      : [];
    const next = current.includes(toothNum)
      ? current.filter((t) => t !== toothNum)
      : [...current, toothNum];
    setSpecialtyData((prev) => ({ ...prev, selectedTeeth: next }));
  }

  function addMed(item: { name: string; dose: string; duration: string }) {
    if (!item.name.trim()) return;
    setMeds((prev) => [...prev, { ...item }]);
    setNewMed({ name: '', dose: '', duration: '' });
  }

  function addOrder() {
    if (!newOrder.title.trim()) return;
    setOrders((prev) => [...prev, { ...newOrder }]);
    setNewOrder({ category: 'LAB', title: '', notes: '' });
  }

  function toggleService(id: string) {
    setSelectedServices((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSaveVisit() {
    if (!payload?.clinicalBundle) return;
    setSavingVisit(true);
    setVisitBanner(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          consultationId: editingConsultationId,
          appointmentId:
            !editingConsultationId
              ? payload.clinicalBundle.activeAppointment?.id || null
              : null,
          patientId: payload.clinicalBundle.patient.id,
          doctorId: activeDoctorId || null,
          specialtyId: activeSpecialtyId || null,
          vitals,
          complaint,
          diagnosis,
          prescription: meds,
          specialtyData: {
            ...specialtyData,
            ...(nextVisit.trim() ? { nextVisit: nextVisit.trim() } : {}),
          },
          notes,
          orders,
          selectedServiceIds: selectedServices,
          markCompleted,
          syncVitalsToGeneral: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ الكشف الطبي');
      }

      setOrders([]);
      setSelectedServices([]);
      setVisitBanner({
        type: 'success',
        text: 'تم حفظ ملف الكشف التخصصي والروشتة وتحديث الملف الطبي للمريض بنجاح',
      });

      // Reload clinical bundle to reflect newly saved consultation & entries
      await fetchConsultationData({
        patientId: payload.clinicalBundle.patient.id,
        appointmentId: payload.clinicalBundle.activeAppointment?.id || undefined,
        preserveTab: true,
      });
    } catch (err: unknown) {
      setVisitBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ الكشف الطبي',
      });
    } finally {
      setSavingVisit(false);
    }
  }

  function handleClosePatient() {
    if (!payload) return;
    setPayload({ ...payload, clinicalBundle: null });
    setAutoLoadedBanner(false);
    setVisitBanner(null);
  }

  if (loading) {
    return (
      <div className="p-6 w-full flex flex-col items-center justify-center min-h-[55vh] gap-3 text-slate-500">
        <RefreshCw className="w-7 h-7 animate-spin text-[var(--hercules-sky,#0f766e)]" />
        <p className="text-sm font-medium">جاري تجهيز شاشة الكشف الطبي وملفات المرضى...</p>
      </div>
    );
  }

  if (error && !payload) {
    return (
      <div className="p-6 w-full">
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-rose-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span className="text-sm font-semibold">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchConsultationData({ auto: true })}
            className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const bundle = payload?.clinicalBundle || null;

  // ============================================================================
  // VIEW 1: ENTRY SCREEN — SELECT PATIENT OR PICK FROM DOCTOR'S APPOINTMENTS
  // ============================================================================
  if (!bundle) {
    const activeQueue = (payload?.queue || []).filter(
      (a) => a.status !== 'COMPLETED'
    );
    const completedQueue = (payload?.queue || []).filter(
      (a) => a.status === 'COMPLETED'
    );

    return (
      <div className="p-6 w-full space-y-6">
        {/* Top Title Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
              <Stethoscope className="w-7 h-7 text-[var(--hercules-sky,#0f766e)]" />
              شاشة الكشف الطبي والملف التخصصي (EMR)
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {payload?.currentDoctor ? (
                <>
                  مرحباً{' '}
                  <strong className="text-slate-800">
                    د. {payload.currentDoctor.fullName.replace(/^د\.?\s*/, '')}
                  </strong>{' '}
                  · عيادة <strong>{payload.currentDoctor.specialtyName}</strong> · اختر مريضاً للبدء أو افتح أحد مواعيدك
                </>
              ) : (
                'اختر اسم المريض من القائمة لفتح ملفه الطبي التخصصي والملف الطبي العام وملفات التخصصات الأخرى'
              )}
            </p>
          </div>

          {!payload?.currentDoctor && (
            <Link
              href="/dashboard/doctors/list"
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <UserCheck className="w-4 h-4 text-[var(--hercules-sky,#0f766e)]" />
              ربط حساب مستخدم بطبيب لفتح مواعيده تلقائياً
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left/Primary Card: Direct Patient Search */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 min-w-0 overflow-hidden">
            <div className="flex items-center gap-2 font-bold text-slate-900 border-b border-slate-100 pb-3">
              <UserSearch className="w-5 h-5 text-[var(--hercules-sky,#0f766e)] shrink-0" />
              <span>اختيار مريض لفتح ملفه الطبي</span>
            </div>

            {/* Search Box Only */}
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-600">
                ابحث باسم المريض أو رقم الهاتف أو رقم الملف
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="اكتب اسم المريض أو رقم هاتفه..."
                  className="w-full border border-slate-200 rounded-lg pr-9 pl-3 py-2.5 text-sm outline-none focus:border-teal-500"
                />
              </div>

              {patientSearch.trim().length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
                  {filteredPatients.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      لا توجد نتائج مطابقة للبحث.
                    </div>
                  ) : (
                    filteredPatients.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={switchingPatient}
                        onClick={() => fetchConsultationData({ patientId: p.id })}
                        className="w-full text-right px-3.5 py-3 hover:bg-slate-50 transition flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm text-slate-900 truncate">
                            {p.fullName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                            {p.fileNumber} · <span dir="ltr">{p.phone}</span>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[var(--hercules-sky,#0f766e)] shrink-0">
                          فتح الملف ←
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right/Secondary Card: Doctor's Queue / Today's Appointments */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[var(--hercules-sky,#0f766e)]" />
                {payload?.currentDoctor
                  ? `قائمة مواعيد د. ${payload.currentDoctor.fullName.replace(/^د\.?\s*/, '')}`
                  : 'المواعيد النشطة في المركز'}
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                مواعيد قائمة: <strong className="text-slate-900">{activeQueue.length}</strong> · مكتملة:{' '}
                <strong className="text-slate-900">{completedQueue.length}</strong>
              </span>
            </div>

            {activeQueue.length === 0 && completedQueue.length === 0 ? (
              <div className="p-10 text-center space-y-2.5 text-slate-500">
                <Calendar className="w-10 h-10 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">
                  لا توجد مواعيد مسجلة حالياً
                </p>
                <p className="text-xs text-slate-500">
                  يمكنك اختيار أي مريض مباشرة من القائمة المجاورة لبدء الكشف وفتح ملفه الطبي فوراً.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {activeQueue.length > 0 && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {activeQueue.slice(0, 15).map((apt) => (
                      <div
                        key={apt.id}
                        className="p-3.5 hover:bg-slate-50 transition flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">
                              {apt.patientName}
                            </span>
                            {apt.isToday && (
                              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                اليوم
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {apt.specialtyName} · د. {apt.doctorName.replace(/^د\.?\s*/, '')} ·{' '}
                            {apt.appointmentDate} · {apt.timeSlot} · {statusArabic(apt.status)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={switchingPatient}
                          onClick={() =>
                            fetchConsultationData({
                              appointmentId: apt.id,
                              patientId: apt.patientId,
                            })
                          }
                          className="px-3.5 py-2 rounded-lg bg-[var(--hercules-sky,#0f766e)] hover:opacity-95 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          بدء الكشف ←
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {completedQueue.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-500">
                      مواعيد مكتملة مؤخراً ({completedQueue.length})
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                      {completedQueue.slice(0, 10).map((apt) => (
                        <div
                          key={apt.id}
                          className="p-3 hover:bg-slate-50 transition flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-800">
                              {apt.patientName}
                            </span>
                            <span className="text-slate-400 mr-2 tabular-nums">
                              {apt.specialtyName} · {apt.appointmentDate} · {apt.timeSlot}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              fetchConsultationData({
                                appointmentId: apt.id,
                                patientId: apt.patientId,
                              })
                            }
                            className="text-teal-700 font-bold hover:underline cursor-pointer"
                          >
                            مراجعة الملف
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: ACTIVE PATIENT CLINICAL WORKSPACE (SPECIALTY + GENERAL + OTHER SPECS)
  // ============================================================================
  const { patient, activeAppointment } = bundle;
  const gp = patient.generalMedicalProfile;
  const chronicSummary = summarizeChronicConditions(gp);
  const selectedTeeth = Array.isArray(specialtyData.selectedTeeth)
    ? (specialtyData.selectedTeeth as string[])
    : [];

  const availableRxInvoices: PrescriptionEmbeddedInvoice[] = (() => {
    const list: PrescriptionEmbeddedInvoice[] = [...(bundle.invoices || [])];
    if (selectedServices.length > 0 && payload?.services) {
      const picked = payload.services.filter((s) =>
        selectedServices.includes(s.id)
      );
      const draftTotal = picked.reduce((acc, s) => acc + Number(s.price || 0), 0);
      if (picked.length > 0 && draftTotal > 0) {
        list.unshift({
          invoiceNumber: 'DRAFT-VISIT',
          issueDate: new Date().toISOString().slice(0, 10),
          status: 'UNPAID',
          subtotal: draftTotal,
          discount: 0,
          tax: 0,
          totalAmount: draftTotal,
          paidAmount: 0,
          items: picked.map((s) => ({
            id: s.id,
            name: s.name,
            quantity: 1,
            unitPrice: Number(s.price || 0),
            totalPrice: Number(s.price || 0),
          })),
        });
      }
    }
    return list;
  })();

  const prescriptionSheetData: PrescriptionSheetData = {
    visitDate:
      activeAppointment?.appointmentDate ||
      new Date().toISOString().slice(0, 10),
    referenceCode:
      availableRxInvoices[0]?.invoiceNumber ||
      editingConsultationId ||
      patient.fileNumber,
    doctorName: activeDoctorName || payload?.currentDoctor?.fullName || '',
    specialtyName: activeSpecialtyName,
    patientName: patient.fullName,
    patientFileNumber: patient.fileNumber,
    patientAge: computeAge(patient.birthDate),
    patientGender: patient.gender,
    patientPhone: patient.phone,
    vitals,
    complaint,
    diagnosis,
    medications: meds,
    labOrders: orders,
    notes,
    nextVisit,
    invoice: availableRxInvoices[0] || null,
  };

  return (
    <div className="p-5 sm:p-6 w-full space-y-5">
      {/* AUTO-LOADED FROM DOCTOR APPOINTMENT NOTIFICATION */}
      {autoLoadedBanner && activeAppointment && (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              تم فتح ملف المريض <strong>{patient.fullName}</strong> تلقائياً لوجود موعد مرتبط بحساب الطبيب (
              {activeAppointment.appointmentDate} · {activeAppointment.timeSlot} ·{' '}
              {statusArabic(activeAppointment.status)})
            </span>
          </div>
          <button
            type="button"
            onClick={handleClosePatient}
            className="text-teal-800 font-bold underline cursor-pointer"
          >
            اختيار مريض آخر
          </button>
        </div>
      )}

      {/* TOP PATIENT CLINICAL HEADER BAR */}
      <div className="print:hidden bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Patient Identity */}
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-[var(--hercules-sky,#0f766e)]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900">
                  {patient.fullName}
                </h1>
                <span className="text-xs font-mono text-slate-500">
                  {patient.fileNumber}
                </span>
                {gp.bloodType && (
                  <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md" dir="ltr">
                    {gp.bloodType}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                <span dir="ltr">{patient.phone}</span>
                <span>·</span>
                <span>{patient.gender === 'FEMALE' ? 'أنثى' : patient.gender === 'MALE' ? 'ذكر' : patient.gender || '—'}</span>
                <span>·</span>
                <span>العمر: {computeAge(patient.birthDate)}</span>
                {activeAppointment && (
                  <>
                    <span>·</span>
                    <span className="text-teal-700 font-semibold">
                      موعد {activeAppointment.timeSlot} ({statusArabic(activeAppointment.status)})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Patient Switcher + Queue + Print */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Queue / Patient Switcher */}
            {(payload?.queue || []).filter((a) => a.status !== 'COMPLETED').length > 0 && (
              <select
                aria-label="تبديل سريع بين مواعيد اليوم"
                value={activeAppointment?.id || ''}
                onChange={(e) => {
                  const apt = payload?.queue.find((a) => a.id === e.target.value);
                  if (apt) {
                    fetchConsultationData({
                      appointmentId: apt.id,
                      patientId: apt.patientId,
                    });
                  }
                }}
                className="border border-slate-200 rounded-lg px-2.5 py-2 text-xs bg-slate-50 text-slate-700 font-medium outline-none focus:border-teal-500"
              >
                <option value="">قائمة الانتظار ({(payload?.queue || []).filter((a) => a.status !== 'COMPLETED').length})</option>
                {(payload?.queue || [])
                  .filter((a) => a.status !== 'COMPLETED')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.timeSlot} — {a.patientName} ({a.specialtyName})
                    </option>
                  ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleClosePatient}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserSearch className="w-3.5 h-3.5" />
              تغيير المريض
            </button>

            <button
              type="button"
              onClick={() => setShowRxPrintModal(true)}
              className="px-3 py-2 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              طباعة الروشتة A5
            </button>
          </div>
        </div>

        {/* Critical Medical Summary Strip from General Medical Profile */}
        {(gp.allergies.trim() ||
          chronicSummary ||
          gp.vitals.bp ||
          gp.vitals.bloodSugarRandom) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs">
            {gp.allergies.trim() && (
              <span className="inline-flex items-center gap-1.5 font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                <ShieldAlert className="w-3.5 h-3.5" />
                حساسية: {gp.allergies}
              </span>
            )}
            {chronicSummary && (
              <span className="text-slate-700 font-medium">
                <strong className="text-slate-900">التاريخ المزمن: </strong>
                {chronicSummary}
              </span>
            )}
            {gp.vitals.bp && (
              <span className="text-slate-600 tabular-nums">
                آخر ضغط: <strong dir="ltr">{gp.vitals.bp}</strong>
              </span>
            )}
            {gp.vitals.bloodSugarRandom && (
              <span className="text-slate-600 tabular-nums">
                آخر سكر: <strong dir="ltr">{gp.vitals.bloodSugarRandom}</strong>
              </span>
            )}
          </div>
        )}

        {/* Active Specialty / Doctor Controls + 3 Main Workspace Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
          {/* Segmented Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveTab('specialty')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'specialty'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5 text-[var(--hercules-sky,#0f766e)]" />
              ملف التخصص ({activeSpecialtyName})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'general'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
              الملف الطبي العام (التاريخ المرضي والضغط والسكر)
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('other_specialties')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'other_specialties'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-sky-600" />
              ملفات التخصصات الأخرى ({otherSpecialtiesCount})
            </button>
          </div>

          {/* Specialty & Doctor Context Selector */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="التخصص الطبي للجلسة"
              value={activeSpecialtyId}
              onChange={(e) => setActiveSpecialtyId(e.target.value)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700 font-semibold outline-none focus:border-teal-500"
            >
              {(payload?.specialties || []).map((s) => (
                <option key={s.id} value={s.id}>
                  تخصص: {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="الطبيب المعالج"
              value={activeDoctorId}
              onChange={(e) => {
                const docId = e.target.value;
                setActiveDoctorId(docId);
                const doc = payload?.doctors.find((d) => d.id === docId);
                if (doc?.specialtyId) setActiveSpecialtyId(doc.specialtyId);
              }}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700 font-semibold outline-none focus:border-teal-500"
            >
              <option value="">-- الطبيب المعالج --</option>
              {(payload?.doctors || []).map((d) => (
                <option key={d.id} value={d.id}>
                  د. {d.fullName.replace(/^د\.?\s*/, '')} ({d.specialtyName})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* TAB 2: GENERAL MEDICAL PROFILE */}
      {activeTab === 'general' && (
        <div className="print:hidden">
          <GeneralMedicalProfilePanel
            key={patient.id}
            patientId={patient.id}
            patientName={patient.fullName}
            patientGender={patient.gender}
            profile={gp}
            onSaved={(updated) => {
              if (!payload?.clinicalBundle) return;
              setPayload({
                ...payload,
                clinicalBundle: {
                  ...payload.clinicalBundle,
                  patient: {
                    ...payload.clinicalBundle.patient,
                    generalMedicalProfile: updated.generalMedicalProfile,
                    allergies: updated.allergies,
                    chronicDiseases: updated.chronicDiseases,
                  },
                },
              });
            }}
          />
        </div>
      )}

      {/* TAB 3: CROSS-SPECIALTY FILES VIEWER */}
      {activeTab === 'other_specialties' && (
        <div className="print:hidden">
          <CrossSpecialtyFilesPanel
            currentSpecialtyId={activeSpecialtyId}
            currentSpecialtyName={activeSpecialtyName}
            consultations={bundle.consultations}
            medicalEntries={bundle.medicalEntries}
            specialtySummaries={bundle.specialtySummaries}
          />
        </div>
      )}

      {/* TAB 1: ACTIVE SPECIALTY MEDICAL FILE */}
      {activeTab === 'specialty' && (
        <div className="print:hidden grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Main Clinical Form (8 cols) */}
          <div className="lg:col-span-8 min-w-0 space-y-5">
            {visitBanner && (
              <div
                className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium ${
                  visitBanner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {visitBanner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{visitBanner.text}</span>
              </div>
            )}

            {/* 1. Visit Vitals Bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>العلامات الحيوية للكشف الحالي (تُحدّث تلقائياً بالملف العام عند الحفظ)</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setVitals({
                      bp: gp.vitals.bp || '',
                      hr: gp.vitals.pulse || '',
                      temp: gp.vitals.temp || '',
                      spo2: gp.vitals.spo2 || '',
                      sugar: gp.vitals.bloodSugarRandom || '',
                      weight: gp.vitals.weightKg || '',
                    })
                  }
                  className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer shrink-0"
                >
                  سحب آخر قياسات من الملف العام
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">الضغط (BP)</label>
                  <input
                    dir="ltr"
                    placeholder="120/80"
                    value={vitals.bp}
                    onChange={(e) => setVitals({ ...vitals, bp: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">النبض (HR)</label>
                  <input
                    dir="ltr"
                    placeholder="78"
                    value={vitals.hr}
                    onChange={(e) => setVitals({ ...vitals, hr: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">الحرارة (°C)</label>
                  <input
                    dir="ltr"
                    placeholder="37.0"
                    value={vitals.temp}
                    onChange={(e) => setVitals({ ...vitals, temp: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">الأكسجين %</label>
                  <input
                    dir="ltr"
                    placeholder="98%"
                    value={vitals.spo2}
                    onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">السكر</label>
                  <input
                    dir="ltr"
                    placeholder="110"
                    value={vitals.sugar}
                    onChange={(e) => setVitals({ ...vitals, sugar: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="text-slate-600 font-medium block mb-1">الوزن (Kg)</label>
                  <input
                    dir="ltr"
                    placeholder="75"
                    value={vitals.weight}
                    onChange={(e) => setVitals({ ...vitals, weight: e.target.value })}
                    className="w-full min-w-0 border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-left tabular-nums outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            {/* 2. Dynamic Specialty-Specific Template Form */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h2 className="font-bold text-slate-900 text-sm flex items-start gap-2">
                    <ClipboardList className="w-4 h-4 text-[var(--hercules-sky,#0f766e)] shrink-0 mt-0.5" />
                    <span>{activeTemplate.titleAr} — ({activeSpecialtyName})</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeTemplate.subtitleAr}
                  </p>
                </div>
                {editingConsultationId && (
                  <button
                    type="button"
                    onClick={startNewVisitForm}
                    className="text-xs font-bold text-teal-700 hover:underline cursor-pointer shrink-0"
                  >
                    + بدء كشف جديد لهذا المريض
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeTemplate.fields.map((field) => {
                  const val = specialtyData[field.key];
                  const colSpan = field.span === 2 ? 'md:col-span-2 min-w-0' : 'min-w-0';

                  if (field.type === 'dental_chart') {
                    return (
                      <div key={field.key} className={`${colSpan} space-y-2.5`}>
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-700">
                            {field.label}
                          </label>
                          {selectedTeeth.length > 0 && (
                            <span className="text-xs font-bold text-teal-700 tabular-nums">
                              الأسنان المحددة: {selectedTeeth.join('، ')}
                            </span>
                          )}
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5 overflow-x-auto">
                          {/* Upper Arch */}
                          <div className="flex items-center justify-center gap-3 min-w-[520px]" dir="ltr">
                            <div className="flex gap-1">
                              {ADULT_TEETH_UPPER_RIGHT.map((t) => {
                                const active = selectedTeeth.includes(t);
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => toggleTooth(t)}
                                    className={`w-7 h-8 rounded-md text-xs font-bold border transition cursor-pointer tabular-nums ${
                                      active
                                        ? 'bg-teal-600 text-white border-teal-700'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400'
                                    }`}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="w-px h-7 bg-slate-300" />
                            <div className="flex gap-1">
                              {ADULT_TEETH_UPPER_LEFT.map((t) => {
                                const active = selectedTeeth.includes(t);
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => toggleTooth(t)}
                                    className={`w-7 h-8 rounded-md text-xs font-bold border transition cursor-pointer tabular-nums ${
                                      active
                                        ? 'bg-teal-600 text-white border-teal-700'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400'
                                    }`}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="border-t border-dashed border-slate-300" />
                          {/* Lower Arch */}
                          <div className="flex items-center justify-center gap-3 min-w-[520px]" dir="ltr">
                            <div className="flex gap-1">
                              {ADULT_TEETH_LOWER_RIGHT.map((t) => {
                                const active = selectedTeeth.includes(t);
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => toggleTooth(t)}
                                    className={`w-7 h-8 rounded-md text-xs font-bold border transition cursor-pointer tabular-nums ${
                                      active
                                        ? 'bg-teal-600 text-white border-teal-700'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400'
                                    }`}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="w-px h-7 bg-slate-300" />
                            <div className="flex gap-1">
                              {ADULT_TEETH_LOWER_LEFT.map((t) => {
                                const active = selectedTeeth.includes(t);
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => toggleTooth(t)}
                                    className={`w-7 h-8 rounded-md text-xs font-bold border transition cursor-pointer tabular-nums ${
                                      active
                                        ? 'bg-teal-600 text-white border-teal-700'
                                        : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400'
                                    }`}
                                  >
                                    {t}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  if (field.type === 'select') {
                    return (
                      <div key={field.key} className={colSpan}>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          {field.label}
                        </label>
                        <select
                          value={String(val || '')}
                          onChange={(e) =>
                            setSpecialtyData((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-teal-500"
                        >
                          <option value="">-- اختر --</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  }

                  if (field.type === 'textarea') {
                    return (
                      <div key={field.key} className={colSpan}>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          {field.label}
                        </label>
                        <textarea
                          rows={2}
                          dir={field.dir || 'rtl'}
                          placeholder={field.placeholder}
                          value={String(val || '')}
                          onChange={(e) =>
                            setSpecialtyData((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="w-full border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={field.key} className={colSpan}>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        {field.label}
                      </label>
                      <input
                        type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
                        step={field.type === 'number' ? 'any' : undefined}
                        dir={field.dir || 'rtl'}
                        placeholder={field.placeholder}
                        value={String(val || '')}
                        onChange={(e) =>
                          setSpecialtyData((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Chief Complaint & Diagnosis */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <FileText className="w-4 h-4 text-blue-600" />
                الشكوى الرئيسية والتشخيص الطبي
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    شكوى المريض والأعراض (Chief Complaint)
                  </label>
                  <textarea
                    rows={3}
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    placeholder="اكتب الأعراض والشكوى الرئيسية للمريض..."
                    className="w-full border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    التشخيص الطبي (Diagnosis)
                  </label>
                  <textarea
                    rows={3}
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="التشخيص المبدئي أو النهائي للحالة..."
                    className="w-full border border-slate-200 rounded-lg p-2.5 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            {/* 4. Prescription (Rx) Builder */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Pill className="w-4 h-4 text-emerald-600" />
                  الروشتة الطبية (Rx)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeTemplate.quickPrescriptions.map((t, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => addMed(t)}
                      className="text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-md border border-emerald-200 cursor-pointer"
                    >
                      + {t.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <input
                  dir="ltr"
                  placeholder="اسم الدواء والتركيز..."
                  value={newMed.name}
                  onChange={(e) =>
                    setNewMed({ ...newMed, name: e.target.value })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm outline-none focus:border-teal-500"
                />
                <input
                  placeholder="الجرعة (قرص كل 12 ساعة)"
                  value={newMed.dose}
                  onChange={(e) =>
                    setNewMed({ ...newMed, dose: e.target.value })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm outline-none focus:border-teal-500"
                />
                <input
                  placeholder="المدة (7 أيام)"
                  value={newMed.duration}
                  onChange={(e) =>
                    setNewMed({ ...newMed, duration: e.target.value })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm outline-none focus:border-teal-500"
                />
                <button
                  type="button"
                  onClick={() => addMed(newMed)}
                  className="bg-slate-800 hover:bg-slate-900 text-white rounded-lg p-2 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> إضافة للروشتة
                </button>
              </div>

              {meds.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-slate-50 text-slate-600 text-xs">
                      <tr>
                        <th className="p-2.5">الدواء</th>
                        <th className="p-2.5">الجرعة</th>
                        <th className="p-2.5">المدة</th>
                        <th className="p-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {meds.map((m, i) => (
                        <tr key={i}>
                          <td className="p-2.5 font-semibold" dir="ltr">
                            {m.name}
                          </td>
                          <td className="p-2.5">{m.dose}</td>
                          <td className="p-2.5">{m.duration}</td>
                          <td className="p-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setMeds(meds.filter((_, idx) => idx !== i))
                              }
                              className="text-rose-500 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    تعليمات وملاحظات للمريض
                  </label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="مثال: الراحة التامة وشرب سوائل دافئة مع إحضار التحاليل..."
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    موعد المتابعة القادمة (اختياري)
                  </label>
                  <input
                    value={nextVisit}
                    onChange={(e) => setNextVisit(e.target.value)}
                    placeholder="مثال: بعد أسبوع / 2026-12-30"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            {/* 5. Lab & Radiology Orders */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <FlaskConical className="w-4 h-4 text-indigo-600" />
                طلبات التحاليل والأشعة (تُحفظ تلقائياً في الملف الطبي للمريض)
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                <select
                  value={newOrder.category}
                  onChange={(e) =>
                    setNewOrder({
                      ...newOrder,
                      category: e.target.value === 'RADIOLOGY' ? 'RADIOLOGY' : 'LAB',
                    })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm bg-white outline-none focus:border-teal-500"
                >
                  <option value="LAB">تحليل معملي (Lab)</option>
                  <option value="RADIOLOGY">أشعة وتصوير (Radiology)</option>
                </select>
                <input
                  placeholder="اسم التحليل أو الأشعة (مثال: CBC / أشعة بانوراما)"
                  value={newOrder.title}
                  onChange={(e) =>
                    setNewOrder({ ...newOrder, title: e.target.value })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm outline-none focus:border-teal-500"
                />
                <input
                  placeholder="ملاحظات للتحضير..."
                  value={newOrder.notes}
                  onChange={(e) =>
                    setNewOrder({ ...newOrder, notes: e.target.value })
                  }
                  className="border border-slate-200 rounded-lg p-2 text-sm outline-none focus:border-teal-500"
                />
                <button
                  type="button"
                  onClick={addOrder}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg p-2 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> إضافة طلب
                </button>
              </div>

              {orders.length > 0 && (
                <div className="space-y-2">
                  {orders.map((o, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
                    >
                      <div>
                        <strong className="text-slate-900">
                          {o.category === 'RADIOLOGY' ? 'أشعة: ' : 'تحليل: '}
                          {o.title}
                        </strong>
                        {o.notes && (
                          <span className="text-slate-500 mr-2">· {o.notes}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setOrders(orders.filter((_, idx) => idx !== i))
                        }
                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 6. Services Forwarded to Reception Billing */}
            {relevantServices.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-2 border-b border-slate-100 pb-2">
                  <Receipt className="w-4 h-4 text-amber-600" />
                  خدمات وإجراءات إضافية تم تنفيذها (تحوّل تلقائياً للاستقبال للفوترة)
                </div>
                <div className="flex flex-wrap gap-2">
                  {relevantServices.map((s) => {
                    const active = selectedServices.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleService(s.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer tabular-nums ${
                          active
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {s.name} ({s.price} ج.م)
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Save Bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              {activeAppointment ? (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markCompleted}
                    onChange={(e) => setMarkCompleted(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600"
                  />
                  <span>إنهاء الموعد وتحديث حالته إلى &quot;مكتمل&quot; بعد الحفظ</span>
                </label>
              ) : (
                <span className="text-xs text-slate-500">
                  سيُحفظ الكشف مباشرة في سجل تخصص <strong>{activeSpecialtyName}</strong> للمريض
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRxPrintModal(true)}
                  className="px-4 py-2.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  معاينة وطباعة الروشتة A5
                </button>
                <button
                  type="button"
                  disabled={savingVisit}
                  onClick={handleSaveVisit}
                  className="px-5 py-2.5 rounded-lg bg-[var(--hercules-sky,#0f766e)] hover:opacity-95 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingVisit
                    ? 'جاري الحفظ...'
                    : editingConsultationId
                    ? 'حفظ تعديلات الكشف الطبي'
                    : 'حفظ الكشف والروشتة'}
                </button>
              </div>
            </div>
          </div>

          {/* Side Column (4 cols): Quick General Snapshot + Same-Specialty History + Other Specialties Quick Jump */}
          <div className="lg:col-span-4 min-w-0 space-y-5">
            {/* Quick General Medical Snapshot */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-1.5 min-w-0">
                  <HeartPulse className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>ملخص الملف الطبي العام</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('general')}
                  className="text-xs font-bold text-teal-700 hover:underline cursor-pointer shrink-0"
                >
                  تعديل ←
                </button>
              </div>
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex flex-wrap justify-between gap-2">
                  <span>ضغط الدم المرتفع:</span>
                  <strong className={gp.conditions.hypertension ? 'text-rose-700' : 'text-slate-700'}>
                    {gp.conditions.hypertension ? 'نعم' : 'لا'}
                  </strong>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span>السكري:</span>
                  <strong className={gp.conditions.diabetes ? 'text-rose-700' : 'text-slate-700'}>
                    {gp.conditions.diabetes
                      ? gp.conditions.diabetesType || 'نعم'
                      : 'لا'}
                  </strong>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span>فصيلة الدم:</span>
                  <strong dir="ltr">{gp.bloodType || 'غير محددة'}</strong>
                </div>
                <div className="pt-1 border-t border-slate-100">
                  <span className="text-slate-500 block">الحساسية:</span>
                  <strong className={gp.allergies ? 'text-rose-700' : 'text-slate-600'}>
                    {gp.allergies || 'لا توجد حساسية مسجلة'}
                  </strong>
                </div>
                {gp.currentMedications && (
                  <div className="pt-1 border-t border-slate-100">
                    <span className="text-slate-500 block">الأدوية المزمنة:</span>
                    <p className="text-slate-800 mt-0.5 whitespace-pre-wrap break-words">
                      {gp.currentMedications}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Same-Specialty Past Visits */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-1.5 min-w-0">
                  <Clock className="w-4 h-4 text-[var(--hercules-sky,#0f766e)] shrink-0" />
                  <span>زيارات {activeSpecialtyName} السابقة ({sameSpecialtyConsultations.length})</span>
                </div>
              </div>
              {sameSpecialtyConsultations.length === 0 ? (
                <p className="text-xs text-slate-400">
                  هذه أول زيارة مسجلة للمريض في تخصص {activeSpecialtyName}.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {sameSpecialtyConsultations.map((c) => {
                    const isEditing = editingConsultationId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`p-3 rounded-lg border text-xs space-y-1 transition ${
                          isEditing
                            ? 'bg-teal-50/70 border-teal-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-800 tabular-nums">
                            {new Date(c.createdAt).toLocaleDateString('ar-EG')}
                          </span>
                          <button
                            type="button"
                            onClick={() => loadExistingVisitToEditor(c)}
                            className="text-teal-700 font-bold hover:underline cursor-pointer shrink-0"
                          >
                            {isEditing ? 'قيد التعديل' : 'فتح'}
                          </button>
                        </div>
                        <div className="text-slate-600">
                          الطبيب: {c.doctorName}
                        </div>
                        {c.diagnosis && (
                          <div className="text-slate-800 font-medium line-clamp-2">
                            التشخيص: {c.diagnosis}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Other Specialties Quick Overview Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="font-bold text-slate-800 text-sm flex items-center gap-1.5 min-w-0">
                  <FolderOpen className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>ملفات التخصصات الأخرى ({otherSpecialtiesCount})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('other_specialties')}
                  className="text-xs font-bold text-sky-700 hover:underline cursor-pointer shrink-0"
                >
                  عرض الكل ←
                </button>
              </div>
              {otherSpecialtiesCount === 0 ? (
                <p className="text-xs text-slate-400">
                  لا توجد زيارات مسجلة للمريض في تخصصات أخرى حتى الآن.
                </p>
              ) : (
                <div className="space-y-2">
                  {bundle.specialtySummaries
                    .filter((s) =>
                      activeSpecialtyId
                        ? s.specialtyId !== activeSpecialtyId
                        : s.specialtyName !== activeSpecialtyName
                    )
                    .map((s) => (
                      <button
                        key={s.specialtyId || s.specialtyName}
                        type="button"
                        onClick={() => setActiveTab('other_specialties')}
                        className="w-full text-right p-2.5 rounded-lg bg-slate-50 hover:bg-sky-50/70 border border-slate-200 transition flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800">
                            عيادة {s.specialtyName}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {s.consultationsCount} كشف · {s.entriesCount} تقرير/تحليل
                          </div>
                        </div>
                        <span className="text-sky-700 font-bold shrink-0">عرض ←</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* A5 Prescription Preview & Print Modal (with Integrated Invoice Option) */}
      <PrescriptionPrintModal
        isOpen={showRxPrintModal}
        onClose={() => setShowRxPrintModal(false)}
        profile={payload?.centerSettings?.profile}
        printTemplates={payload?.centerSettings?.printTemplates}
        currencyCode={payload?.centerSettings?.numbering?.currency || 'EGP'}
        data={prescriptionSheetData}
        availableInvoices={availableRxInvoices}
      />
    </div>
  );
}
