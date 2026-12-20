'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileHeart,
  FileText,
  FlaskConical,
  HeartPulse,
  Pencil,
  Pill,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface MedicalEntryItem {
  id: string;
  source?: 'ENTRY' | 'CONSULTATION';
  patientId: string;
  patientName: string;
  patientFileNumber: string;
  patientPhone: string;
  doctorId: string;
  doctorName: string;
  specialtyId: string;
  specialtyName: string;
  category: string;
  title: string;
  summary: string;
  resultValue: string;
  attachmentUrl: string;
  status: string;
  recordDate: string;
  createdAt: string;
}

export interface PatientSummaryOption {
  id: string;
  fullName: string;
  fileNumber: string;
  phone: string;
  gender: string;
  allergies: string;
  chronicDiseases: string;
}

export interface SimpleOption {
  id: string;
  name: string;
  specialtyId?: string;
}

const CATEGORY_META: Record<
  string,
  { label: string; badgeClass: string; icon: 'specialty' | 'rad' | 'lab' | 'rx' }
> = {
  SPECIALTY_NOTE: {
    label: 'تخصص وكشف',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: 'specialty',
  },
  RADIOLOGY: {
    label: 'أشعة وفحوصات تصويرية',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: 'rad',
  },
  LAB: {
    label: 'تحاليل مخبرية',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: 'lab',
  },
  PRESCRIPTION: {
    label: 'روشتة وعلاج',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: 'rx',
  },
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  PENDING: {
    label: 'بانتظار النتيجة',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  COMPLETED: {
    label: 'مكتمل',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  REVIEWED: {
    label: 'تمت المراجعة الطبية',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export default function MedicalFileClient({
  initialEntries = [],
  consultationEntries = [],
  patients = [],
  doctors = [],
  specialties = [],
}: {
  initialEntries: MedicalEntryItem[];
  consultationEntries: MedicalEntryItem[];
  patients: PatientSummaryOption[];
  doctors: SimpleOption[];
  specialties: SimpleOption[];
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<MedicalEntryItem[]>(initialEntries);

  // Filters
  const [selectedPatientId, setSelectedPatientId] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [specialtyFilter, setSpecialtyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [doctorId, setDoctorId] = useState('');
  const [specialtyId, setSpecialtyId] = useState('');
  const [category, setCategory] = useState('SPECIALTY_NOTE');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [resultValue, setResultValue] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [status, setStatus] = useState('COMPLETED');
  const [recordDate, setRecordDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setEntries(initialEntries);
  }, [initialEntries]);

  const showFeedback = (kind: 'success' | 'error', text: string) => {
    setFeedback({ type: kind, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const combinedItems = useMemo(() => {
    const manual = entries.map((e) => ({ ...e, source: 'ENTRY' as const }));
    const emr = consultationEntries.map((c) => ({
      ...c,
      source: 'CONSULTATION' as const,
    }));
    return [...manual, ...emr].sort((a, b) =>
      b.recordDate.localeCompare(a.recordDate) ||
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [entries, consultationEntries]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedItems.filter((item) => {
      if (selectedPatientId !== 'ALL' && item.patientId !== selectedPatientId) {
        return false;
      }
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      if (specialtyFilter !== 'ALL' && item.specialtyName !== specialtyFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && item.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = [
          item.patientName,
          item.patientFileNumber,
          item.title,
          item.summary,
          item.resultValue,
          item.doctorName,
          item.specialtyName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    combinedItems,
    selectedPatientId,
    categoryFilter,
    specialtyFilter,
    statusFilter,
    searchQuery,
  ]);

  const stats = useMemo(() => {
    return {
      total: filteredItems.length,
      radiology: filteredItems.filter((i) => i.category === 'RADIOLOGY').length,
      lab: filteredItems.filter((i) => i.category === 'LAB').length,
      prescriptions: filteredItems.filter((i) => i.category === 'PRESCRIPTION')
        .length,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    selectedPatientId !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    specialtyFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    Boolean(searchQuery.trim());

  const resetFilters = () => {
    setSelectedPatientId('ALL');
    setCategoryFilter('ALL');
    setSpecialtyFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const openCreateModal = (defaultCat = 'SPECIALTY_NOTE') => {
    setEditingId(null);
    setPatientId(
      selectedPatientId !== 'ALL' ? selectedPatientId : patients[0]?.id || ''
    );
    setDoctorId('');
    setSpecialtyId('');
    setCategory(defaultCat);
    setTitle('');
    setSummary('');
    setResultValue('');
    setAttachmentUrl('');
    setStatus('COMPLETED');
    setRecordDate(new Date().toISOString().slice(0, 10));
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: MedicalEntryItem) => {
    setEditingId(item.id);
    setPatientId(item.patientId);
    setDoctorId(item.doctorId);
    setSpecialtyId(item.specialtyId);
    setCategory(item.category);
    setTitle(item.title);
    setSummary(item.summary);
    setResultValue(item.resultValue);
    setAttachmentUrl(item.attachmentUrl);
    setStatus(item.status);
    setRecordDate(item.recordDate || new Date().toISOString().slice(0, 10));
    setModalError('');
    setShowModal(true);
  };

  const handleDoctorChange = (nextDoctorId: string) => {
    setDoctorId(nextDoctorId);
    const doc = doctors.find((d) => d.id === nextDoctorId);
    if (doc?.specialtyId && !specialtyId) {
      setSpecialtyId(doc.specialtyId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!patientId) {
      setModalError('يرجى اختيار المريض');
      return;
    }
    if (!title.trim()) {
      setModalError('يرجى إدخال عنوان الفحص أو السجل الطبي');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/medical-file', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          patientId,
          doctorId: doctorId || null,
          specialtyId: specialtyId || null,
          category,
          title: title.trim(),
          summary: summary.trim(),
          resultValue: resultValue.trim(),
          attachmentUrl: attachmentUrl.trim(),
          status,
          recordDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ السجل الطبي');
        return;
      }

      if (editingId) {
        setEntries((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث السجل الطبي بنجاح');
      } else {
        setEntries((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم إضافة السجل إلى الملف الطبي للمريض');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/patients/medical-file?id=${encodeURIComponent(id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف السجل');
        return;
      }
      setEntries((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف السجل من الملف الطبي');
      router.refresh();
    } catch {
      showFeedback('error', 'حدث خطأ أثناء الحذف');
    } finally {
      setBusyId(null);
    }
  };

  const renderCategoryIcon = (cat: string) => {
    if (cat === 'RADIOLOGY') return <ScanLine className="w-4 h-4" />;
    if (cat === 'LAB') return <FlaskConical className="w-4 h-4" />;
    if (cat === 'PRESCRIPTION') return <Pill className="w-4 h-4" />;
    return <Stethoscope className="w-4 h-4" />;
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FileHeart className="w-6 h-6 text-sky-600" />
            الملف الطبي الشامل للمرضى
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            متابعة تاريخ الكشوفات حسب التخصص، الأشعة، التحاليل المخبرية، والروشتات العلاجية
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          إضافة سجل طبي جديد
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${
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
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Selected Patient Clinical Alert Strip */}
      {selectedPatient && (
        <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center font-bold text-base">
              {selectedPatient.fullName.slice(0, 1)}
            </div>
            <div>
              <div className="font-bold text-slate-900">
                {selectedPatient.fullName}
                <span className="mr-2 text-xs font-mono text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md">
                  {selectedPatient.fileNumber}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5 font-mono">
                {selectedPatient.phone}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="font-semibold">الحساسية:</span>
              <span>{selectedPatient.allergies || 'لا يوجد مسجل'}</span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-1.5">
              <HeartPulse className="w-3.5 h-3.5" />
              <span className="font-semibold">الأمراض المزمنة:</span>
              <span>{selectedPatient.chronicDiseases || 'لا يوجد مسجل'}</span>
            </div>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي السجلات الطبية
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">شامل الكشوفات والفحوصات</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              الأشعة والتصوير
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {stats.radiology}
          </div>
          <div className="mt-1 text-xs text-slate-500">أشعة سينية، سونار، مقطعية</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              التحاليل المخبرية
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FlaskConical className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.lab}
          </div>
          <div className="mt-1 text-xs text-slate-500">نتائج المعمل والتحاليل</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              الروشتات العلاجية
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Pill className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {stats.prescriptions}
          </div>
          <div className="mt-1 text-xs text-slate-500">الوصفات والأدوية المقررة</div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'SPECIALTY_NOTE', label: 'تخصصات وكشوفات' },
              { id: 'RADIOLOGY', label: 'الأشعة' },
              { id: 'LAB', label: 'التحاليل' },
              { id: 'PRESCRIPTION', label: 'الروشتات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث في التشخيص، التحليل، الدواء..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل المرضى ({patients.length})</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.fileNumber})
              </option>
            ))}
          </select>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل التخصصات</option>
            {specialties.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل الحالات</option>
            <option value="PENDING">بانتظار النتيجة</option>
            <option value="COMPLETED">مكتمل</option>
            <option value="REVIEWED">تمت المراجعة الطبية</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">المريض</th>
                <th className="py-3.5 px-4">القسم / النوع</th>
                <th className="py-3.5 px-4">التفاصيل الطبية والنتيجة</th>
                <th className="py-3.5 px-4">الطبيب والتخصص</th>
                <th className="py-3.5 px-4">التاريخ</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <FileHeart className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد سجلات طبية مطابقة للفلتر الحالي'
                          : 'لا توجد سجلات طبية مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        يمكنك إضافة تقارير الأشعة والتحاليل والروشتات عبر زر &quot;إضافة سجل طبي جديد&quot;
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const catMeta =
                    CATEGORY_META[item.category] || CATEGORY_META.SPECIALTY_NOTE;
                  const statusMeta =
                    STATUS_META[item.status] || STATUS_META.COMPLETED;
                  const isBusy = busyId === item.id;

                  return (
                    <tr
                      key={`${item.source}-${item.id}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {item.patientName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5">
                          {item.patientFileNumber}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${catMeta.badgeClass}`}
                        >
                          {renderCategoryIcon(item.category)}
                          {catMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-semibold text-slate-900">
                          {item.title}
                        </div>
                        {item.summary && (
                          <div className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                            {item.summary}
                          </div>
                        )}
                        {item.resultValue && (
                          <div className="text-xs font-semibold text-sky-700 mt-1">
                            النتيجة: {item.resultValue}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-800">
                          {item.doctorName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {item.specialtyName}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {item.recordDate || '—'}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        {item.source === 'CONSULTATION' ? (
                          <div className="text-center text-xs text-slate-400">
                            سجل كشف EMR
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(item)}
                              title="تعديل"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            {confirmDeleteId === item.id ? (
                              <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDelete(item.id)}
                                  className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <span className="text-rose-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-xs text-slate-600 hover:underline cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="حذف"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <FileHeart className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل سجل طبي' : 'إضافة سجل جديد للملف الطبي'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    توثيق الأشعة، التحاليل المخبرية، الروشتات، أو ملاحظات التخصصات
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {modalError && (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    المريض *
                  </label>
                  <select
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    required
                    disabled={Boolean(editingId)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white disabled:bg-slate-50"
                  >
                    <option value="">اختر المريض...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} — {p.fileNumber} ({p.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تصنيف السجل *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="SPECIALTY_NOTE">تخصص وكشف سريري</option>
                    <option value="RADIOLOGY">أشعة وفحوصات تصويرية</option>
                    <option value="LAB">تحاليل مخبرية</option>
                    <option value="PRESCRIPTION">روشتة وعلاج دوائي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تاريخ الفحص / السجل *
                  </label>
                  <input
                    type="date"
                    required
                    value={recordDate}
                    onChange={(e) => setRecordDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الطبيب المعالج (اختياري)
                  </label>
                  <select
                    value={doctorId}
                    onChange={(e) => handleDoctorChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="">غير محدد</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    التخصص (اختياري)
                  </label>
                  <select
                    value={specialtyId}
                    onChange={(e) => setSpecialtyId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="">عام</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عنوان الفحص / الروشتة / التقرير *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: تحليل صورة دم كاملة CBC / أشعة بانوراما / روشتة متابعة"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    النتيجة / القراءة المختصرة
                  </label>
                  <input
                    type="text"
                    value={resultValue}
                    onChange={(e) => setResultValue(e.target.value)}
                    placeholder="مثال: طبيعي / Hb 13.4 g/dL"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    حالة السجل
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="PENDING">بانتظار النتيجة</option>
                    <option value="COMPLETED">مكتمل</option>
                    <option value="REVIEWED">تمت المراجعة الطبية</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    التفاصيل السريرية / الجرعات / التوصيات
                  </label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="اكتب التشخيص أو تفاصيل الأشعة والتحاليل أو الأدوية والجرعات..."
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none resize-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    رابط تقرير مرفق (اختياري)
                  </label>
                  <input
                    type="url"
                    value={attachmentUrl}
                    onChange={(e) => setAttachmentUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving
                    ? 'جاري الحفظ...'
                    : editingId
                    ? 'حفظ التعديلات'
                    : 'حفظ في الملف الطبي'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
