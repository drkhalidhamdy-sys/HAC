'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  X,
  RotateCw,
  Signpost,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface SignagePermit {
  id: string;
  signTitle: string;
  location: string;
  signType: string;
  dimensions: string | null;
  areaSqm: number;
  permitNumber: string | null;
  municipalityName: string | null;
  issueDate: string | null;
  expiryDate: string;
  annualFee: number;
  insuranceFee: number;
  status: string;
  effectiveStatus: string;
  daysRemaining: number | null;
  notes: string | null;
}

const SIGN_TYPES: Record<string, string> = {
  ILLUMINATED: 'لافتة مضيئة',
  NON_ILLUMINATED: 'لافتة غير مضيئة',
  LED_SCREEN: 'شاشة عرض LED',
  DIRECTIONAL: 'لافتة إرشادية',
  BANNER: 'بنر / واجهة إعلانية',
};

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  ACTIVE: { label: 'ساري', textClass: 'text-emerald-700' },
  EXPIRING: { label: 'قرب الانتهاء', textClass: 'text-amber-700' },
  EXPIRED: { label: 'منتهي', textClass: 'text-rose-700' },
  PENDING_APPROVAL: { label: 'تحت المعاينة / الاعتماد', textClass: 'text-sky-700' },
};

function fmtMoney(v: number) {
  return Number(v || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function SignagePermitsPage() {
  const [permits, setPermits] = useState<SignagePermit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED'>('ALL');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const emptyForm = {
    signTitle: '',
    location: '',
    signType: 'ILLUMINATED',
    dimensions: '',
    areaSqm: '',
    permitNumber: '',
    municipalityName: '',
    issueDate: today,
    expiryDate: nextYear,
    annualFee: '',
    insuranceFee: '',
    status: 'ACTIVE',
    notes: '',
  };
  const [form, setForm] = useState(emptyForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/signage', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل تراخيص اللوحات الإعلانية');
      setPermits(data.permits || []);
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
    const active = permits.filter((p) => p.effectiveStatus === 'ACTIVE').length;
    const attention = permits.filter(
      (p) => p.effectiveStatus === 'EXPIRING' || p.effectiveStatus === 'EXPIRED'
    ).length;
    const totalFees = permits.reduce(
      (s, p) => s + Number(p.annualFee || 0) + Number(p.insuranceFee || 0),
      0
    );
    const totalArea = permits.reduce((s, p) => s + Number(p.areaSqm || 0), 0);
    return { total: permits.length, active, attention, totalFees, totalArea };
  }, [permits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permits.filter((p) => {
      if (statusFilter !== 'ALL' && p.effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.signTitle.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        (p.permitNumber || '').toLowerCase().includes(q) ||
        (p.municipalityName || '').toLowerCase().includes(q)
      );
    });
  }, [permits, search, statusFilter]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (p: SignagePermit) => {
    setEditingId(p.id);
    setForm({
      signTitle: p.signTitle,
      location: p.location,
      signType: p.signType,
      dimensions: p.dimensions || '',
      areaSqm: p.areaSqm ? String(p.areaSqm) : '',
      permitNumber: p.permitNumber || '',
      municipalityName: p.municipalityName || '',
      issueDate: p.issueDate || '',
      expiryDate: p.expiryDate,
      annualFee: p.annualFee ? String(p.annualFee) : '',
      insuranceFee: p.insuranceFee ? String(p.insuranceFee) : '',
      status: p.status,
      notes: p.notes || '',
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
      const res = await fetch('/api/government/signage', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الترخيص');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRenew = async (p: SignagePermit) => {
    const baseTime = Math.max(new Date(`${p.expiryDate}T12:00:00Z`).getTime(), Date.now());
    const renewed = new Date(baseTime + 365 * 86400000).toISOString().slice(0, 10);
    const headers = await getAuthHeaders();
    const res = await fetch('/api/government/signage', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        id: p.id,
        issueDate: today,
        expiryDate: renewed,
        status: 'ACTIVE',
      }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/signage?id=${encodeURIComponent(id)}`, {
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
          <h1 className="text-xl font-bold text-slate-900">اللوحات الإعلانية</h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة تراخيص اللافتات المضيئة والإعلانات الخارجية ورسوم الحي السنوية وتأمين اللوحات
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
            إضافة لوحة إعلانية
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي اللوحات المرخصة</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تراخيص سارية</div>
          <div className="text-xl font-bold text-emerald-600 mt-1 tabular-nums">{stats.active}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تحتاج تجديد / منتهية</div>
          <div className="text-xl font-bold text-rose-600 mt-1 tabular-nums">{stats.attention}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي الرسوم والتأمين السنوي</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(stats.totalFees)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            المساحة الكلية: {stats.totalArea.toFixed(1)} م²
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
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'ALL', label: 'الكل' },
                { id: 'ACTIVE', label: 'ساري' },
                { id: 'EXPIRING', label: 'قرب الانتهاء' },
                { id: 'EXPIRED', label: 'منتهي' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  statusFilter === tab.id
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
              placeholder="بحث باسم اللوحة، الموقع، رقم الترخيص..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-14 text-center text-xs text-slate-400">
              جاري تحميل تراخيص اللوحات الإعلانية...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <Signpost className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                لا توجد لوحات إعلانية مسجلة بعد
              </div>
              <p className="text-xs text-slate-500">
                سجّل لافتات المركز وأبعادها ومواعيد انتهاء تصاريح الحي لتفادي الغرامات.
              </p>
              <button
                type="button"
                onClick={openCreateModal}
                className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                إضافة أول لوحة
              </button>
            </div>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">اللوحة والموقع</th>
                  <th className="px-4 py-3">النوع والمساحة</th>
                  <th className="px-4 py-3">رقم الترخيص والحي</th>
                  <th className="px-4 py-3">تاريخ الانتهاء</th>
                  <th className="px-4 py-3">الرسوم السنوية</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((p) => {
                  const meta = STATUS_META[p.effectiveStatus] || STATUS_META.ACTIVE;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 text-sm">{p.signTitle}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{p.location}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800 font-medium">
                          {SIGN_TYPES[p.signType] || p.signType}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {p.dimensions || '—'} {p.areaSqm > 0 ? `· ${p.areaSqm} م²` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-700">{p.permitNumber || '—'}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.municipalityName || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-semibold text-slate-800">{p.expiryDate}</div>
                        {p.daysRemaining !== null && (
                          <div className={`text-[11px] ${meta.textClass}`}>
                            {p.daysRemaining < 0
                              ? `منتهي منذ ${Math.abs(p.daysRemaining)} يوم`
                              : `متبقي ${p.daysRemaining} يوم`}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-800" dir="ltr">
                        <div>EGP {fmtMoney(p.annualFee)}</div>
                        {p.insuranceFee > 0 && (
                          <div className="text-[11px] text-slate-400">
                            تأمين: {fmtMoney(p.insuranceFee)}
                          </div>
                        )}
                      </td>
                      <td className={`px-4 py-3 font-bold ${meta.textClass}`}>{meta.label}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleQuickRenew(p)}
                            className="text-emerald-700 hover:text-emerald-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                            تجديد
                          </button>
                          <span className="text-slate-300">|</span>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === p.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(p.id)}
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
                              onClick={() => setConfirmDeleteId(p.id)}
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
                {editingId ? 'تعديل ترخيص اللوحة الإعلانية' : 'إضافة ترخيص لوحة إعلانية'}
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
                    اسم اللوحة *
                  </label>
                  <input
                    required
                    value={form.signTitle}
                    onChange={(e) => setForm({ ...form, signTitle: e.target.value })}
                    placeholder="مثال: اللافتة الرئيسية للواجهة"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    موقع التركيب *
                  </label>
                  <input
                    required
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="مثال: واجهة الدور الأرضي — الشارع الرئيسي"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نوع اللوحة
                  </label>
                  <select
                    value={form.signType}
                    onChange={(e) => setForm({ ...form, signType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="ILLUMINATED">لافتة مضيئة</option>
                    <option value="NON_ILLUMINATED">لافتة غير مضيئة</option>
                    <option value="LED_SCREEN">شاشة عرض LED</option>
                    <option value="DIRECTIONAL">لافتة إرشادية</option>
                    <option value="BANNER">بنر / واجهة إعلانية</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الأبعاد (طول × عرض)
                  </label>
                  <input
                    value={form.dimensions}
                    onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
                    placeholder="مثال: 4m × 1.5m"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    المساحة الإجمالية (م²)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.areaSqm}
                    onChange={(e) => setForm({ ...form, areaSqm: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم الترخيص
                  </label>
                  <input
                    value={form.permitNumber}
                    onChange={(e) => setForm({ ...form, permitNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الحي / الجهة الإدارية المختصة
                  </label>
                  <input
                    value={form.municipalityName}
                    onChange={(e) => setForm({ ...form, municipalityName: e.target.value })}
                    placeholder="مثال: حي مدينة نصر / جهاز المدينة"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الإصدار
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
                    تاريخ الانتهاء *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الرسوم السنوية (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.annualFee}
                    onChange={(e) => setForm({ ...form, annualFee: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    مبلغ التأمين (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.insuranceFee}
                    onChange={(e) => setForm({ ...form, insuranceFee: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
                  {saving ? 'جاري الحفظ...' : 'حفظ الترخيص'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
