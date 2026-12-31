'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Headset,
  Plus,
  Search,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Clock,
  Inbox,
  X,
  Trash2,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import {
  buildWhatsappHref,
  PRIORITY_OPTIONS,
  SUPPORT_CATEGORIES,
  SUPPORT_CHANNELS,
  SUPPORT_STATUSES,
} from '@/lib/crm';

interface SupportTicketRow {
  id: string;
  ticketNumber: string;
  patientId: string | null;
  customerName: string;
  customerPhone: string;
  channel: string;
  category: string;
  subject: string;
  details: string | null;
  priority: string;
  status: string;
  assignedToId: string | null;
  assignedToName: string | null;
  lastResponse: string | null;
  createdAt: string;
}

interface RefOption {
  id: string;
  fullName: string;
  phone?: string;
}

const EMPTY_FORM = {
  patientId: '',
  customerName: '',
  customerPhone: '',
  channel: 'WHATSAPP',
  category: 'INQUIRY',
  subject: '',
  details: '',
  priority: 'MEDIUM',
  assignedToId: '',
};

const CHANNEL_MAP = Object.fromEntries(SUPPORT_CHANNELS.map((c) => [c.id, c.label]));
const CATEGORY_MAP = Object.fromEntries(SUPPORT_CATEGORIES.map((c) => [c.id, c.label]));
const PRIORITY_MAP = Object.fromEntries(PRIORITY_OPTIONS.map((p) => [p.id, p]));

export default function CrmSupportPage() {
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [staff, setStaff] = useState<RefOption[]>([]);
  const [patients, setPatients] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [responseTarget, setResponseTarget] = useState<SupportTicketRow | null>(null);
  const [responseDraft, setResponseDraft] = useState('');
  const [responseStatus, setResponseStatus] = useState('IN_PROGRESS');
  const [deleteTarget, setDeleteTarget] = useState<SupportTicketRow | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/support', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحميل تذاكر خدمة العملاء');
      setTickets(Array.isArray(data?.tickets) ? data.tickets : []);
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
      if (user) loadTickets();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadTickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.customerPhone.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter]);

  const stats = useMemo(() => {
    const open = tickets.filter((t) => t.status === 'OPEN').length;
    const inProgress = tickets.filter(
      (t) => t.status === 'IN_PROGRESS' || t.status === 'WAITING_CUSTOMER'
    ).length;
    const resolved = tickets.filter(
      (t) => t.status === 'RESOLVED' || t.status === 'CLOSED'
    ).length;
    return { total: tickets.length, open, inProgress, resolved };
  }, [tickets]);

  const handleSelectPatient = (patientId: string) => {
    const found = patients.find((p) => p.id === patientId);
    setForm((prev) => ({
      ...prev,
      patientId,
      customerName: found?.fullName || prev.customerName,
      customerPhone: found?.phone || prev.customerPhone,
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر فتح التذكرة');
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setFeedback({ type: 'success', text: 'تم فتح تذكرة خدمة العملاء بنجاح' });
      await loadTickets();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responseTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/support', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: responseTarget.id,
          status: responseStatus,
          lastResponse: responseDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحديث التذكرة');
      setResponseTarget(null);
      setFeedback({ type: 'success', text: 'تم تحديث التذكرة وتسجيل الرد بنجاح' });
      await loadTickets();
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
      const res = await fetch('/api/crm/support', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('تعذر التحديث');
      setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
    } catch {
      setFeedback({ type: 'error', text: 'تعذر تحديث حالة التذكرة' });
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
        `/api/crm/support?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      if (!res.ok) throw new Error('تعذر الحذف');
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف التذكرة بنجاح' });
      await loadTickets();
    } catch {
      setFeedback({ type: 'error', text: 'تعذر حذف التذكرة' });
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
            <Headset className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>خدمة العملاء والمتابعة</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تنظيم استفسارات وطلبات المرضى عبر الهاتف وواتساب والاستقبال ومتابعة الردود حتى الإغلاق
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTickets}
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
            فتح تذكرة جديدة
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
          icon={Inbox}
          label="إجمالي التذاكر"
          value={stats.total}
        />
        <PastelKpiCard
          tone="rose"
          icon={AlertCircle}
          label="تذاكر مفتوحة"
          value={stats.open}
        />
        <PastelKpiCard
          tone="amber"
          icon={Clock}
          label="قيد المتابعة"
          value={stats.inProgress}
        />
        <PastelKpiCard
          tone="mint"
          icon={CheckCircle2}
          label="تم الحل والإغلاق"
          value={stats.resolved}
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
            placeholder="بحث برقم التذكرة، اسم العميل، الهاتف، أو الموضوع..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الحالات</option>
          {SUPPORT_STATUSES.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Tickets Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">رقم التذكرة</th>
                <th className="p-3.5 font-bold">العميل والهاتف</th>
                <th className="p-3.5 font-bold">الموضوع والتصنيف</th>
                <th className="p-3.5 font-bold">القناة والأولوية</th>
                <th className="p-3.5 font-bold">المسؤول</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    جاري تحميل تذاكر خدمة العملاء...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    لا توجد تذاكر خدمة عملاء حالياً. اضغط «فتح تذكرة جديدة» للبدء.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const pr = PRIORITY_MAP[t.priority];
                  const waHref = buildWhatsappHref(
                    t.customerPhone,
                    `مرحباً ${t.customerName}، نتابع معك بخصوص: ${t.subject}`
                  );
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-mono font-bold text-[#0284c7]">
                        {t.ticketNumber}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{t.customerName}</div>
                        <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                          {t.customerPhone}
                        </div>
                      </td>
                      <td className="p-3.5 max-w-xs whitespace-normal">
                        <div className="font-bold text-slate-900">{t.subject}</div>
                        <div className="text-[11px] text-slate-500">
                          {CATEGORY_MAP[t.category] || t.category}
                          {t.lastResponse ? ` · آخر رد: ${t.lastResponse}` : ''}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <div className="text-slate-700 font-semibold">
                          {CHANNEL_MAP[t.channel] || t.channel}
                        </div>
                        {pr && (
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${pr.tone}`}
                          >
                            {pr.label}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-700">
                        {t.assignedToName || 'غير معيّن'}
                      </td>
                      <td className="p-3.5">
                        <select
                          value={t.status}
                          disabled={saving}
                          onChange={(e) => handleQuickStatus(t.id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold outline-none focus:border-[#0284c7]"
                        >
                          {SUPPORT_STATUSES.map((st) => (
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
                              title="تواصل عبر واتساب"
                              className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setResponseTarget(t);
                              setResponseDraft(t.lastResponse || '');
                              setResponseStatus(t.status);
                            }}
                            title="تسجيل متابعة / رد"
                            className="p-1.5 rounded-lg bg-sky-50 text-[#0284c7] hover:bg-sky-100 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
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

      {/* Create Ticket Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                فتح تذكرة خدمة عملاء جديدة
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
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  اختيار مريض مسجل (اختياري)
                </label>
                <select
                  value={form.patientId}
                  onChange={(e) => handleSelectPatient(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="">إدخال بيانات العميل يدوياً...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} {p.phone ? `(${p.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم العميل *</label>
                  <input
                    required
                    type="text"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                  <input
                    required
                    type="tel"
                    dir="ltr"
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">قناة التواصل</label>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm({ ...form, channel: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {SUPPORT_CHANNELS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التصنيف</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {SUPPORT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الأولوية</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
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
                    <option value="">تعيين تلقائي لي</option>
                    {staff.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">الموضوع *</label>
                <input
                  required
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="مثال: استفسار عن تجهيزات أشعة الأسنان"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">التفاصيل</label>
                <textarea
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
                  {saving ? 'جاري الحفظ...' : 'فتح التذكرة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Response / Follow-up Modal */}
      {responseTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setResponseTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              متابعة التذكرة ({responseTarget.ticketNumber})
            </h3>
            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <strong>{responseTarget.subject}</strong>
              {responseTarget.details ? ` — ${responseTarget.details}` : ''}
            </p>
            <form onSubmit={handleUpdateResponse} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">الحالة الجديدة</label>
                <select
                  value={responseStatus}
                  onChange={(e) => setResponseStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  {SUPPORT_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">ملخص الرد / الإجراء المتخذ</label>
                <textarea
                  rows={3}
                  value={responseDraft}
                  onChange={(e) => setResponseDraft(e.target.value)}
                  placeholder="تم التواصل مع العميل وتأكيد الموعد..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResponseTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  حفظ المتابعة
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
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف التذكرة</h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من حذف التذكرة <strong>{deleteTarget.ticketNumber}</strong>؟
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
