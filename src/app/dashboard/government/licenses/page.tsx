'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileCheck2,
  Plus,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  RotateCw,
  Stethoscope,
  Building2,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface LicenseItem {
  id: string;
  title: string;
  category: string;
  issuingAuthority: string | null;
  licenseNumber: string | null;
  issueDate: string | null;
  expiryDate: string;
  renewalCost: number | null;
  responsiblePerson: string | null;
  reminderDays: number;
  notes: string | null;
  status: string;
  effectiveStatus: string;
  daysRemaining: number | null;
}

interface DoctorLicenseItem {
  id: string;
  fullName: string;
  specialtyName: string;
  licenseNumber: string | null;
  licenseExpiry: string | null;
  daysRemaining: number | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  HEALTH_MINISTRY: 'وزارة الصحة / العلاج الحر',
  MUNICIPALITY: 'المحليات والحي',
  SYNDICATE: 'نقابة الأطباء',
  COMMERCIAL_REG: 'السجل التجاري',
  RADIATION: 'ترخيص الأشعة والليزر',
  PHARMACY: 'الصيدلية والمخزن الدوائي',
  LICENSE: 'ترخيص منشأة عام',
  OTHER: 'جهات أخرى',
};

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  ACTIVE: { label: 'ساري', textClass: 'text-emerald-700' },
  EXPIRING: { label: 'قرب الانتهاء', textClass: 'text-amber-700' },
  EXPIRED: { label: 'منتهي الصلاحية', textClass: 'text-rose-700' },
  UNDER_RENEWAL: { label: 'جاري التجديد', textClass: 'text-sky-700' },
};

function fmtMoney(v: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatRemaining(days: number | null) {
  if (days === null) return 'غير محدد';
  if (days < 0) return `منتهي منذ ${Math.abs(days)} يوم`;
  if (days === 0) return 'ينتهي اليوم';
  return `متبقي ${days} يوم`;
}

export default function GovernmentLicensesPage() {
  const [licenses, setLicenses] = useState<LicenseItem[]>([]);
  const [doctorLicenses, setDoctorLicenses] = useState<DoctorLicenseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'FACILITY' | 'DOCTORS'>('FACILITY');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRING' | 'EXPIRED'>('ALL');
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

  const emptyForm = {
    title: '',
    category: 'HEALTH_MINISTRY',
    issuingAuthority: '',
    licenseNumber: '',
    issueDate: today,
    expiryDate: nextYear,
    renewalCost: '',
    responsiblePerson: '',
    reminderDays: '30',
    status: 'ACTIVE',
    notes: '',
  };

  const [form, setForm] = useState(emptyForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/licenses', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل التراخيص');
      setLicenses(data.licenses || []);
      setDoctorLicenses(data.doctorLicenses || []);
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
    const active = licenses.filter((l) => l.effectiveStatus === 'ACTIVE').length;
    const expiring = licenses.filter((l) => l.effectiveStatus === 'EXPIRING').length;
    const expired = licenses.filter((l) => l.effectiveStatus === 'EXPIRED').length;
    const annualCost = licenses.reduce((s, l) => s + Number(l.renewalCost || 0), 0);
    return { total: licenses.length, active, expiring, expired, annualCost };
  }, [licenses]);

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((l) => {
      if (statusFilter !== 'ALL' && l.effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (l.licenseNumber || '').toLowerCase().includes(q) ||
        (l.issuingAuthority || '').toLowerCase().includes(q) ||
        (l.responsiblePerson || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, search, statusFilter]);

  const filteredDoctors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return doctorLicenses;
    return doctorLicenses.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.specialtyName.toLowerCase().includes(q) ||
        (d.licenseNumber || '').toLowerCase().includes(q)
    );
  }, [doctorLicenses, search]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (lic: LicenseItem) => {
    setEditingId(lic.id);
    setForm({
      title: lic.title,
      category: lic.category || 'HEALTH_MINISTRY',
      issuingAuthority: lic.issuingAuthority || '',
      licenseNumber: lic.licenseNumber || '',
      issueDate: lic.issueDate || '',
      expiryDate: lic.expiryDate,
      renewalCost: lic.renewalCost !== null && lic.renewalCost !== undefined ? String(lic.renewalCost) : '',
      responsiblePerson: lic.responsiblePerson || '',
      reminderDays: String(lic.reminderDays ?? 30),
      status: lic.status || 'ACTIVE',
      notes: lic.notes || '',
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
      const res = await fetch('/api/government/licenses', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الترخيص');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ أثناء الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRenew = async (lic: LicenseItem) => {
    const baseDate = new Date(`${lic.expiryDate}T12:00:00Z`);
    const baseTime = Math.max(baseDate.getTime(), Date.now());
    const renewedExpiry = new Date(baseTime + 365 * 86400000).toISOString().slice(0, 10);
    const headers = await getAuthHeaders();
    const res = await fetch('/api/government/licenses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        id: lic.id,
        issueDate: new Date().toISOString().slice(0, 10),
        expiryDate: renewedExpiry,
        status: 'ACTIVE',
      }),
    });
    if (res.ok) await loadData();
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/licenses?id=${encodeURIComponent(id)}`, {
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">تراخيص المنشأة</h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة تراخيص وزارة الصحة والعلاج الحر والمحليات ونقابة الأطباء ومواعيد التجديد التلقائية
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            title="تحديث البيانات"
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
            إضافة ترخيص جديد
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي التراخيص</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تراخيص سارية</div>
          <div className="text-xl font-bold text-emerald-600 mt-1 tabular-nums">{stats.active}</div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تحتاج تجديد (قرب الانتهاء / منتهي)</div>
          <div className="text-xl font-bold text-rose-600 mt-1 tabular-nums">
            {stats.expiring + stats.expired}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي رسوم التجديد المسجلة</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(stats.annualCost)}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {/* Main Container */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        {/* Tabs & Search Toolbar */}
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('FACILITY')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'FACILITY'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                تراخيص المنشأة ({licenses.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('DOCTORS')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'DOCTORS'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5" />
                تراخيص الأطباء ({doctorLicenses.length})
              </button>
            </div>

            {activeTab === 'FACILITY' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'ALL', label: 'الكل' },
                    { id: 'ACTIVE', label: 'ساري' },
                    { id: 'EXPIRING', label: 'قرب الانتهاء' },
                    { id: 'EXPIRED', label: 'منتهي' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStatusFilter(item.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      statusFilter === item.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'FACILITY'
                  ? 'بحث بالاسم، الرقم، الجهة المانحة...'
                  : 'بحث باسم الطبيب أو التخصص...'
              }
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-14 text-center text-xs text-slate-400">جاري تحميل سجل التراخيص...</div>
          ) : activeTab === 'FACILITY' ? (
            filteredLicenses.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3">
                <FileCheck2 className="w-9 h-9 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-700">
                  لا توجد تراخيص مطابقة للعرض حالياً
                </div>
                <p className="text-xs text-slate-500">
                  سجل تراخيص وزارة الصحة والعلاج الحر والمحليات لتفعيل متابعة الصلاحية والتنبيهات التلقائية.
                </p>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة أول ترخيص
                </button>
              </div>
            ) : (
              <table className="w-full text-right border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                  <tr>
                    <th className="px-4 py-3">الترخيص والجهة المانحة</th>
                    <th className="px-4 py-3">رقم الترخيص</th>
                    <th className="px-4 py-3">تاريخ الانتهاء</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3">رسوم التجديد</th>
                    <th className="px-4 py-3 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLicenses.map((lic) => {
                    const meta = STATUS_META[lic.effectiveStatus] || STATUS_META.ACTIVE;
                    return (
                      <tr key={lic.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 text-sm">{lic.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <span>{CATEGORY_LABELS[lic.category] || lic.category}</span>
                            {lic.issuingAuthority && (
                              <>
                                <span>·</span>
                                <span>{lic.issuingAuthority}</span>
                              </>
                            )}
                            {lic.responsiblePerson && (
                              <>
                                <span>·</span>
                                <span>المسؤول: {lic.responsiblePerson}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">
                          {lic.licenseNumber || '—'}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-semibold text-slate-800">{lic.expiryDate}</div>
                          <div className={`text-[11px] ${meta.textClass}`}>
                            {formatRemaining(lic.daysRemaining)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`font-bold ${meta.textClass}`}>{meta.label}</span>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-800" dir="ltr">
                          {lic.renewalCost ? `EGP ${fmtMoney(lic.renewalCost)}` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickRenew(lic)}
                              title="تجديد لمدة سنة إضافية"
                              className="text-emerald-700 hover:text-emerald-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                              تجديد سنة
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => openEditModal(lic)}
                              className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              تعديل
                            </button>
                            <span className="text-slate-300">|</span>
                            {confirmDeleteId === lic.id ? (
                              <span className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(lic.id)}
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
                                onClick={() => setConfirmDeleteId(lic.id)}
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
            )
          ) : filteredDoctors.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              لا توجد بيانات تراخيص أطباء مطابقة للبحث
            </div>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">الطبيب والتخصص</th>
                  <th className="px-4 py-3">رقم ترخيص مزاولة المهنة</th>
                  <th className="px-4 py-3">تاريخ الانتهاء</th>
                  <th className="px-4 py-3">حالة الصلاحية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDoctors.map((doc) => {
                  const statusTone =
                    doc.daysRemaining === null
                      ? 'text-slate-400'
                      : doc.daysRemaining < 0
                      ? 'text-rose-700'
                      : doc.daysRemaining <= 30
                      ? 'text-amber-700'
                      : 'text-emerald-700';
                  const statusLabel =
                    doc.daysRemaining === null
                      ? 'غير مسجل'
                      : doc.daysRemaining < 0
                      ? 'منتهي الصلاحية'
                      : doc.daysRemaining <= 30
                      ? 'قرب الانتهاء'
                      : 'ساري';
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">د. {doc.fullName}</div>
                        <div className="text-[11px] text-slate-500">{doc.specialtyName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {doc.licenseNumber || '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-700">
                        {doc.licenseExpiry || '—'}
                        {doc.daysRemaining !== null && (
                          <div className={`text-[11px] ${statusTone}`}>
                            {formatRemaining(doc.daysRemaining)}
                          </div>
                        )}
                      </td>
                      <td className={`px-4 py-3 font-bold ${statusTone}`}>{statusLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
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
                {editingId ? 'تعديل بيانات الترخيص' : 'إضافة ترخيص حكومي جديد'}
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
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اسم الترخيص / الشهادة *
                  </label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="مثال: ترخيص إدارة العلاج الحر — وزارة الصحة"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التصنيف *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="HEALTH_MINISTRY">وزارة الصحة / العلاج الحر</option>
                    <option value="MUNICIPALITY">المحليات والحي</option>
                    <option value="SYNDICATE">نقابة الأطباء</option>
                    <option value="COMMERCIAL_REG">السجل التجاري</option>
                    <option value="RADIATION">ترخيص الأشعة والليزر</option>
                    <option value="PHARMACY">الصيدلية والمخزن الدوائي</option>
                    <option value="OTHER">جهات أخرى</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الجهة المانحة
                  </label>
                  <input
                    value={form.issuingAuthority}
                    onChange={(e) => setForm({ ...form, issuingAuthority: e.target.value })}
                    placeholder="مثال: مديرية الشؤون الصحية"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم الترخيص
                  </label>
                  <input
                    value={form.licenseNumber}
                    onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                    placeholder="MOH-2026-..."
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الموظف المسؤول عن المتابعة
                  </label>
                  <input
                    value={form.responsiblePerson}
                    onChange={(e) => setForm({ ...form, responsiblePerson: e.target.value })}
                    placeholder="اسم المسؤول الإداري"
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
                    رسوم التجديد المتوقعة (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.renewalCost}
                    onChange={(e) => setForm({ ...form, renewalCost: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التنبيه قبل الانتهاء (أيام)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    value={form.reminderDays}
                    onChange={(e) => setForm({ ...form, reminderDays: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    حالة المتابعة
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="ACTIVE">ساري</option>
                    <option value="UNDER_RENEWAL">جاري إجراءات التجديد</option>
                    <option value="EXPIRING">قرب الانتهاء</option>
                    <option value="EXPIRED">منتهي الصلاحية</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات واشتراطات
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="المستندات المطلوبة للتجديد أو ملاحظات التفتيش..."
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
                  {saving ? 'جاري الحفظ...' : editingId ? 'حفظ التعديلات' : 'حفظ الترخيص'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}