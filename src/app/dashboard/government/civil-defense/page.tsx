'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface CivilDefenseRecord {
  id: string;
  itemKind: string;
  title: string;
  certificateNumber: string | null;
  location: string | null;
  authorityOrVendor: string | null;
  issueDate: string | null;
  expiryDate: string;
  nextInspectionDate: string | null;
  cost: number;
  complianceStatus: string;
  effectiveStatus: string;
  daysRemaining: number | null;
  inspectorNotes: string | null;
}

const KIND_LABELS: Record<string, string> = {
  CERTIFICATE: 'شهادة حماية مدنية',
  EXTINGUISHER: 'طفايات حريق (تعبئة وفحص)',
  ALARM_SYSTEM: 'منظومة إنذار وإطفاء',
  INSPECTION: 'معاينة وتفتيش سلامة',
  DRILL: 'تدريب وإخلاء طوارئ',
};

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  COMPLIANT: { label: 'مطابق ومستوفي', textClass: 'text-emerald-700' },
  NEEDS_REFILL: { label: 'يحتاج إعادة تعبئة / صيانة', textClass: 'text-amber-700' },
  EXPIRING: { label: 'قرب الانتهاء', textClass: 'text-amber-700' },
  EXPIRED: { label: 'منتهي الصلاحية', textClass: 'text-rose-700' },
  ACTION_REQUIRED: { label: 'ملاحظات تستلزم التنفيذ', textClass: 'text-rose-700' },
};

function fmtMoney(v: number) {
  return Number(v || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function CivilDefensePage() {
  const [records, setRecords] = useState<CivilDefenseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const emptyForm = {
    itemKind: 'CERTIFICATE',
    title: '',
    certificateNumber: '',
    location: '',
    authorityOrVendor: '',
    issueDate: today,
    expiryDate: nextYear,
    nextInspectionDate: '',
    cost: '',
    complianceStatus: 'COMPLIANT',
    inspectorNotes: '',
  };
  const [form, setForm] = useState(emptyForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/civil-defense', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل سجلات الحماية المدنية');
      setRecords(data.records || []);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((u) => {
      if (u) loadData();
    });
    return () => unsub();
  }, [loadData]);

  const stats = useMemo(() => {
    const compliant = records.filter((r) => r.effectiveStatus === 'COMPLIANT').length;
    const attention = records.filter((r) => r.effectiveStatus !== 'COMPLIANT').length;
    const extinguishers = records.filter((r) => r.itemKind === 'EXTINGUISHER').length;
    const totalCost = records.reduce((s, r) => s + Number(r.cost || 0), 0);
    return { total: records.length, compliant, attention, extinguishers, totalCost };
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (kindFilter !== 'ALL' && r.itemKind !== kindFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        (r.certificateNumber || '').toLowerCase().includes(q) ||
        (r.location || '').toLowerCase().includes(q) ||
        (r.authorityOrVendor || '').toLowerCase().includes(q)
      );
    });
  }, [records, kindFilter, search]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (r: CivilDefenseRecord) => {
    setEditingId(r.id);
    setForm({
      itemKind: r.itemKind,
      title: r.title,
      certificateNumber: r.certificateNumber || '',
      location: r.location || '',
      authorityOrVendor: r.authorityOrVendor || '',
      issueDate: r.issueDate || '',
      expiryDate: r.expiryDate,
      nextInspectionDate: r.nextInspectionDate || '',
      cost: r.cost ? String(r.cost) : '',
      complianceStatus: r.complianceStatus,
      inspectorNotes: r.inspectorNotes || '',
    });
    setFormError('');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const method = editingId ? 'PATCH' : 'POST';
      const payload = editingId ? { id: editingId, ...form } : form;
      const res = await fetch('/api/government/civil-defense', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ السجل');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkCompliant = async (r: CivilDefenseRecord) => {
    const baseTime = Math.max(new Date(`${r.expiryDate}T12:00:00Z`).getTime(), Date.now());
    const renewed = new Date(baseTime + 180 * 86400000).toISOString().slice(0, 10);
    const headers = await getAuthHeaders();
    const res = await fetch('/api/government/civil-defense', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        id: r.id,
        issueDate: today,
        expiryDate: r.daysRemaining !== null && r.daysRemaining < 30 ? renewed : r.expiryDate,
        complianceStatus: 'COMPLIANT',
      }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/civil-defense?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setConfirmDeleteId(null);
      await loadData();
    }
  };

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الحماية المدنية</h1>
          <p className="text-xs text-slate-500 mt-1">
            شهادات الحماية المدنية، مواعيد فحص وتعبئة طفايات الحريق، أنظمة الإنذار، وتقارير المعاينة والسلامة
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            إضافة شهادة / بند سلامة
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي بنود السلامة</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">بنود مطابقة وسارية</div>
          <div className="text-xl font-bold text-emerald-600 mt-1 tabular-nums">
            {stats.compliant}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تحتاج تعبئة / تجديد / متابعة</div>
          <div className="text-xl font-bold text-rose-600 mt-1 tabular-nums">{stats.attention}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تكلفة السلامة والتعبئة المسجلة</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(stats.totalCost)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {[
              { id: 'ALL', label: 'الكل' },
              { id: 'CERTIFICATE', label: 'الشهادات' },
              { id: 'EXTINGUISHER', label: 'طفايات الحريق' },
              { id: 'ALARM_SYSTEM', label: 'الإنذار والإطفاء' },
              { id: 'INSPECTION', label: 'المعاينات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  kindFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالعنوان، الموقع، رقم الشهادة..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-14 text-center text-xs text-slate-400">
              جاري تحميل سجلات الحماية المدنية...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <Flame className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                لا توجد سجلات حماية مدنية مسجلة بعد
              </div>
              <p className="text-xs text-slate-500">
                أضف شهادة الحماية المدنية ومواقع وتواريخ تعبئة طفايات الحريق لمتابعة اشتراطات السلامة.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة أول سجل
              </button>
            </div>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">البند والنوع</th>
                  <th className="px-4 py-3">رقم الشهادة / الجهة</th>
                  <th className="px-4 py-3">الموقع بالمركز</th>
                  <th className="px-4 py-3">تاريخ الانتهاء / التعبئة</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((r) => {
                  const meta = STATUS_META[r.effectiveStatus] || STATUS_META.COMPLIANT;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 text-sm">{r.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {KIND_LABELS[r.itemKind] || r.itemKind}
                          {r.inspectorNotes ? ` · ${r.inspectorNotes}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-700">{r.certificateNumber || '—'}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.authorityOrVendor || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{r.location || 'كامل المنشأة'}</td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-semibold text-slate-800">{r.expiryDate}</div>
                        {r.daysRemaining !== null && (
                          <div className={`text-[11px] ${meta.textClass}`}>
                            {r.daysRemaining < 0
                              ? `منتهي منذ ${Math.abs(r.daysRemaining)} يوم`
                              : `متبقي ${r.daysRemaining} يوم`}
                          </div>
                        )}
                      </td>
                      <td className={`px-4 py-3 font-bold ${meta.textClass}`}>{meta.label}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {r.effectiveStatus !== 'COMPLIANT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMarkCompliant(r)}
                                className="text-emerald-700 hover:text-emerald-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                استيفاء
                              </button>
                              <span className="text-slate-300">|</span>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === r.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(r.id)}
                                className="text-rose-700 font-bold underline cursor-pointer"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-slate-500 cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              حذف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'تعديل سجل الحماية المدنية' : 'إضافة شهادة أو بند حماية مدنية'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2.5 rounded-xl text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    النوع *
                  </label>
                  <select
                    value={form.itemKind}
                    onChange={(e) => setForm({ ...form, itemKind: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="CERTIFICATE">شهادة حماية مدنية</option>
                    <option value="EXTINGUISHER">طفايات حريق (تعبئة وفحص)</option>
                    <option value="ALARM_SYSTEM">منظومة إنذار وإطفاء</option>
                    <option value="INSPECTION">معاينة وتفتيش سلامة</option>
                    <option value="DRILL">تدريب وإخلاء طوارئ</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الحالة
                  </label>
                  <select
                    value={form.complianceStatus}
                    onChange={(e) => setForm({ ...form, complianceStatus: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="COMPLIANT">مطابق ومستوفي</option>
                    <option value="NEEDS_REFILL">يحتاج إعادة تعبئة / صيانة</option>
                    <option value="ACTION_REQUIRED">ملاحظات تستلزم التنفيذ</option>
                    <option value="EXPIRING">قرب الانتهاء</option>
                    <option value="EXPIRED">منتهي الصلاحية</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    العنوان / وصف البند *
                  </label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="مثال: شهادة صلاحية الدفاع المدني — أو طفايات بودرة 6 كجم الدور الأول"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم الشهادة / التقرير
                  </label>
                  <input
                    value={form.certificateNumber}
                    onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الجهة / شركة السلامة
                  </label>
                  <input
                    value={form.authorityOrVendor}
                    onChange={(e) => setForm({ ...form, authorityOrVendor: e.target.value })}
                    placeholder="إدارة الحماية المدنية أو شركة الصيانة"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الموقع بالمركز
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="مثال: الاستقبال / الدور الثاني / كامل المركز"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التكلفة (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الإصدار / آخر تعبئة
                  </label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الانتهاء / التعبئة القادمة *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات وتوصيات المعاينة
                  </label>
                  <textarea
                    rows={2}
                    value={form.inspectorNotes}
                    onChange={(e) => setForm({ ...form, inspectorNotes: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ السجل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
