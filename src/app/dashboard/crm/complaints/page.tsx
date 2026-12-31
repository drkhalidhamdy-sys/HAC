'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MessageSquareWarning,
  Lightbulb,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  Trash2,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import { COMPLAINT_STATUSES, SEVERITY_OPTIONS } from '@/lib/crm';

interface ComplaintRow {
  id: string;
  referenceNumber: string;
  type: 'COMPLAINT' | 'SUGGESTION';
  patientId: string | null;
  submitterName: string;
  submitterPhone: string | null;
  departmentName: string | null;
  specialtyId: string | null;
  specialtyName: string | null;
  doctorId: string | null;
  doctorName: string | null;
  subject: string;
  details: string;
  severity: string;
  status: string;
  assignedToId: string | null;
  assignedToName: string | null;
  resolutionNotes: string | null;
  createdAt: string;
}

interface RefOption {
  id: string;
  name?: string;
  fullName?: string;
  phone?: string;
}

const EMPTY_FORM = {
  type: 'COMPLAINT' as 'COMPLAINT' | 'SUGGESTION',
  patientId: '',
  submitterName: '',
  submitterPhone: '',
  departmentName: '',
  specialtyId: '',
  doctorId: '',
  subject: '',
  details: '',
  severity: 'MEDIUM',
  assignedToId: '',
};

const SEVERITY_MAP = Object.fromEntries(SEVERITY_OPTIONS.map((s) => [s.id, s]));

export default function CrmComplaintsPage() {
  const [items, setItems] = useState<ComplaintRow[]>([]);
  const [specialties, setSpecialties] = useState<RefOption[]>([]);
  const [doctors, setDoctors] = useState<RefOption[]>([]);
  const [staff, setStaff] = useState<RefOption[]>([]);
  const [patients, setPatients] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [actionTarget, setActionTarget] = useState<ComplaintRow | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [actionStatus, setActionStatus] = useState('UNDER_REVIEW');
  const [deleteTarget, setDeleteTarget] = useState<ComplaintRow | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/complaints', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحميل الشكاوى والاقتراحات');
      setItems(Array.isArray(data?.complaints) ? data.complaints : []);
      setSpecialties(Array.isArray(data?.specialties) ? data.specialties : []);
      setDoctors(Array.isArray(data?.doctors) ? data.doctors : []);
      setStaff(Array.isArray(data?.staff) ? data.staff : []);
      setPatients(Array.isArray(data?.patients) ? data.patients : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل البيانات',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) loadComplaints();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadComplaints]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      if (typeFilter !== 'ALL' && c.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.referenceNumber.toLowerCase().includes(q) ||
        c.submitterName.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.details.toLowerCase().includes(q) ||
        (c.departmentName || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    const complaintsCount = items.filter((i) => i.type === 'COMPLAINT').length;
    const suggestionsCount = items.filter((i) => i.type === 'SUGGESTION').length;
    const pendingCount = items.filter(
      (i) => !['RESOLVED', 'CLOSED'].includes(i.status)
    ).length;
    const resolvedCount = items.filter((i) =>
      ['RESOLVED', 'CLOSED'].includes(i.status)
    ).length;
    return { complaintsCount, suggestionsCount, pendingCount, resolvedCount };
  }, [items]);

  const handleSelectPatient = (patientId: string) => {
    const found = patients.find((p) => p.id === patientId);
    setForm((prev) => ({
      ...prev,
      patientId,
      submitterName: found?.fullName || prev.submitterName,
      submitterPhone: found?.phone || prev.submitterPhone,
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/complaints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تسجيل السجل');
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setFeedback({
        type: 'success',
        text:
          form.type === 'SUGGESTION'
            ? 'تم تسجيل الاقتراح بنجاح'
            : 'تم تسجيل الشكوى بنجاح وإسنادها للمراجعة',
      });
      await loadComplaints();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/complaints', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: actionTarget.id,
          status: actionStatus,
          resolutionNotes: resolutionDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حفظ الإجراء');
      setActionTarget(null);
      setFeedback({ type: 'success', text: 'تم تحديث حالة المعالجة بنجاح' });
      await loadComplaints();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء التحديث',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (id: string, status: string) => {
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/complaints', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('تعذر التحديث');
      setItems((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
    } catch {
      setFeedback({ type: 'error', text: 'تعذر تحديث الحالة' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/crm/complaints?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      if (!res.ok) throw new Error('تعذر الحذف');
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف السجل بنجاح' });
      await loadComplaints();
    } catch {
      setFeedback({ type: 'error', text: 'تعذر حذف السجل' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <MessageSquareWarning className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>الشكاوى والاقتراحات</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            توثيق شكاوى ومقترحات المرضى وتصنيف خطورتها ومتابعة الإجراءات التصحيحية حتى الإغلاق
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadComplaints}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            تسجيل شكوى / اقتراح
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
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
            className="cursor-pointer opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelKpiCard
          tone="rose"
          icon={MessageSquareWarning}
          label="إجمالي الشكاوى"
          value={stats.complaintsCount}
        />
        <PastelKpiCard
          tone="sky"
          icon={Lightbulb}
          label="إجمالي الاقتراحات"
          value={stats.suggestionsCount}
        />
        <PastelKpiCard
          tone="amber"
          icon={Clock}
          label="قيد المعالجة"
          value={stats.pendingCount}
        />
        <PastelKpiCard
          tone="mint"
          icon={CheckCircle2}
          label="تم الحل والإغلاق"
          value={stats.resolvedCount}
        />
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالرقم المرجعي، اسم المريض، القسم، أو التفاصيل..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">الشكاوى والاقتراحات</option>
          <option value="COMPLAINT">الشكاوى فقط</option>
          <option value="SUGGESTION">الاقتراحات فقط</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الحالات</option>
          {COMPLAINT_STATUSES.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">المرجع والنوع</th>
                <th className="p-3.5 font-bold">مقدّم الطلب</th>
                <th className="p-3.5 font-bold">الموضوع والتفاصيل</th>
                <th className="p-3.5 font-bold">الجهة / الطبيب</th>
                <th className="p-3.5 font-bold">الأهمية</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تحميل سجل الشكاوى والاقتراحات...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا توجد شكاوى أو اقتراحات مسجلة حالياً.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const sev = SEVERITY_MAP[item.severity];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5">
                        <div className="font-mono font-bold text-[#0284c7]">
                          {item.referenceNumber}
                        </div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            item.type === 'SUGGESTION'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {item.type === 'SUGGESTION' ? 'اقتراح' : 'شكوى'}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">
                          {item.submitterName}
                        </div>
                        {item.submitterPhone && (
                          <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                            {item.submitterPhone}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 max-w-xs whitespace-normal">
                        <div className="font-bold text-slate-900">{item.subject}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-2">
                          {item.details}
                        </div>
                        {item.resolutionNotes && (
                          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                            الإجراء: {item.resolutionNotes}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        <div>{item.departmentName || item.specialtyName || 'عام'}</div>
                        {item.doctorName && (
                          <div className="text-[11px] text-slate-500">
                            د. {item.doctorName}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        {sev && (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${sev.tone}`}
                          >
                            {sev.label}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <select
                          value={item.status}
                          disabled={saving}
                          onChange={(e) => handleQuickStatus(item.id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold outline-none focus:border-[#0284c7]"
                        >
                          {COMPLAINT_STATUSES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget(item);
                              setResolutionDraft(item.resolutionNotes || '');
                              setActionStatus(item.status);
                            }}
                            title="تسجيل إجراء / معالجة"
                            className="p-1.5 rounded-lg bg-sky-50 text-[#0284c7] hover:bg-sky-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="حذف"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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

      {/* Create Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                تسجيل شكوى أو اقتراح جديد
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: 'COMPLAINT' })}
                  className={`py-2.5 rounded-xl border font-bold cursor-pointer ${
                    form.type === 'COMPLAINT'
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  شكوى
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, type: 'SUGGESTION' })}
                  className={`py-2.5 rounded-xl border font-bold cursor-pointer ${
                    form.type === 'SUGGESTION'
                      ? 'bg-sky-50 border-sky-300 text-[#0284c7]'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  اقتراح تطويري
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ربط بملف مريض (اختياري)
                </label>
                <select
                  value={form.patientId}
                  onChange={(e) => handleSelectPatient(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="">إدخال الاسم يدوياً...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} {p.phone ? `(${p.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الاسم *</label>
                  <input
                    required
                    type="text"
                    value={form.submitterName}
                    onChange={(e) =>
                      setForm({ ...form, submitterName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={form.submitterPhone}
                    onChange={(e) =>
                      setForm({ ...form, submitterPhone: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">القسم المعني</label>
                  <input
                    type="text"
                    value={form.departmentName}
                    onChange={(e) =>
                      setForm({ ...form, departmentName: e.target.value })
                    }
                    placeholder="الاستقبال / التمريض / الحسابات..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التخصص / العيادة</label>
                  <select
                    value={form.specialtyId}
                    onChange={(e) => setForm({ ...form, specialtyId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">غير محدد</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الطبيب (إن وجد)</label>
                  <select
                    value={form.doctorId}
                    onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">غير محدد</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">درجة الأهمية</label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm({ ...form, severity: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {SEVERITY_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">المسؤول عن المتابعة</label>
                <select
                  value={form.assignedToId}
                  onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="">غير محدد</option>
                  {staff.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">العنوان *</label>
                <input
                  required
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="مثال: طول مدة الانتظار في الفترة المسائية"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">التفاصيل *</label>
                <textarea
                  required
                  rows={3}
                  value={form.details}
                  onChange={(e) => setForm({ ...form, details: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ السجل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolution Modal */}
      {actionTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setActionTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              معالجة السجل ({actionTarget.referenceNumber})
            </h3>
            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <strong>{actionTarget.subject}</strong> — {actionTarget.details}
            </p>
            <form onSubmit={handleSaveResolution} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">حالة المعالجة</label>
                <select
                  value={actionStatus}
                  onChange={(e) => setActionStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  {COMPLAINT_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  الإجراء التصحيحي / نتيجة المعالجة
                </label>
                <textarea
                  rows={3}
                  value={resolutionDraft}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                  placeholder="اكتب ما تم اتخاذه لمعالجة الشكوى أو تنفيذ الاقتراح..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActionTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  حفظ الإجراء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">تأكيد الحذف</h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من حذف السجل <strong>{deleteTarget.referenceNumber}</strong>؟
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
