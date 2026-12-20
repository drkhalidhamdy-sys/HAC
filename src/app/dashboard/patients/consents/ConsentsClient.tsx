'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileSignature,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';

export interface ConsentItem {
  id: string;
  patientId: string;
  patientName: string;
  patientFileNumber: string;
  patientPhone: string;
  doctorId: string;
  doctorName: string;
  consentType: string;
  title: string;
  procedureName: string;
  status: string;
  signedByName: string;
  signerRelation: string;
  witnessName: string;
  signedAt: string;
  notes: string;
  createdAt: string;
}

export interface SimplePatientOption {
  id: string;
  fullName: string;
  fileNumber: string;
  phone: string;
}

export interface SimpleDoctorOption {
  id: string;
  fullName: string;
}

const CONSENT_TYPE_META: Record<string, { label: string; badgeClass: string }> = {
  PROCEDURE: {
    label: 'إجراء طبي / جراحي',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  ANESTHESIA: {
    label: 'موافقة تخدير',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  PRIVACY: {
    label: 'سرية وبيانات طبية',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  FINANCIAL: {
    label: 'إقرار مالي وتكلفة',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DISCHARGE: {
    label: 'إقرار خروج على المسؤولية',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  PENDING: {
    label: 'بانتظار التوقيع',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  SIGNED: {
    label: 'موقّع ومعتمد',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  DECLINED: {
    label: 'مرفوض',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  EXPIRED: {
    label: 'منتهي الصلاحية',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export default function ConsentsClient({
  initialItems = [],
  patients = [],
  doctors = [],
}: {
  initialItems: ConsentItem[];
  patients: SimplePatientOption[];
  doctors: SimpleDoctorOption[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<ConsentItem[]>(initialItems);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [patientFilter, setPatientFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Add/Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [patientId, setPatientId] = useState(patients[0]?.id || '');
  const [doctorId, setDoctorId] = useState('');
  const [consentType, setConsentType] = useState('PROCEDURE');
  const [title, setTitle] = useState('');
  const [procedureName, setProcedureName] = useState('');
  const [status, setStatus] = useState('SIGNED');
  const [signedByName, setSignedByName] = useState('');
  const [signerRelation, setSignerRelation] = useState('المريض نفسه');
  const [witnessName, setWitnessName] = useState('');
  const [signedAt, setSignedAt] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Print preview modal
  const [previewItem, setPreviewItem] = useState<ConsentItem | null>(null);

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const showFeedback = (kind: 'success' | 'error', text: string) => {
    setFeedback({ type: kind, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (patientFilter !== 'ALL' && item.patientId !== patientFilter) return false;
      if (typeFilter !== 'ALL' && item.consentType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.patientName,
          item.patientFileNumber,
          item.title,
          item.procedureName,
          item.doctorName,
          item.signedByName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, patientFilter, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    return {
      total: filteredItems.length,
      signed: filteredItems.filter((i) => i.status === 'SIGNED').length,
      pending: filteredItems.filter((i) => i.status === 'PENDING').length,
      declinedOrExpired: filteredItems.filter(
        (i) => i.status === 'DECLINED' || i.status === 'EXPIRED'
      ).length,
    };
  }, [filteredItems]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    patientFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchQuery('');
    setPatientFilter('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
  };

  const openCreateModal = () => {
    const defaultPatient =
      patientFilter !== 'ALL'
        ? patients.find((p) => p.id === patientFilter)
        : patients[0];
    setEditingId(null);
    setPatientId(defaultPatient?.id || '');
    setDoctorId('');
    setConsentType('PROCEDURE');
    setTitle('');
    setProcedureName('');
    setStatus('SIGNED');
    setSignedByName(defaultPatient?.fullName || '');
    setSignerRelation('المريض نفسه');
    setWitnessName('');
    setSignedAt(new Date().toISOString().slice(0, 10));
    setNotes('');
    setModalError('');
    setShowModal(true);
  };

  const openEditModal = (item: ConsentItem) => {
    setEditingId(item.id);
    setPatientId(item.patientId);
    setDoctorId(item.doctorId);
    setConsentType(item.consentType);
    setTitle(item.title);
    setProcedureName(item.procedureName);
    setStatus(item.status);
    setSignedByName(item.signedByName);
    setSignerRelation(item.signerRelation || 'المريض نفسه');
    setWitnessName(item.witnessName);
    setSignedAt(item.signedAt);
    setNotes(item.notes);
    setModalError('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!patientId) {
      setModalError('يرجى اختيار المريض');
      return;
    }
    if (!title.trim()) {
      setModalError('يرجى إدخال عنوان الموافقة أو الإقرار');
      return;
    }

    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/consents', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId || undefined,
          patientId,
          doctorId: doctorId || null,
          consentType,
          title: title.trim(),
          procedureName: procedureName.trim(),
          status,
          signedByName: signedByName.trim(),
          signerRelation: signerRelation.trim(),
          witnessName: witnessName.trim(),
          signedAt: signedAt || null,
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'تعذر حفظ الإقرار');
        return;
      }

      if (editingId) {
        setItems((prev) =>
          prev.map((row) => (row.id === editingId ? data.item : row))
        );
        showFeedback('success', 'تم تحديث الموافقة/الإقرار بنجاح');
      } else {
        setItems((prev) => [data.item, ...prev]);
        showFeedback('success', 'تم تسجيل الموافقة/الإقرار بنجاح');
      }

      setShowModal(false);
      router.refresh();
    } catch {
      setModalError('تعذر الاتصال بالخادم');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSign = async (item: ConsentItem) => {
    setBusyId(item.id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/patients/consents', {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          status: 'SIGNED',
          signedByName: item.signedByName || item.patientName,
          signedAt: new Date().toISOString().slice(0, 10),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر اعتماد التوقيع');
        return;
      }
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? data.item : row))
      );
      showFeedback('success', 'تم اعتماد توقيع الإقرار بنجاح');
      router.refresh();
    } catch {
      showFeedback('error', 'حدث خطأ أثناء التحديث');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/patients/consents?id=${encodeURIComponent(id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'تعذر حذف الإقرار');
        return;
      }
      setItems((prev) => prev.filter((row) => row.id !== id));
      setConfirmDeleteId(null);
      showFeedback('success', 'تم حذف الإقرار بنجاح');
      router.refresh();
    } catch {
      showFeedback('error', 'حدث خطأ أثناء الحذف');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <FileSignature className="w-6 h-6 text-sky-600" />
            الموافقات والإقرارات الطبية
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            توثيق موافقات الإجراءات الطبية والتخدير والإقرارات المالية والخصوصية مع إمكانية الطباعة
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          تسجيل موافقة أو إقرار
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium print:hidden ${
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:hidden">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي النماذج المسجلة
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">إقرارات وموافقات مرضى</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              موقّعة ومعتمدة
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {stats.signed}
          </div>
          <div className="mt-1 text-xs text-slate-500">مكتملة التوقيع والتوثيق</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              بانتظار التوقيع
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-amber-700 font-mono tabular-nums">
            {stats.pending}
          </div>
          <div className="mt-1 text-xs text-slate-500">تحتاج استيفاء توقيع المريض</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              مرفوضة / منتهية
            </span>
            <span className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <XCircle className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-rose-700 font-mono tabular-nums">
            {stats.declinedOrExpired}
          </div>
          <div className="mt-1 text-xs text-slate-500">تتطلب متابعة أو تجديد</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-100 border border-slate-200/70">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'SIGNED', label: 'موقّع' },
              { id: 'PENDING', label: 'بانتظار التوقيع' },
              { id: 'DECLINED', label: 'مرفوض' },
              { id: 'EXPIRED', label: 'منتهي' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === tab.id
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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالمريض، عنوان الإقرار، الإجراء..."
              className="w-full pr-9 pl-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <select
            value={patientFilter}
            onChange={(e) => setPatientFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل المرضى</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.fileNumber})
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-sky-500 focus:outline-none"
          >
            <option value="ALL">كل أنواع الإقرارات</option>
            {Object.entries(CONSENT_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden print:hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">المريض</th>
                <th className="py-3.5 px-4">نوع الإقرار</th>
                <th className="py-3.5 px-4">العنوان والإجراء</th>
                <th className="py-3.5 px-4">الموقّع والطبيب</th>
                <th className="py-3.5 px-4">تاريخ التوقيع</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <FileSignature className="w-10 h-10 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">
                        {hasActiveFilters
                          ? 'لا توجد موافقات مطابقة للفلتر الحالي'
                          : 'لا توجد موافقات أو إقرارات مسجلة حتى الآن'}
                      </p>
                      <p className="text-xs text-slate-500">
                        اضغط على &quot;تسجيل موافقة أو إقرار&quot; لإضافة أول نموذج
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const typeMeta =
                    CONSENT_TYPE_META[item.consentType] ||
                    CONSENT_TYPE_META.PROCEDURE;
                  const statusMeta =
                    STATUS_META[item.status] || STATUS_META.PENDING;
                  const isBusy = busyId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {item.patientName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {item.patientFileNumber}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${typeMeta.badgeClass}`}
                        >
                          {typeMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900">
                          {item.title}
                        </div>
                        {item.procedureName && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            الإجراء: {item.procedureName}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-medium text-slate-800">
                          {item.signedByName || '—'}{' '}
                          {item.signerRelation ? `(${item.signerRelation})` : ''}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          الطبيب: {item.doctorName}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-700">
                        {item.signedAt || '—'}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          {item.status === 'PENDING' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickSign(item)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              اعتماد التوقيع
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            title="عرض وطباعة النموذج"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 transition-colors cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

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
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          onClick={() => !saving && setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
                  <FileSignature className="w-5 h-5" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'تعديل موافقة / إقرار' : 'تسجيل موافقة أو إقرار طبي'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    توثيق إقرار المريض أو ولي الأمر قبل الإجراء الطبي أو المالي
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
                    onChange={(e) => {
                      setPatientId(e.target.value);
                      const p = patients.find((x) => x.id === e.target.value);
                      if (p && !signedByName) setSignedByName(p.fullName);
                    }}
                    required
                    disabled={Boolean(editingId)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white disabled:bg-slate-50"
                  >
                    <option value="">اختر المريض...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} — {p.fileNumber}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نوع الموافقة / الإقرار *
                  </label>
                  <select
                    value={consentType}
                    onChange={(e) => setConsentType(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    {Object.entries(CONSENT_TYPE_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    الطبيب المشرف (اختياري)
                  </label>
                  <select
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="">غير محدد</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    عنوان الإقرار / النموذج *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="مثال: إقرار الموافقة على إجراء زراعة أسنان / جلسة ليزر"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم الإجراء الطبي (اختياري)
                  </label>
                  <input
                    type="text"
                    value={procedureName}
                    onChange={(e) => setProcedureName(e.target.value)}
                    placeholder="تفصيل الإجراء أو العملية المرتبطة بالإقرار"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    حالة الإقرار
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none bg-white"
                  >
                    <option value="SIGNED">موقّع ومعتمد</option>
                    <option value="PENDING">بانتظار التوقيع</option>
                    <option value="DECLINED">مرفوض</option>
                    <option value="EXPIRED">منتهي الصلاحية</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    تاريخ التوقيع
                  </label>
                  <input
                    type="date"
                    value={signedAt}
                    onChange={(e) => setSignedAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم الموقّع
                  </label>
                  <input
                    type="text"
                    value={signedByName}
                    onChange={(e) => setSignedByName(e.target.value)}
                    placeholder="اسم المريض أو ولي الأمر"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    صفة الموقّع
                  </label>
                  <input
                    type="text"
                    value={signerRelation}
                    onChange={(e) => setSignerRelation(e.target.value)}
                    placeholder="المريض نفسه / ولي الأمر / مرافق"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    اسم الشاهد / موظف التوثيق (اختياري)
                  </label>
                  <input
                    type="text"
                    value={witnessName}
                    onChange={(e) => setWitnessName(e.target.value)}
                    placeholder="اسم الممرضة أو موظف الاستقبال الشاهد على التوقيع"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    نص الإقرار أو ملاحظات إضافية
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تم شرح خطوات الإجراء الطبي والبدائل والآثار الجانبية المحتملة للمريض..."
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:border-sky-500 focus:outline-none resize-none"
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
                    : 'حفظ الإقرار'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Consent Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 print:static print:bg-white print:p-0"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden print:shadow-none print:border-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 print:hidden">
              <h3 className="text-base font-bold text-slate-900">
                معاينة وطباعة نموذج الإقرار
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  طباعة
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 text-right">
              <div className="text-center border-b border-slate-200 pb-4">
                <div className="text-lg font-black text-slate-900">
                  {previewItem.title}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  نوع النموذج:{' '}
                  {CONSENT_TYPE_META[previewItem.consentType]?.label || 'إقرار طبي'}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm bg-slate-50 rounded-xl p-4 border border-slate-200">
                <div>
                  <span className="text-slate-500">اسم المريض:</span>{' '}
                  <strong className="text-slate-900">{previewItem.patientName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">رقم الملف:</span>{' '}
                  <strong className="font-mono text-slate-900">
                    {previewItem.patientFileNumber}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">الطبيب المعالج:</span>{' '}
                  <strong className="text-slate-900">{previewItem.doctorName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">التاريخ:</span>{' '}
                  <strong className="font-mono text-slate-900">
                    {previewItem.signedAt || previewItem.createdAt.slice(0, 10)}
                  </strong>
                </div>
              </div>

              <div className="text-sm leading-7 text-slate-700 space-y-2">
                <p>
                  أقر أنا الموقع أدناه ({previewItem.signedByName || previewItem.patientName})
                  بصفتي ({previewItem.signerRelation || 'المريض نفسه'}) بموافقتي الكاملة
                  والمستنيرة على الإجراء المذكور{' '}
                  {previewItem.procedureName ? `(${previewItem.procedureName})` : ''}{' '}
                  بعد أن تم شرح التفاصيل الطبية والبدائل والآثار المحتملة بوضوح من قبل الطبيب المختص.
                </p>
                {previewItem.notes && (
                  <p className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    {previewItem.notes}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-6 pt-8 border-t border-slate-200 text-xs text-slate-600 text-center">
                <div>
                  <div className="font-bold text-slate-800 mb-6">توقيع المريض / ولي الأمر</div>
                  <div className="border-t border-dashed border-slate-400 pt-2">
                    {previewItem.signedByName || previewItem.patientName}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-800 mb-6">توقيع الطبيب المعالج</div>
                  <div className="border-t border-dashed border-slate-400 pt-2">
                    {previewItem.doctorName}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-800 mb-6">الشاهد / موظف التوثيق</div>
                  <div className="border-t border-dashed border-slate-400 pt-2">
                    {previewItem.witnessName || '.....................'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
