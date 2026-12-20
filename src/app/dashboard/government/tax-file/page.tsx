'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

interface TaxProfile {
  taxRegistrationNumber: string;
  taxCardNumber: string;
  taxCardIssueDate: string;
  taxCardExpiryDate: string;
  commercialRegisterNumber: string;
  commercialRegisterExpiry: string;
  taxOfficeName: string;
  activityCode: string;
  eInvoiceStatus: string;
  eReceiptStatus: string;
  etaRegistrationDate: string;
  accountantName: string;
  accountantPhone: string;
  notes: string;
}

interface TaxFiling {
  id: string;
  filingType: string;
  periodLabel: string;
  filingDate: string | null;
  dueDate: string;
  taxableAmount: number;
  taxDueAmount: number;
  submissionRef: string | null;
  status: string;
  effectiveStatus: string;
  daysUntilDue: number | null;
  notes: string | null;
}

interface InvoiceTaxSummary {
  year: number;
  ytdInvoicesCount: number;
  ytdTaxableSales: number;
  ytdTaxCollected: number;
  defaultTaxRate: number;
  centerName: string;
}

const FILING_TYPES: Record<string, string> = {
  VAT_MONTHLY: 'إقرار قيمة مضافة شهري',
  INCOME_ANNUAL: 'إقرار ضريبة الدخل السنوي',
  WITHHOLDING_QUARTERLY: 'نموذج 41 (خصم وتحصيل ربع سنوي)',
  PAYROLL_QUARTERLY: 'إقرار كسب العمل ربع سنوي',
  E_INVOICE_BATCH: 'مطابقة الفاتورة / الإيصال الإلكتروني',
};

const FILING_STATUS_META: Record<string, { label: string; textClass: string }> = {
  DRAFT: { label: 'مسودة قيد الإعداد', textClass: 'text-slate-600' },
  SUBMITTED: { label: 'تم التقديم', textClass: 'text-sky-700' },
  PAID: { label: 'تم التقديم والسداد', textClass: 'text-emerald-700' },
  LATE: { label: 'متأخر عن الموعد', textClass: 'text-rose-700' },
};

const ETA_LABELS: Record<string, string> = {
  ACTIVE: 'مفعّل ومربوط بالمنظومة',
  IN_PROGRESS: 'جاري التسجيل والربط',
  NOT_REGISTERED: 'غير مسجل بعد',
};

function fmtMoney(v: number) {
  return Number(v || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function TaxFilePage() {
  const [profile, setProfile] = useState<TaxProfile>({
    taxRegistrationNumber: '',
    taxCardNumber: '',
    taxCardIssueDate: '',
    taxCardExpiryDate: '',
    commercialRegisterNumber: '',
    commercialRegisterExpiry: '',
    taxOfficeName: '',
    activityCode: '',
    eInvoiceStatus: 'IN_PROGRESS',
    eReceiptStatus: 'IN_PROGRESS',
    etaRegistrationDate: '',
    accountantName: '',
    accountantPhone: '',
    notes: '',
  });
  const [filings, setFilings] = useState<TaxFiling[]>([]);
  const [summary, setSummary] = useState<InvoiceTaxSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [error, setError] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingFiling, setSavingFiling] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const emptyFilingForm = {
    filingType: 'VAT_MONTHLY',
    periodLabel: today.slice(0, 7),
    dueDate: today,
    filingDate: '',
    taxableAmount: '',
    taxDueAmount: '',
    submissionRef: '',
    status: 'DRAFT',
    notes: '',
  };
  const [filingForm, setFilingForm] = useState(emptyFilingForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/tax-file', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب الملف الضريبي');
      if (data.profile) {
        setProfile({
          taxRegistrationNumber: data.profile.taxRegistrationNumber || '',
          taxCardNumber: data.profile.taxCardNumber || '',
          taxCardIssueDate: data.profile.taxCardIssueDate || '',
          taxCardExpiryDate: data.profile.taxCardExpiryDate || '',
          commercialRegisterNumber: data.profile.commercialRegisterNumber || '',
          commercialRegisterExpiry: data.profile.commercialRegisterExpiry || '',
          taxOfficeName: data.profile.taxOfficeName || '',
          activityCode: data.profile.activityCode || '',
          eInvoiceStatus: data.profile.eInvoiceStatus || 'IN_PROGRESS',
          eReceiptStatus: data.profile.eReceiptStatus || 'IN_PROGRESS',
          etaRegistrationDate: data.profile.etaRegistrationDate || '',
          accountantName: data.profile.accountantName || '',
          accountantPhone: data.profile.accountantPhone || '',
          notes: data.profile.notes || '',
        });
      }
      setFilings(data.filings || []);
      setSummary(data.invoiceTaxSummary || null);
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSavedMsg('');
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/government/tax-file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(profile),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ بيانات البطاقة الضريبية');
      setProfileSavedMsg('تم حفظ بيانات البطاقة الضريبية ومزامنتها مع إعدادات المركز');
      setTimeout(() => setProfileSavedMsg(''), 4000);
    } catch (e: any) {
      setError(e.message || 'تعذر حفظ البيانات');
    } finally {
      setSavingProfile(false);
    }
  };

  const openCreateFiling = () => {
    setEditingId(null);
    setFormError('');
    setFilingForm(emptyFilingForm);
    setShowModal(true);
  };

  const openEditFiling = (f: TaxFiling) => {
    setEditingId(f.id);
    setFormError('');
    setFilingForm({
      filingType: f.filingType,
      periodLabel: f.periodLabel,
      dueDate: f.dueDate,
      filingDate: f.filingDate || '',
      taxableAmount: String(f.taxableAmount || 0),
      taxDueAmount: String(f.taxDueAmount || 0),
      submissionRef: f.submissionRef || '',
      status: f.status,
      notes: f.notes || '',
    });
    setShowModal(true);
  };

  const handleSaveFiling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFiling(true);
    setFormError('');
    try {
      const headers = await getAuthHeaders();
      const method = editingId ? 'PATCH' : 'POST';
      const payload = editingId ? { id: editingId, ...filingForm } : filingForm;
      const res = await fetch('/api/government/tax-file', {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الإقرار الضريبي');
      setShowModal(false);
      await loadData();
    } catch (e: any) {
      setFormError(e.message || 'حدث خطأ');
    } finally {
      setSavingFiling(false);
    }
  };

  const handleDeleteFiling = async (id: string) => {
    const headers = await getAuthHeaders();
    const res = await fetch(`/api/government/tax-file?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setConfirmDeleteId(null);
      await loadData();
    }
  };

  const filingStats = useMemo(() => {
    const submitted = filings.filter((f) => f.status === 'SUBMITTED' || f.status === 'PAID').length;
    const late = filings.filter((f) => f.effectiveStatus === 'LATE').length;
    return { submitted, late };
  }, [filings]);

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto w-full space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الملف الضريبي</h1>
          <p className="text-xs text-slate-500 mt-1">
            بيانات البطاقة الضريبية والسجل التجاري، حالة الفاتورة والإيصال الإلكتروني (ETA)، وسجل الإقرارات الضريبية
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
            onClick={openCreateFiling}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            تسجيل إقرار ضريبي
          </button>
        </div>
      </div>

      {/* Live Year Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">مبيعات فواتير {summary?.year || new Date().getFullYear()}</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(summary?.ytdTaxableSales || 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {summary?.ytdInvoicesCount || 0} فاتورة صادرة
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">إجمالي الضريبة المحصلة بالنظام</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums" dir="ltr">
            EGP {fmtMoney(summary?.ytdTaxCollected || 0)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            النسبة الافتراضية: {summary?.defaultTaxRate || 0}%
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">حالة الفاتورة الإلكترونية (ETA)</div>
          <div
            className={`text-sm font-bold mt-2 ${
              profile.eInvoiceStatus === 'ACTIVE'
                ? 'text-emerald-700'
                : profile.eInvoiceStatus === 'IN_PROGRESS'
                ? 'text-amber-700'
                : 'text-slate-600'
            }`}
          >
            {ETA_LABELS[profile.eInvoiceStatus] || profile.eInvoiceStatus}
          </div>
        </div>
        <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80">
          <div className="text-xs text-slate-500">الإقرارات المقدمة / المتأخرة</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
            <span className="text-emerald-600">{filingStats.submitted}</span>
            <span className="text-slate-300 mx-1.5">/</span>
            <span className={filingStats.late > 0 ? 'text-rose-600' : 'text-slate-400'}>
              {filingStats.late}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs">
          {error}
        </div>
      )}

      {profileSavedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {profileSavedMsg}
        </div>
      )}

      {/* Tax Card & ETA Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              بيانات البطاقة الضريبية والسجل التجاري ومنظومة الفاتورة الإلكترونية
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يتم ربط رقم التسجيل الضريبي تلقائياً مع ملف المركز وإعدادات طباعة الفواتير
            </p>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingProfile ? 'جاري الحفظ...' : 'حفظ بيانات الملف الضريبي'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              رقم التسجيل الضريبي (9 أرقام)
            </label>
            <input
              value={profile.taxRegistrationNumber}
              onChange={(e) => setProfile({ ...profile, taxRegistrationNumber: e.target.value })}
              placeholder="مثال: 412-889-102"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              رقم ملف البطاقة الضريبية
            </label>
            <input
              value={profile.taxCardNumber}
              onChange={(e) => setProfile({ ...profile, taxCardNumber: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              تاريخ انتهاء البطاقة الضريبية
            </label>
            <input
              type="date"
              value={profile.taxCardExpiryDate}
              onChange={(e) => setProfile({ ...profile, taxCardExpiryDate: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              رقم السجل التجاري
            </label>
            <input
              value={profile.commercialRegisterNumber}
              onChange={(e) => setProfile({ ...profile, commercialRegisterNumber: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              انتهاء السجل التجاري
            </label>
            <input
              type="date"
              value={profile.commercialRegisterExpiry}
              onChange={(e) => setProfile({ ...profile, commercialRegisterExpiry: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              مأمورية الضرائب التابع لها
            </label>
            <input
              value={profile.taxOfficeName}
              onChange={(e) => setProfile({ ...profile, taxOfficeName: e.target.value })}
              placeholder="مثال: مأمورية ضرائب المهن الحرة"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              حالة الفاتورة الإلكترونية (ETA)
            </label>
            <select
              value={profile.eInvoiceStatus}
              onChange={(e) => setProfile({ ...profile, eInvoiceStatus: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            >
              <option value="ACTIVE">مفعّل ومربوط بالمنظومة</option>
              <option value="IN_PROGRESS">جاري التسجيل والربط</option>
              <option value="NOT_REGISTERED">غير مسجل بعد</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              حالة الإيصال الإلكتروني
            </label>
            <select
              value={profile.eReceiptStatus}
              onChange={(e) => setProfile({ ...profile, eReceiptStatus: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            >
              <option value="ACTIVE">مفعّل ومربوط بالمنظومة</option>
              <option value="IN_PROGRESS">جاري التسجيل والربط</option>
              <option value="NOT_REGISTERED">غير مسجل بعد</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              كود النشاط الضريبي
            </label>
            <input
              value={profile.activityCode}
              onChange={(e) => setProfile({ ...profile, activityCode: e.target.value })}
              placeholder="مثال: 8620"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              المحاسب القانوني للمركز
            </label>
            <input
              value={profile.accountantName}
              onChange={(e) => setProfile({ ...profile, accountantName: e.target.value })}
              placeholder="اسم المكتب أو المحاسب القانوني"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              هاتف المحاسب القانوني
            </label>
            <input
              value={profile.accountantPhone}
              onChange={(e) => setProfile({ ...profile, accountantPhone: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              تاريخ التسجيل بالمنظومة الإلكترونية
            </label>
            <input
              type="date"
              value={profile.etaRegistrationDate}
              onChange={(e) => setProfile({ ...profile, etaRegistrationDate: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>
      </form>

      {/* Tax Filings Register */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">سجل الإقرارات الضريبية</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              متابعة الإقرارات الشهرية والربع سنوية والسنوية وأرقام التقديم الإلكتروني
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateFiling}
            className="text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            إقرار جديد
          </button>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">جاري تحميل الإقرارات...</div>
          ) : filings.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2.5">
              <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-700">لا توجد إقرارات مسجلة بعد</div>
              <p className="text-xs text-slate-500">
                ابدأ بتسجيل إقرارات القيمة المضافة أو كسب العمل أو ضريبة الدخل لمتابعة مواعيد تقديمها.
              </p>
            </div>
          ) : (
            <table className="w-full text-right border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                <tr>
                  <th className="px-4 py-3">نوع الإقرار</th>
                  <th className="px-4 py-3">الفترة</th>
                  <th className="px-4 py-3">آخر موعد للتقديم</th>
                  <th className="px-4 py-3">الوعاء الضريبي</th>
                  <th className="px-4 py-3">الضريبة المستحقة</th>
                  <th className="px-4 py-3">مرجع التقديم</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filings.map((f) => {
                  const meta = FILING_STATUS_META[f.effectiveStatus] || FILING_STATUS_META.DRAFT;
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {FILING_TYPES[f.filingType] || f.filingType}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">{f.periodLabel}</td>
                      <td className="px-4 py-3 tabular-nums">
                        <div className="font-semibold text-slate-800">{f.dueDate}</div>
                        {f.filingDate && (
                          <div className="text-[11px] text-slate-400">قُدّم في {f.filingDate}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700" dir="ltr">
                        EGP {fmtMoney(f.taxableAmount)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900" dir="ltr">
                        EGP {fmtMoney(f.taxDueAmount)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {f.submissionRef || '—'}
                      </td>
                      <td className={`px-4 py-3 font-bold ${meta.textClass}`}>{meta.label}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditFiling(f)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            تعديل
                          </button>
                          <span className="text-slate-300">|</span>
                          {confirmDeleteId === f.id ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteFiling(f.id)}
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
                              onClick={() => setConfirmDeleteId(f.id)}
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

      {/* Add / Edit Filing Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'تعديل الإقرار الضريبي' : 'تسجيل إقرار ضريبي جديد'}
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

            <form onSubmit={handleSaveFiling} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نوع الإقرار *
                  </label>
                  <select
                    value={filingForm.filingType}
                    onChange={(e) => setFilingForm({ ...filingForm, filingType: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="VAT_MONTHLY">إقرار قيمة مضافة شهري</option>
                    <option value="INCOME_ANNUAL">إقرار ضريبة الدخل السنوي</option>
                    <option value="WITHHOLDING_QUARTERLY">نموذج 41 (خصم وتحصيل ربع سنوي)</option>
                    <option value="PAYROLL_QUARTERLY">إقرار كسب العمل ربع سنوي</option>
                    <option value="E_INVOICE_BATCH">مطابقة الفاتورة / الإيصال الإلكتروني</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الفترة الضريبية *
                  </label>
                  <input
                    required
                    value={filingForm.periodLabel}
                    onChange={(e) => setFilingForm({ ...filingForm, periodLabel: e.target.value })}
                    placeholder="2026-12 أو Q4 2026"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    آخر موعد للتقديم *
                  </label>
                  <input
                    required
                    type="date"
                    value={filingForm.dueDate}
                    onChange={(e) => setFilingForm({ ...filingForm, dueDate: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الوعاء الضريبي (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={filingForm.taxableAmount}
                    onChange={(e) =>
                      setFilingForm({ ...filingForm, taxableAmount: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الضريبة المستحقة (EGP)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={filingForm.taxDueAmount}
                    onChange={(e) => setFilingForm({ ...filingForm, taxDueAmount: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    الحالة
                  </label>
                  <select
                    value={filingForm.status}
                    onChange={(e) => setFilingForm({ ...filingForm, status: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none focus:border-teal-600"
                  >
                    <option value="DRAFT">مسودة قيد الإعداد</option>
                    <option value="SUBMITTED">تم التقديم إلكترونياً</option>
                    <option value="PAID">تم التقديم والسداد</option>
                    <option value="LATE">متأخر</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رقم مرجع التقديم (ETA)
                  </label>
                  <input
                    value={filingForm.submissionRef}
                    onChange={(e) =>
                      setFilingForm({ ...filingForm, submissionRef: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ملاحظات
                  </label>
                  <textarea
                    rows={2}
                    value={filingForm.notes}
                    onChange={(e) => setFilingForm({ ...filingForm, notes: e.target.value })}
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
                  disabled={savingFiling}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {savingFiling ? 'جاري الحفظ...' : 'حفظ الإقرار'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
