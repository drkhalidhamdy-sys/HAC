'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Plus,
  Search,
  Wallet,
  Users,
  Target,
  TrendingUp,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import {
  CAMPAIGN_CHANNELS,
  CAMPAIGN_CHANNEL_LABELS,
  CAMPAIGN_STATUSES,
} from '@/lib/crm';

interface CampaignRow {
  id: string;
  name: string;
  channel: string;
  status: string;
  budget: number;
  spent: number;
  targetLeads: number;
  startDate: string | null;
  endDate: string | null;
  specialtyId: string | null;
  specialtyName: string | null;
  targetAudience: string | null;
  notes: string | null;
  leadsCount: number;
  convertedCount: number;
  costPerLead: number;
}

interface SpecialtyOption {
  id: string;
  name: string;
}

const EMPTY_FORM = {
  id: '',
  name: '',
  channel: 'FACEBOOK',
  status: 'ACTIVE',
  budget: '',
  spent: '',
  targetLeads: '',
  startDate: '',
  endDate: '',
  specialtyId: '',
  targetAudience: '',
  notes: '',
};

export default function CrmCampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [specialties, setSpecialties] = useState<SpecialtyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<CampaignRow | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/campaigns', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحميل الحملات الإعلانية');
      setCampaigns(Array.isArray(data?.campaigns) ? data.campaigns : []);
      setSpecialties(Array.isArray(data?.specialties) ? data.specialties : []);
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
      if (user) loadCampaigns();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadCampaigns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (CAMPAIGN_CHANNEL_LABELS[c.channel] || c.channel).toLowerCase().includes(q) ||
        (c.specialtyName || '').toLowerCase().includes(q)
      );
    });
  }, [campaigns, search, statusFilter]);

  const stats = useMemo(() => {
    const active = campaigns.filter((c) => c.status === 'ACTIVE').length;
    const totalBudget = campaigns.reduce((s, c) => s + Number(c.budget || 0), 0);
    const totalSpent = campaigns.reduce((s, c) => s + Number(c.spent || 0), 0);
    const totalLeads = campaigns.reduce((s, c) => s + Number(c.leadsCount || 0), 0);
    return { active, totalBudget, totalSpent, totalLeads };
  }, [campaigns]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (c: CampaignRow) => {
    setForm({
      id: c.id,
      name: c.name,
      channel: c.channel,
      status: c.status,
      budget: c.budget ? String(c.budget) : '',
      spent: c.spent ? String(c.spent) : '',
      targetLeads: c.targetLeads ? String(c.targetLeads) : '',
      startDate: c.startDate || '',
      endDate: c.endDate || '',
      specialtyId: c.specialtyId || '',
      targetAudience: c.targetAudience || '',
      notes: c.notes || '',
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
      const res = await fetch('/api/crm/campaigns', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          name: form.name,
          channel: form.channel,
          status: form.status,
          budget: Number(form.budget || 0),
          spent: Number(form.spent || 0),
          targetLeads: Number(form.targetLeads || 0),
          startDate: form.startDate || null,
          endDate: form.endDate || null,
          specialtyId: form.specialtyId || null,
          targetAudience: form.targetAudience || null,
          notes: form.notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حفظ الحملة');
      setModalOpen(false);
      setFeedback({
        type: 'success',
        text: isEdit ? 'تم تحديث الحملة الإعلانية بنجاح' : 'تم إنشاء الحملة الإعلانية بنجاح',
      });
      await loadCampaigns();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'تعذر تحديث الحالة');
      }
      setCampaigns((prev) =>
        prev.map((c) => (c.id === id ? { ...c, status } : c))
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

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/crm/campaigns?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حذف الحملة');
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف الحملة الإعلانية بنجاح' });
      await loadCampaigns();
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
            <Megaphone className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>الحملات الإعلانية والتسويقية</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تخطيط الحملات التسويقية ومتابعة الميزانية والمنصرف وعدد العملاء المحتملين وتكلفة كل عميل
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadCampaigns}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            حملة جديدة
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
          tone="mint"
          icon={TrendingUp}
          label="الحملات النشطة"
          value={stats.active}
          subtitle={`من إجمالي ${campaigns.length} حملة`}
        />
        <PastelKpiCard
          tone="sky"
          icon={Wallet}
          label="إجمالي الميزانية"
          value={stats.totalBudget.toLocaleString('en-US')}
        />
        <PastelKpiCard
          tone="rose"
          icon={Target}
          label="إجمالي المنصرف الفعلي"
          value={stats.totalSpent.toLocaleString('en-US')}
        />
        <PastelKpiCard
          tone="sky"
          icon={Users}
          label="العملاء الناتجون عن الحملات"
          value={stats.totalLeads}
        />
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الحملة، القناة، أو التخصص..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">جميع الحالات</option>
          {CAMPAIGN_STATUSES.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Campaigns Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-3.5 font-bold">اسم الحملة والتخصص</th>
                <th className="p-3.5 font-bold">القناة</th>
                <th className="p-3.5 font-bold">الفترة</th>
                <th className="p-3.5 font-bold">المنصرف / الميزانية</th>
                <th className="p-3.5 font-bold">العملاء (المستهدف)</th>
                <th className="p-3.5 font-bold">تكلفة العميل</th>
                <th className="p-3.5 font-bold">الحالة</th>
                <th className="p-3.5 font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    جاري تحميل الحملات الإعلانية...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-slate-400">
                    لا توجد حملات إعلانية مسجلة بعد. اضغط «حملة جديدة» للبدء.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      {c.specialtyName && (
                        <div className="text-[11px] text-slate-500">{c.specialtyName}</div>
                      )}
                    </td>
                    <td className="p-3.5 font-semibold text-slate-700">
                      {CAMPAIGN_CHANNEL_LABELS[c.channel] || c.channel}
                    </td>
                    <td className="p-3.5 font-mono text-[11px] text-slate-600">
                      {c.startDate || '—'} → {c.endDate || '—'}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-slate-800">
                      <span className="font-bold">{Number(c.spent || 0).toLocaleString('en-US')}</span>
                      <span className="text-slate-400"> / {Number(c.budget || 0).toLocaleString('en-US')}</span>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums">
                      <span className="font-bold text-slate-900">{c.leadsCount}</span>
                      {c.targetLeads > 0 && (
                        <span className="text-slate-400"> / {c.targetLeads}</span>
                      )}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums font-bold text-[#0284c7]">
                      {c.costPerLead.toLocaleString('en-US')}
                    </td>
                    <td className="p-3.5">
                      <select
                        value={c.status}
                        disabled={saving}
                        onChange={(e) => handleStatusChange(c.id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold outline-none focus:border-[#0284c7]"
                      >
                        {CAMPAIGN_STATUSES.map((st) => (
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
                          onClick={() => openEdit(c)}
                          title="تعديل"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          title="حذف"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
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
                {form.id ? 'تعديل الحملة الإعلانية' : 'إنشاء حملة إعلانية جديدة'}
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
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم الحملة *</label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثال: حملة عروض تجميل الأسنان"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">القناة الإعلانية</label>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm({ ...form, channel: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {CAMPAIGN_CHANNELS.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">التخصص المستهدف</label>
                  <select
                    value={form.specialtyId}
                    onChange={(e) => setForm({ ...form, specialtyId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">عام لكل المركز</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الميزانية المرصودة</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.budget}
                    onChange={(e) => setForm({ ...form, budget: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">المنصرف الفعلي</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.spent}
                    onChange={(e) => setForm({ ...form, spent: e.target.value })}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">العدد المستهدف من العملاء</label>
                  <input
                    type="number"
                    min="0"
                    value={form.targetLeads}
                    onChange={(e) => setForm({ ...form, targetLeads: e.target.value })}
                    placeholder="50"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الحالة</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {CAMPAIGN_STATUSES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ البداية</label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ النهاية</label>
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات وتفاصيل الاستهداف</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  {saving ? 'جاري الحفظ...' : 'حفظ الحملة'}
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
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف الحملة</h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من حذف الحملة <strong>{deleteTarget.name}</strong>؟ سيتم فك ارتباطها بالعملاء المحتملين دون حذف بيانات العملاء.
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
