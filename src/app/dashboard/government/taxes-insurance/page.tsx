'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Search,
  Wallet,
  Trash2,
  Pencil,
  X,
  CheckCircle2,
  Users,
  Calculator,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface TaxInsuranceRecord {
  id: string;
  recordType: string;
  title: string;
  periodLabel: string;
  authorityName: string | null;
  referenceNumber: string | null;
  dueDate: string;
  paidDate: string | null;
  employeeCount: number;
  employeeShare: number;
  employerShare: number;
  amount: number;
  paidAmount: number;
  status: string;
  effectiveStatus: string;
  daysUntilDue: number | null;
  safeId: string | null;
  expenseId: string | null;
  notes: string | null;
}

interface IntegrationSummary {
  currentMonthKey: string;
  monthlyInvoiceTax: number;
  ytdInvoiceTax: number;
  monthlyTaxableSales: number;
  activeStaffCount: number;
  totalMonthlySalaries: number;
  estimatedEmployerShare: number;
  estimatedEmployeeShare: number;
  estimatedTotalInsurance: number;
}

interface SafeOption {
  id: string;
  name: string;
  currentBalance: number;
}

const TYPE_LABELS: Record<string, string> = {
  SOCIAL_INSURANCE: 'التأمينات الاجتماعية',
  VAT: 'ضريبة القيمة المضافة',
  INCOME_TAX: 'ضريبة الدخل',
  WITHHOLDING_TAX: 'ضريبة الخصم والتحصيل',
  PAYROLL_TAX: 'ضريبة كسب العمل (المرتبات)',
  STAMP_TAX: 'ضريبة الدمغة',
};

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  PENDING: { label: 'قيد الاستحقاق', textClass: 'text-amber-700' },
  PARTIAL: { label: 'مسدد جزئياً', textClass: 'text-sky-700' },
  PAID: { label: 'تم السداد', textClass: 'text-emerald-700' },
  OVERDUE: { label: 'متأخر السداد', textClass: 'text-rose-700' },
};

function fmtMoney(v: number) {
  return Number(v || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function TaxesInsurancePage() {
  const [records, setRecords] = useState<TaxInsuranceRecord[]>([]);
  const [integration, setIntegration] = useState<IntegrationSummary | null>(null);
  const [safes, setSafes] = useState<SafeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'INSURANCE' | 'TAXES'>('ALL');
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Settlement modal
  const [settleTarget, setSettleTarget] = useState<TaxInsuranceRecord | null>(null);
  const [settleSafeId, setSettleSafeId] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(new Date().toISOString().slice(0, 10));
  const [settling, setSettling] = useState(false);
  const [settleError, setSettleError] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);

  const emptyForm = {
    recordType: 'SOCIAL_INSURANCE',
    title: '',
    periodLabel: currentMonth,
    authorityName: 'الهيئة القومية للتأمين الاجتماعي',
    referenceNumber: '',
    dueDate: today,
    employeeCount: '0',
    employeeShare: '0',
    employerShare: '0',
    amount: '',
    status: 'PENDING',
    notes: '',
  };

  const [form, setForm] = useState(emptyForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/taxes-insurance', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل بيانات الضرائب والتأمينات');
      setRecords(data.records || []);
      setIntegration(data.integration || null);
      setSafes(data.safes || []);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (typeFilter === 'INSURANCE' && r.recordType !== 'SOCIAL_INSURANCE') return false;
      if (typeFilter === 'TAXES' && r.recordType === 'SOCIAL_INSURANCE') return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.periodLabel.toLowerCase().includes(q) ||
        (r.referenceNumber || '').toLowerCase().includes(q) ||
        (r.authorityName || '').toLowerCase().includes(q)
      );
    });
  }, [records, typeFilter, search]);

  const totals = useMemo(() => {
    const totalDue = records.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalPaid = records.reduce((s, r) => s + Number(r.paidAmount || 0), 0);
    const pendingBalance = Math.max(0, totalDue - totalPaid);
    const overdueCount = records.filter((r) => r.effectiveStatus === 'OVERDUE').length;
    return { totalDue, totalPaid, pendingBalance, overdueCount };
  }, [records]);

  const openPrefilledInsurance = () => {
    setEditingId(null);
    setFormError('');
    setForm({
      recordType: 'SOCIAL_INSURANCE',
      title: `اشتراك التأمينات الاجتماعية لشهر ${integration?.currentMonthKey || currentMonth}`,
      periodLabel: integration?.currentMonthKey || currentMonth,
      authorityName: 'الهيئة القومية للتأمين الاجتماعي',
      referenceNumber: '',
      dueDate: today,
      employeeCount: String(integration?.activeStaffCount ?? 0),
      employeeShare: String(integration?.estimatedEmployeeShare ?? 0),
      employerShare: String(integration?.estimatedEmployerShare ?? 0),
      amount: String(integration?.estimatedTotalInsurance ?? 0),
      status: 'PENDING',
      notes: 'محتسب تلقائياً من قاعدة رواتب الموارد البشرية (18.75% حصة المنشأة + 11% حصة العامل).',
    });
    setShowModal(true);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormError('');
    setForm(emptyForm);
    setShowModal(true);
  };

  const openEditModal = (rec: TaxInsuranceRecord) => {
    setEditingId(rec.id);
    setFormError('');
    setForm({
      recordType: rec.recordType,
      title: rec.title,
      periodLabel: rec.periodLabel,
      authorityName: rec.authorityName || '',
      referenceNumber: rec.referenceNumber || '',
      dueDate: rec.dueDate,
      employeeCount: String(rec.employeeCount || 0),
      employeeShare: String(rec.employeeShare || 0),
      employerShare: String(rec.employerShare || 0),
      amount: String(rec.amount || 0),
      status: rec.status,
      notes: rec.notes || '',
    });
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
      const res = await fetch('/api/government/taxes-insurance', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر الحفظ');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ أثناء الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const openSettleModal = (rec: TaxInsuranceRecord) => {
    const remaining = Math.max(0, Number(rec.amount || 0) - Number(rec.paidAmount || 0));
    setSettleTarget(rec);
    setSettleSafeId(safes[0]?.id || '');
    setSettleAmount(String(remaining > 0 ? remaining : rec.amount));
    setSettleDate(today);
    setSettleError('');
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setSettling(true);
    setSettleError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/taxes-insurance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: settleTarget.id,
          action: 'SETTLE_AND_POST_EXPENSE',
          safeId: settleSafeId || null,
          paidAmount: Number(settleAmount || 0),
          paidDate: settleDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ السداد');
      setSettleTarget(null);
      await loadData();
    } catch (e: any) {
      setSettleError(e.message || 'تعذر السداد');
    } finally {
      setSettling(false);
    }
  };

  const handleDelete = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/taxes-insurance?id=${encodeURIComponent(id)}`, {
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
          <h1 className="text-xl font-bold text-slate-900">الضرائب والتأمينات</h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة الاستحقاقات الضريبية والتأمينات الاجتماعية المرتبطة بالحسابات والموارد البشرية مع الترحيل المباشر للمصروفات
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openPrefilledInsurance}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Users className="w-4 h-4 text-teal-600" />
            احتساب تأمينات الشهر من HR
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            تسجيل استحقاق جديد
          </button>
        </div>
      </div>

      {/* Live Integration Strip (Accounting + HR) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">ضريبة فواتير الشهر الحالي (الحسابات)</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(integration?.monthlyInvoiceTax || 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
            إجمالي العام: EGP {fmtMoney(integration?.ytdInvoiceTax || 0)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">تقدير التأمينات الشهرية (الموارد البشرية)</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(integration?.estimatedTotalInsurance || 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {integration?.activeStaffCount || 0} موظف نشط · رواتب {fmtMoney(integration?.totalMonthlySalaries || 0)}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي المسدد</div>
          <div className="text-lg font-bold text-emerald-600 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(totals.totalPaid)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            من أصل {fmtMoney(totals.totalDue)} مسجل
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">رصيد مستحق للسداد</div>
          <div
            className={`text-lg font-bold mt-1 tabular-nums ${
              totals.overdueCount > 0 ? 'text-rose-600' : 'text-amber-700'
            }`}
            dir="ltr"
          >
            EGP {fmtMoney(totals.pendingBalance)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {totals.overdueCount > 0 ? `${totals.overdueCount} استحقاق متأخر` : 'لا توجد متأخرات حالياً'}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {/* Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'ALL', label: `الكل (${records.length})` },
                {
                  id: 'INSURANCE',
                  label: `التأمينات (${records.filter((r) => r.recordType === 'SOCIAL_INSURANCE').length})`,
                },
                {
                  id: 'TAXES',
                  label: `الضرائب (${records.filter((r) => r.recordType !== 'SOCIAL_INSURANCE').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  typeFilter === tab.id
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
              placeholder="بحث بالعنوان، الفترة، الرقم المرجعي..."
              className="w-full border border-slate-200 rounded-xl pr-9 pl-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-14 text-center text-xs text-slate-400">
              جاري تحميل سجلات الضرائب والتأمينات...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <Calculator className="w-9 h-9 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">
                لا توجد استحقاقات ضريبية أو تأمينية مسجلة بعد
              </div>
              <p className="text-xs text-slate-500">
                يمكنك احتساب قسط التأمينات تلقائياً من رواتب الموظفين أو تسجيل إقرار ضريبي جديد.
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openPrefilledInsurance}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                >
                  احتساب تأمينات الشهر
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  إضافة استحقاق جديد
                </button>
              </div>
            </div>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">البيان والنوع</th>
                  <th className="px-4 py-3">الفترة</th>
                  <th className="px-4 py-3">تاريخ الاستحقاق</th>
                  <th className="px-4 py-3">المبلغ المستحق</th>
                  <th className="px-4 py-3">المسدد</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((rec) => {
                  const meta = STATUS_META[rec.effectiveStatus] || STATUS_META.PENDING;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 text-sm">{rec.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{TYPE_LABELS[rec.recordType] || rec.recordType}</span>
                          {rec.authorityName && (
                            <>
                              <span>·</span>
                              <span>{rec.authorityName}</span>
                            </>
                          )}
                          {rec.referenceNumber && (
                            <>
                              <span>·</span>
                              <span className="font-mono">{rec.referenceNumber}</span>
                            </>
                          )}
                          {rec.expenseId && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-700 font-semibold">مرحّل للمصروفات</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{rec.periodLabel}</td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-semibold text-slate-800">{rec.dueDate}</div>
                        {rec.paidDate && (
                          <div className="text-[11px] text-emerald-700">سُدد في {rec.paidDate}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                        EGP {fmtMoney(rec.amount)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-emerald-700" dir="ltr">
                        EGP {fmtMoney(rec.paidAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-bold ${meta.textClass}`}>{meta.label}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {rec.status !== 'PAID' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openSettleModal(rec)}
                                className="text-emerald-700 hover:text-emerald-900 font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Wallet className="w-3.5 h-3.5" />
                                سداد وترحيل
                              </button>
                              <span className="text-slate-300">|</span>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === rec.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDelete(rec.id)}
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
                              onClick={() => setConfirmDeleteId(rec.id)}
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

      {/* Create / Edit Modal */}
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
                {editingId ? 'تعديل استحقاق ضريبي / تأميني' : 'تسجيل استحقاق ضرائب أو تأمينات'}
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
                    نوع الاستحقاق *
                  </label>
                  <select
                    value={form.recordType}
                    onChange={(e) => setForm({ ...form, recordType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="SOCIAL_INSURANCE">التأمينات الاجتماعية</option>
                    <option value="VAT">ضريبة القيمة المضافة</option>
                    <option value="INCOME_TAX">ضريبة الدخل</option>
                    <option value="WITHHOLDING_TAX">ضريبة الخصم والتحصيل</option>
                    <option value="PAYROLL_TAX">ضريبة كسب العمل (المرتبات)</option>
                    <option value="STAMP_TAX">ضريبة الدمغة</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الفترة (شهر / ربع سنة) *
                  </label>
                  <input
                    required
                    value={form.periodLabel}
                    onChange={(e) => setForm({ ...form, periodLabel: e.target.value })}
                    placeholder="2026-12 أو Q4 2026"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    البيان / العنوان *
                  </label>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="مثال: سداد اشتراكات التأمينات الاجتماعية لشهر ديسمبر"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الجهة الحكومية
                  </label>
                  <input
                    value={form.authorityName}
                    onChange={(e) => setForm({ ...form, authorityName: e.target.value })}
                    placeholder="مصلحة الضرائب / التأمينات"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم المطالبة / المرجع
                  </label>
                  <input
                    value={form.referenceNumber}
                    onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    تاريخ الاستحقاق *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    إجمالي المبلغ المستحق (EGP) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                {form.recordType === 'SOCIAL_INSURANCE' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        حصة المنشأة (EGP)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.employerShare}
                        onChange={(e) => {
                          const emp = Number(e.target.value || 0);
                          const wrk = Number(form.employeeShare || 0);
                          setForm({
                            ...form,
                            employerShare: e.target.value,
                            amount: String((emp + wrk).toFixed(2)),
                          });
                        }}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        حصة الموظفين (EGP)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.employeeShare}
                        onChange={(e) => {
                          const wrk = Number(e.target.value || 0);
                          const emp = Number(form.employerShare || 0);
                          setForm({
                            ...form,
                            employeeShare: e.target.value,
                            amount: String((emp + wrk).toFixed(2)),
                          });
                        }}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                      />
                    </div>
                  </>
                )}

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
                  {saving ? 'جاري الحفظ...' : 'حفظ السجل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle & Post to Accounting Expense Modal */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSettleTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">سداد وترحيل للمصروفات</h2>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 text-xs space-y-1">
              <div className="font-bold text-slate-900">{settleTarget.title}</div>
              <div className="text-slate-500">
                الفترة: {settleTarget.periodLabel} · المستحق: EGP {fmtMoney(settleTarget.amount)}
              </div>
            </div>

            {settleError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2.5 rounded-xl text-xs">
                {settleError}
              </div>
            )}

            <form onSubmit={handleSettle} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ المسدد (EGP) *
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تاريخ السداد *
                </label>
                <input
                  required
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الخزينة المصروف منها (لترحيل سند مصروف تلقائياً)
                </label>
                <select
                  value={settleSafeId}
                  onChange={(e) => setSettleSafeId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                >
                  <option value="">تسجيل السداد فقط دون خصم من خزينة</option>
                  {safes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (الرصيد: EGP {fmtMoney(s.currentBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={settling}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {settling ? 'جاري التنفيذ...' : 'اعتماد السداد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
