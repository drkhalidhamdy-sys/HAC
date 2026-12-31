'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  UserPlus,
  Plus,
  Search,
  Phone,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Trash2,
  X,
  UserCheck,
  Calendar,
  TrendingUp,
  Users,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import {
  buildWhatsappHref,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
} from '@/lib/crm';

interface LeadRow {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  source: string;
  campaignId: string | null;
  campaignName: string | null;
  interestedSpecialtyId: string | null;
  specialtyName: string | null;
  status: string;
  priority: string;
  assignedToId: string | null;
  assignedToName: string | null;
  followUpDate: string | null;
  estimatedValue: number;
  convertedPatientId: string | null;
  notes: string | null;
  createdAt: string;
}

interface RefOption {
  id: string;
  name?: string;
  fullName?: string;
}

const EMPTY_FORM = {
  id: '',
  fullName: '',
  phone: '',
  email: '',
  source: 'FACEBOOK',
  campaignId: '',
  interestedSpecialtyId: '',
  status: 'NEW',
  priority: 'MEDIUM',
  assignedToId: '',
  followUpDate: '',
  estimatedValue: '',
  notes: '',
};

export default function CrmLeadsPage() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [specialties, setSpecialties] = useState<RefOption[]>([]);
  const [campaigns, setCampaigns] = useState<RefOption[]>([]);
  const [staff, setStaff] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<LeadRow | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/leads', { headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر تحميل العملاء المحتملين');
      }
      setLeads(Array.isArray(data?.leads) ? data.leads : []);
      setSpecialties(Array.isArray(data?.specialties) ? data.specialties : []);
      setCampaigns(Array.isArray(data?.campaigns) ? data.campaigns : []);
      setStaff(Array.isArray(data?.staff) ? data.staff : []);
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
      if (user) loadLeads();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadLeads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && l.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        l.fullName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        (l.specialtyName || '').toLowerCase().includes(q) ||
        (l.campaignName || '').toLowerCase().includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, statusFilter, sourceFilter]);

  const stats = useMemo(() => {
    const total = leads.length;
    const active = leads.filter((l) =>
      ['NEW', 'CONTACTED', 'INTERESTED'].includes(l.status)
    ).length;
    const converted = leads.filter(
      (l) => l.status === 'CONVERTED' || l.status === 'BOOKED'
    ).length;
    const rate = total > 0 ? Math.round((converted / total) * 100) : 0;
    return { total, active, converted, rate };
  }, [leads]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (lead: LeadRow) => {
    setForm({
      id: lead.id,
      fullName: lead.fullName,
      phone: lead.phone,
      email: lead.email || '',
      source: lead.source || 'FACEBOOK',
      campaignId: lead.campaignId || '',
      interestedSpecialtyId: lead.interestedSpecialtyId || '',
      status: lead.status || 'NEW',
      priority: lead.priority || 'MEDIUM',
      assignedToId: lead.assignedToId || '',
      followUpDate: lead.followUpDate || '',
      estimatedValue: lead.estimatedValue ? String(lead.estimatedValue) : '',
      notes: lead.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const isEdit = Boolean(form.id);
      const res = await fetch('/api/crm/leads', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          fullName: form.fullName,
          phone: form.phone,
          email: form.email,
          source: form.source,
          campaignId: form.campaignId || null,
          interestedSpecialtyId: form.interestedSpecialtyId || null,
          status: form.status,
          priority: form.priority,
          assignedToId: form.assignedToId || null,
          followUpDate: form.followUpDate || null,
          estimatedValue: Number(form.estimatedValue || 0),
          notes: form.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حفظ البيانات');
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: isEdit
          ? 'تم تحديث بيانات العميل المحتمل بنجاح'
          : 'تمت إضافة العميل المحتمل بنجاح',
      });
      await loadLeads();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (leadId: string, nextStatus: string) => {
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: leadId, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحديث الحالة');
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, status: nextStatus } : l))
      );
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث الحالة',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConvertToPatient = async (lead: LeadRow) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: lead.id, action: 'CONVERT_TO_PATIENT' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحويل العميل إلى مريض');
      setFeedback({
        type: 'success',
        text: `تم تحويل (${lead.fullName}) إلى ملف مريض في النظام بنجاح`,
      });
      await loadLeads();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء التحويل',
      });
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
        `/api/crm/leads?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حذف السجل');
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف العميل المحتمل بنجاح' });
      await loadLeads();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحذف',
      });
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
            <UserPlus className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>العملاء المحتملون (Leads)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة استفسارات العملاء من الإعلانات والموقع وتحويلهم إلى ملفات مرضى بضغطة واحدة
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLeads}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            إضافة عميل محتمل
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
          tone="sky"
          icon={Users}
          label="إجمالي العملاء المحتملين"
          value={stats.total}
        />
        <PastelKpiCard
          tone="amber"
          icon={Phone}
          label="قيد المتابعة النشطة"
          value={stats.active}
        />
        <PastelKpiCard
          tone="mint"
          icon={UserCheck}
          label="تم تحويلهم / حجزهم"
          value={stats.converted}
        />
        <PastelKpiCard
          tone="slate"
          icon={TrendingUp}
          label="معدل التحويل"
          value={`${stats.rate}%`}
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
            placeholder="بحث بالاسم، الهاتف، التخصص، أو الحملة..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الحالات</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع المصادر</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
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
                <th className="p-3.5 font-bold">العميل والهاتف</th>
                <th className="p-3.5 font-bold">المصدر والحملة</th>
                <th className="p-3.5 font-bold">التخصص المهتم به</th>
                <th className="p-3.5 font-bold">موعد المتابعة</th>
                <th className="p-3.5 font-bold">المسؤول</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تحميل قائمة العملاء المحتملين...
                  </td>
                </tr>
              ) : filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا يوجد عملاء محتملون مطابقون حالياً. اضغط «إضافة عميل محتمل» لبدء التسجيل.
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const waHref = buildWhatsappHref(
                    lead.phone,
                    `مرحباً ${lead.fullName}، نتواصل معك بخصوص استفسارك الطبي.`
                  );
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{lead.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                          {lead.phone}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-800">
                          {LEAD_SOURCE_LABELS[lead.source] || lead.source}
                        </div>
                        {lead.campaignName && (
                          <div className="text-[11px] text-[#0284c7] font-medium">
                            {lead.campaignName}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        {lead.specialtyName || '—'}
                      </td>
                      <td className="p-3.5 font-mono text-slate-600">
                        {lead.followUpDate ? (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {lead.followUpDate}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        {lead.assignedToName || 'غير معيّن'}
                      </td>
                      <td className="p-3.5">
                        <select
                          value={lead.status}
                          disabled={saving}
                          onChange={(e) => handleQuickStatus(lead.id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold outline-none focus:border-[#0284c7]"
                        >
                          {LEAD_STATUSES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5">
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="مراسلة عبر واتساب"
                              className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {lead.convertedPatientId ? (
                            <Link
                              href="/dashboard/patients/list"
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold"
                            >
                              تم التحويل
                            </Link>
                          ) : (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleConvertToPatient(lead)}
                              className="px-2.5 py-1 rounded-lg bg-[#0284c7] hover:bg-[#0369a1] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              تحويل لمريض
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(lead)}
                            title="تعديل"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lead)}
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

      {/* Add / Edit Modal */}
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
                {form.id ? 'تعديل بيانات العميل المحتمل' : 'إضافة عميل محتمل جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم العميل *</label>
                  <input
                    required
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                  <input
                    required
                    type="tel"
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مصدر العميل</label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {LEAD_SOURCES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الحملة الإعلانية</label>
                  <select
                    value={form.campaignId}
                    onChange={(e) => setForm({ ...form, campaignId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">بدون حملة محددة</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التخصص المهتم به</label>
                  <select
                    value={form.interestedSpecialtyId}
                    onChange={(e) =>
                      setForm({ ...form, interestedSpecialtyId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">اختر التخصص...</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الموظف المسؤول</label>
                  <select
                    value={form.assignedToId}
                    onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">غير معيّن</option>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ المتابعة القادم</label>
                  <input
                    type="date"
                    value={form.followUpDate}
                    onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">القيمة المتوقعة</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.estimatedValue}
                    onChange={(e) =>
                      setForm({ ...form, estimatedValue: e.target.value })
                    }
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات المتابعة</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="تفاصيل الاستفسار، الموعد المفضل، أو الخدمة المطلوبة..."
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
                  {saving ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف العميل المحتمل</h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من حذف العميل <strong>{deleteTarget.fullName}</strong>؟ لا يمكن التراجع عن هذا الإجراء.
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