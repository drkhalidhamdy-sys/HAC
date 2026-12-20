'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  History,
  Lock,
  Paperclip,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { formatEGP } from '@/lib/safes';

interface SafeClosingLock {
  safeId: string;
  safeName: string;
  latestClosedDate: string;
}

interface PeriodLockPolicy {
  accountingLockDate: string | null;
  autoLockOnDailyClosing: boolean;
  latestGlobalDailyClosingDate: string | null;
  safeClosingLocks: SafeClosingLock[];
  todayYmd: string;
}

interface RetroactiveRequestItem {
  id: string;
  requestNumber: string;
  entityType: 'EXPENSE_ADD' | 'EXPENSE_ADJUST' | 'INVOICE_ADD' | 'INVOICE_ADJUST';
  targetEntityId: string | null;
  effectiveDate: string;
  amount: number;
  safeId: string | null;
  safeName: string;
  reason: string;
  evidenceName: string | null;
  evidenceDataUrl: string | null;
  payload: Record<string, any>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedById: string;
  requestedByName: string;
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  executedEntityId: string | null;
  createdAt: string;
}

interface AuditLogItem {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  oldData: Record<string, any> | null;
  newData: Record<string, any> | null;
  userName: string;
  userRole: string;
  createdAt: string;
}

interface FormContext {
  safes: { id: string; name: string; currentBalance: number }[];
  categories: { id: string; name: string; parentId: string | null }[];
  patients: { id: string; fullName: string; fileNumber: string }[];
  doctors: { id: string; fullName: string }[];
  services: { id: string; name: string; price: number }[];
  recentExpenses: {
    id: string;
    voucherNo: string;
    amount: number;
    description: string | null;
    expenseDate: string;
    safeId: string | null;
  }[];
  recentInvoices: {
    id: string;
    invoiceNumber: string;
    patientName: string;
    totalAmount: number;
    paidAmount: number;
    status: string;
    invoiceDate: string | null;
    createdAt: string;
  }[];
}

const ENTITY_TYPE_META: Record<
  RetroactiveRequestItem['entityType'],
  { label: string; shortLabel: string; color: string }
> = {
  EXPENSE_ADD: {
    label: 'إضافة مصروف لفترة سابقة',
    shortLabel: 'مصروف سابق',
    color: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  EXPENSE_ADJUST: {
    label: 'تسوية / عكس مصروف مقفل',
    shortLabel: 'تسوية مصروف',
    color: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  INVOICE_ADD: {
    label: 'إضافة فاتورة لفترة سابقة',
    shortLabel: 'فاتورة سابقة',
    color: 'bg-sky-50 text-[#0369a1] border-sky-200',
  },
  INVOICE_ADJUST: {
    label: 'تسوية / إشعار دائن لفاتورة مقفلة',
    shortLabel: 'تسوية فاتورة',
    color: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
};

const AUDIT_ACTION_LABELS: Record<string, { label: string; tone: string }> = {
  UPDATE_PERIOD_LOCK: {
    label: 'تحديث تاريخ إقفال الفترة',
    tone: 'bg-slate-100 text-slate-800',
  },
  CREATE_RETROACTIVE_REQUEST: {
    label: 'رفع طلب أثر رجعي',
    tone: 'bg-amber-50 text-amber-800',
  },
  APPROVE_RETROACTIVE_REQUEST: {
    label: 'اعتماد وتنفيذ أثر رجعي',
    tone: 'bg-emerald-50 text-emerald-800',
  },
  REJECT_RETROACTIVE_REQUEST: {
    label: 'رفض طلب أثر رجعي',
    tone: 'bg-rose-50 text-rose-800',
  },
  BACKDATED_EXPENSE_CREATE: {
    label: 'تسجيل مصروف بتاريخ سابق',
    tone: 'bg-amber-50 text-amber-800',
  },
  BACKDATED_INVOICE_CREATE: {
    label: 'تسجيل فاتورة بتاريخ سابق',
    tone: 'bg-sky-50 text-sky-800',
  },
  BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE: {
    label: 'منع إضافة مصروف في فترة مقفلة',
    tone: 'bg-rose-100 text-rose-900',
  },
  BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE: {
    label: 'منع حذف مصروف في فترة مقفلة',
    tone: 'bg-rose-100 text-rose-900',
  },
  BLOCKED_LOCKED_PERIOD_INVOICE_CREATE: {
    label: 'منع إضافة فاتورة في فترة مقفلة',
    tone: 'bg-rose-100 text-rose-900',
  },
  BLOCKED_LOCKED_PERIOD_INVOICE_EDIT: {
    label: 'منع تعديل فاتورة في فترة مقفلة',
    tone: 'bg-rose-100 text-rose-900',
  },
};

function getYesterdayYmd(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function getEndOfLastMonthYmd(): string {
  const d = new Date();
  const lastDayPrevMonth = new Date(d.getFullYear(), d.getMonth(), 0);
  const y = lastDayPrevMonth.getFullYear();
  const m = String(lastDayPrevMonth.getMonth() + 1).padStart(2, '0');
  const day = String(lastDayPrevMonth.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetween(ymdA: string, isoB: string): number {
  const a = new Date(`${ymdA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function isSafeEvidenceUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/jpeg;base64,') ||
    url.startsWith('data:image/jpg;base64,') ||
    url.startsWith('data:image/webp;base64,') ||
    url.startsWith('data:application/pdf;base64,')
  );
}

export default function PeriodLockClient() {
  const [loading, setLoading] = useState(true);
  const [policy, setPolicy] = useState<PeriodLockPolicy | null>(null);
  const [canManageLock, setCanManageLock] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [requests, setRequests] = useState<RetroactiveRequestItem[]>([]);
  const [auditTrail, setAuditTrail] = useState<AuditLogItem[]>([]);
  const [context, setContext] = useState<FormContext>({
    safes: [],
    categories: [],
    patients: [],
    doctors: [],
    services: [],
    recentExpenses: [],
    recentInvoices: [],
  });

  // Policy form state
  const [lockDateInput, setLockDateInput] = useState('');
  const [autoLockInput, setAutoLockInput] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // View & Filter state
  const [activeSection, setActiveSection] = useState<'REQUESTS' | 'AUDIT'>('REQUESTS');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');

  // Create Request modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [entityType, setEntityType] =
    useState<RetroactiveRequestItem['entityType']>('EXPENSE_ADD');
  const [effectiveDate, setEffectiveDate] = useState(getYesterdayYmd());
  const [amount, setAmount] = useState('');
  const [safeId, setSafeId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [targetEntityId, setTargetEntityId] = useState('');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'DECREASE' | 'INCREASE'>('DECREASE');
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [markAsPaid, setMarkAsPaid] = useState(true);
  const [reason, setReason] = useState('');
  const [evidenceName, setEvidenceName] = useState<string | null>(null);
  const [evidenceDataUrl, setEvidenceDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Review modal state
  const [reviewModal, setReviewModal] = useState<{
    req: RetroactiveRequestItem;
    action: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');

  // Evidence preview modal
  const [previewEvidence, setPreviewEvidence] = useState<{
    name: string;
    dataUrl: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  const loadAllData = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }

      const [lockRes, reqRes] = await Promise.all([
        fetch('/api/finance/period-lock', { headers, cache: 'no-store' }),
        fetch('/api/finance/retroactive-requests', { headers, cache: 'no-store' }),
      ]);

      if (lockRes.ok) {
        const lockData = await lockRes.json();
        if (lockData.policy) {
          setPolicy(lockData.policy);
          setLockDateInput(lockData.policy.accountingLockDate || '');
          setAutoLockInput(Boolean(lockData.policy.autoLockOnDailyClosing));
        }
        setCanManageLock(Boolean(lockData.canManageLock));
        if (Array.isArray(lockData.auditTrail)) {
          setAuditTrail(lockData.auditTrail);
        }
      }

      if (reqRes.ok) {
        const reqData = await reqRes.json();
        if (Array.isArray(reqData.requests)) setRequests(reqData.requests);
        setCanApprove(Boolean(reqData.canApprove));
        if (reqData.context) {
          setContext(reqData.context);
          setSafeId((prev) => prev || reqData.context.safes?.[0]?.id || '');
          setCategoryId((prev) => prev || reqData.context.categories?.[0]?.id || '');
          setPatientId((prev) => prev || reqData.context.patients?.[0]?.id || '');
        }
      }
    } catch (err) {
      console.error('Failed to load period lock data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadAllData();
      } else {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [loadAllData]);

  const counts = useMemo(
    () => ({
      total: requests.length,
      pending: requests.filter((r) => r.status === 'PENDING').length,
      approved: requests.filter((r) => r.status === 'APPROVED').length,
      rejected: requests.filter((r) => r.status === 'REJECTED').length,
    }),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'ALL') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const handleSavePolicy = async (overrideDate?: string | null) => {
    setSavingPolicy(true);
    try {
      const headers = await getAuthHeaders();
      const targetLockDate =
        overrideDate !== undefined ? overrideDate : lockDateInput.trim() || null;
      const res = await fetch('/api/finance/period-lock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          accountingLockDate: targetLockDate,
          autoLockOnDailyClosing: autoLockInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ إعدادات الإقفال');
      if (data.policy) {
        setPolicy(data.policy);
        setLockDateInput(data.policy.accountingLockDate || '');
        setAutoLockInput(Boolean(data.policy.autoLockOnDailyClosing));
      }
      showFeedback(
        'success',
        targetLockDate
          ? `تم تحديث إقفال الفترة المحاسبية حتى تاريخ ${targetLockDate} بنجاح`
          : 'تم إلغاء تاريخ الإقفال العام وتحديث السياسة بنجاح'
      );
      await loadAllData();
    } catch (err: any) {
      showFeedback('error', err?.message || 'تعذر تحديث سياسة الإقفال');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setFormError('يُسمح فقط بإرفاق صور (PNG / JPG / WEBP) أو ملف PDF');
      return;
    }
    if (file.size > 1_800_000) {
      setFormError('حجم الملف يتجاوز الحد الأقصى المسموح (1.8 ميجابايت)');
      return;
    }
    setFormError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEvidenceName(file.name);
        setEvidenceDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const openCreateModal = () => {
    setFormError('');
    setEffectiveDate(getYesterdayYmd());
    setAmount('');
    setDescription('');
    setTargetEntityId('');
    setAdjustmentDirection('DECREASE');
    setReason('');
    setEvidenceName(null);
    setEvidenceDataUrl(null);
    setCreateOpen(true);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setFormError('يرجى إدخال مبلغ صحيح أكبر من الصفر');
      return;
    }
    if (reason.trim().length < 5) {
      setFormError('يرجى كتابة سبب واضح وتفصيلي للطلب (5 أحرف على الأقل)');
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/retroactive-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          entityType,
          effectiveDate,
          amount: numAmount,
          safeId: safeId || null,
          categoryId: categoryId || undefined,
          description: description.trim() || undefined,
          targetEntityId: targetEntityId || null,
          adjustmentDirection,
          patientId: patientId || undefined,
          doctorId: doctorId || null,
          serviceId: serviceId || null,
          markAsPaid,
          reason: reason.trim(),
          evidenceName,
          evidenceDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إرسال الطلب');

      setCreateOpen(false);
      await loadAllData();
      showFeedback(
        'success',
        `تم رفع طلب الأثر الرجعي رقم ${data.request?.requestNumber || ''} بنجاح وبانتظار اعتماد المدير العام`
      );
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ أثناء إرسال الطلب');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    setReviewError('');

    if (reviewModal.action === 'REJECT' && reviewNotes.trim().length < 3) {
      setReviewError('يرجى كتابة سبب الرفض');
      return;
    }

    setReviewSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/finance/retroactive-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          id: reviewModal.req.id,
          action: reviewModal.action,
          reviewNotes: reviewNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ المراجعة');

      const num = reviewModal.req.requestNumber;
      const act = reviewModal.action;
      setReviewModal(null);
      setReviewNotes('');
      await loadAllData();
      showFeedback(
        'success',
        act === 'APPROVE'
          ? `تم اعتماد وتنفيذ الطلب ${num} محاسبياً وتحديث الأرصدة والسجل الرقابي بنجاح`
          : `تم رفض الطلب ${num} وتوثيق السبب في سجل الرقابة`
      );
    } catch (err: any) {
      setReviewError(err?.message || 'تعذر تنفيذ الإجراء');
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full space-y-6 bg-[#f8fafc] min-h-screen" dir="rtl">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">
              إقفال الفترات والأثر الرجعي
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              حماية الفترات المقفلة من التعديل الصامت وإدارة طلبات القيود والتسويات بأثر رجعي باعتماد المدير العام
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          رفع طلب قيد / تسوية لفترة سابقة
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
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
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">تاريخ الإقفال العام</span>
            <Lock className="w-4 h-4 text-[#0284c7]" />
          </div>
          <div className="text-lg font-black text-slate-900 mt-1.5 font-mono" dir="ltr">
            {policy?.accountingLockDate || 'مفتوح'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {policy?.accountingLockDate
              ? 'يُمنع أي إدخال أو حذف مباشر قبل هذا التاريخ'
              : 'لم يُحدد تاريخ إقفال عام بعد'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">قفل الإقفال اليومي للخزائن</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg font-black text-emerald-700 mt-1.5">
            {policy?.autoLockOnDailyClosing ? 'مفعّل تلقائياً' : 'معطّل'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {policy?.latestGlobalDailyClosingDate
              ? `آخر جرد وإقفال: ${policy.latestGlobalDailyClosingDate}`
              : 'لا يوجد جرد يومي معتمد حتى الآن'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-200/90 shadow-xs bg-amber-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-800">طلبات بانتظار الاعتماد</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1 tabular-nums">
            {counts.pending}
          </div>
          <div className="text-[11px] text-amber-700/80 mt-0.5">
            لا تدخل الخزنة إلا بعد موافقة المدير العام
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">حركات رقابية مسجلة</span>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {auditTrail.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            تشمل محاولات التعديل الممنوعة والاعتمادات
          </div>
        </div>
      </div>

      {/* Period Lock Policy Settings (Editable by SUPER_ADMIN) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0284c7]" />
              ضبط سياسة إقفال الفترات المالية
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              أي فاتورة أو مصروف بتاريخ يساوي أو يسبق تاريخ الإقفال أو تاريخ الجرد اليومي المعتمد يُمنع تعديله أو حذفه مباشرة.
            </p>
          </div>
          {!canManageLock && (
            <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">
              للعرض فقط — التعديل بصلاحية المدير العام
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              تاريخ الإقفال المحاسبي العام (يُغلق حتى نهاية هذا اليوم)
            </label>
            <input
              type="date"
              disabled={!canManageLock || savingPolicy}
              value={lockDateInput}
              onChange={(e) => setLockDateInput(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#0284c7]"
            />
          </div>

          <div className="md:col-span-5 flex flex-col gap-2">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={!canManageLock || savingPolicy}
                checked={autoLockInput}
                onChange={(e) => setAutoLockInput(e.target.checked)}
                className="rounded border-slate-300 text-[#0284c7]"
              />
              <span className="text-xs font-bold text-slate-700">
                قفل اليوم تلقائياً عند اعتماد «الجرد والإقفال اليومي» للخزينة
              </span>
            </label>

            {canManageLock && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() => {
                    const d = getYesterdayYmd();
                    setLockDateInput(d);
                    handleSavePolicy(d);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition"
                >
                  إقفال حتى أمس
                </button>
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() => {
                    const d = getEndOfLastMonthYmd();
                    setLockDateInput(d);
                    handleSavePolicy(d);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer transition"
                >
                  إقفال نهاية الشهر الماضي
                </button>
                {policy?.accountingLockDate && (
                  <button
                    type="button"
                    disabled={savingPolicy}
                    onClick={() => {
                      setLockDateInput('');
                      handleSavePolicy(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer transition"
                  >
                    إلغاء الإقفال العام
                  </button>
                )}
              </div>
            )}
          </div>

          {canManageLock && (
            <div className="md:col-span-3 flex justify-end">
              <button
                type="button"
                disabled={savingPolicy}
                onClick={() => handleSavePolicy()}
                className="w-full md:w-auto bg-slate-900 hover:bg-black disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer transition"
              >
                {savingPolicy ? 'جاري الحفظ...' : 'حفظ سياسة الإقفال'}
              </button>
            </div>
          )}
        </div>

        {policy && policy.safeClosingLocks.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-slate-500">الخزائن المقفلة بالجرد اليومي:</span>
            {policy.safeClosingLocks.map((sl) => (
              <span
                key={sl.safeId}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold"
              >
                {sl.safeName}: حتى <span className="font-mono">{sl.latestClosedDate}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Section Switcher & Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeSection}
            onChange={(e) => setActiveSection(e.target.value as 'REQUESTS' | 'AUDIT')}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-black text-slate-800 focus:outline-none focus:border-[#0284c7]"
          >
            <option value="REQUESTS">
              طلبات الأثر الرجعي والاعتماد المزدوج ({counts.total})
            </option>
            <option value="AUDIT">
              التقرير الرقابي لحركات الأثر الرجعي ومحاولات التعديل ({auditTrail.length})
            </option>
          </select>

          {activeSection === 'REQUESTS' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0284c7]"
            >
              <option value="ALL">جميع الحالات ({counts.total})</option>
              <option value="PENDING">بانتظار الاعتماد ({counts.pending})</option>
              <option value="APPROVED">معتمدة ومنفذة ({counts.approved})</option>
              <option value="REJECTED">مرفوضة ({counts.rejected})</option>
            </select>
          )}
        </div>

        <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 text-[#0284c7]" />
          يتم حفظ تاريخ المستند الفعلي وتاريخ الإدخال في السيرفر بشكل مستقل
        </span>
      </div>

      {/* Content Table */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-400">
          جاري تحميل بيانات الرقابة وإقفال الفترات...
        </div>
      ) : activeSection === 'REQUESTS' ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-4">رقم الطلب والنوع</th>
                  <th className="p-4">التاريخ الفعلي / التسجيل</th>
                  <th className="p-4">المبلغ والخزينة</th>
                  <th className="p-4">مقدم الطلب والسبب</th>
                  <th className="p-4">المستند</th>
                  <th className="p-4">الحالة والإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-10 text-center space-y-2">
                      <p className="text-sm font-bold text-slate-600">
                        لا توجد طلبات أثر رجعي في هذا الفلتر حالياً
                      </p>
                      <p className="text-xs text-slate-400">
                        عند الحاجة لإضافة أو تسوية فاتورة أو مصروف في فترة مقفلة، اضغط «رفع طلب قيد / تسوية لفترة سابقة»
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => {
                    const meta = ENTITY_TYPE_META[req.entityType];
                    const gapDays = daysBetween(req.effectiveDate, req.createdAt);
                    const direction = req.payload?.adjustmentDirection;
                    return (
                      <tr key={req.id} className="hover:bg-slate-50/70 align-top">
                        <td className="p-4 space-y-1.5">
                          <div className="font-mono font-black text-slate-900">
                            {req.requestNumber}
                          </div>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.color}`}
                          >
                            {meta.label}
                          </span>
                          {direction && (
                            <div className="text-[10px] font-bold text-slate-500">
                              {direction === 'DECREASE'
                                ? 'اتجاه التسوية: تخفيض / قيد عكسي'
                                : 'اتجاه التسوية: زيادة / قيد إضافي'}
                            </div>
                          )}
                        </td>

                        <td className="p-4 space-y-1">
                          <div className="font-mono font-black text-slate-900">
                            المستند: {req.effectiveDate}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            الرفع: {new Date(req.createdAt).toLocaleString('ar-EG')}
                          </div>
                          {gapDays > 0 && (
                            <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              أثر رجعي ({gapDays} يوم)
                            </span>
                          )}
                        </td>

                        <td className="p-4 space-y-1">
                          <div
                            className="font-mono font-black text-slate-900 text-sm tabular-nums text-right"
                            dir="ltr"
                          >
                            {formatEGP(req.amount)}
                          </div>
                          <div className="text-[11px] text-slate-500 font-semibold">
                            {req.safeName}
                          </div>
                        </td>

                        <td className="p-4 max-w-xs space-y-1">
                          <div className="font-bold text-slate-800">{req.requestedByName}</div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {req.reason}
                          </p>
                          {req.payload?.originalVoucherNo && (
                            <div className="text-[10px] font-mono text-slate-500">
                              مرتبط بسند: {req.payload.originalVoucherNo}
                            </div>
                          )}
                          {req.payload?.originalInvoiceNumber && (
                            <div className="text-[10px] font-mono text-slate-500">
                              مرتبط بفاتورة: {req.payload.originalInvoiceNumber}
                            </div>
                          )}
                        </td>

                        <td className="p-4">
                          {isSafeEvidenceUrl(req.evidenceDataUrl) ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewEvidence({
                                  name: req.evidenceName || 'المستند المؤيد',
                                  dataUrl: req.evidenceDataUrl!,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-[#0284c7] font-bold text-[11px] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              معاينة
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">بدون مرفق</span>
                          )}
                        </td>

                        <td className="p-4 space-y-2">
                          {req.status === 'PENDING' ? (
                            <>
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-black">
                                <Clock className="w-3 h-3" />
                                بانتظار المدير العام
                              </span>
                              {canApprove && (
                                <div className="flex items-center gap-1.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewNotes('');
                                      setReviewError('');
                                      setReviewModal({ req, action: 'APPROVE' });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                                  >
                                    اعتماد وتنفيذ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewNotes('');
                                      setReviewError('');
                                      setReviewModal({ req, action: 'REJECT' });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-black cursor-pointer"
                                  >
                                    رفض
                                  </button>
                                </div>
                              )}
                            </>
                          ) : req.status === 'APPROVED' ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-black">
                                <CheckCircle2 className="w-3 h-3" />
                                معتمد ومنفذ
                              </span>
                              <div className="text-[10px] text-slate-500">
                                بواسطة: {req.reviewedByName}
                              </div>
                              {req.reviewNotes && (
                                <div className="text-[10px] text-slate-600">
                                  {req.reviewNotes}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-[11px] font-black">
                                <XCircle className="w-3 h-3" />
                                مرفوض
                              </span>
                              <div className="text-[10px] text-slate-500">
                                بواسطة: {req.reviewedByName}
                              </div>
                              {req.reviewNotes && (
                                <div className="text-[10px] text-rose-700 font-semibold">
                                  السبب: {req.reviewNotes}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Audit Trail Tab */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="p-4">التوقيت الفعلي بالسيرفر</th>
                  <th className="p-4">المستخدم</th>
                  <th className="p-4">الحدث الرقابي</th>
                  <th className="p-4">التفاصيل المحاسبية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditTrail.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-10 text-center text-slate-400 font-bold">
                      لا توجد أحداث رقابية مسجلة للأثر الرجعي أو إقفال الفترات حتى الآن.
                    </td>
                  </tr>
                ) : (
                  auditTrail.map((log) => {
                    const info = AUDIT_ACTION_LABELS[log.action] || {
                      label: log.action,
                      tone: 'bg-slate-100 text-slate-700',
                    };
                    const nd = log.newData || {};
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="p-4 font-mono text-slate-600 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('ar-EG')}
                        </td>
                        <td className="p-4 font-bold text-slate-800">{log.userName}</td>
                        <td className="p-4">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${info.tone}`}
                          >
                            {info.label}
                          </span>
                        </td>
                        <td className="p-4 text-[11px] text-slate-600 space-y-0.5">
                          {nd.requestNumber && (
                            <div className="font-mono font-bold text-slate-800">
                              طلب: {nd.requestNumber}
                            </div>
                          )}
                          {nd.effectiveDate && (
                            <div>
                              تاريخ المستند:{' '}
                              <span className="font-mono font-bold">{nd.effectiveDate}</span>
                            </div>
                          )}
                          {nd.targetDate && (
                            <div>
                              التاريخ المحاول:{' '}
                              <span className="font-mono font-bold text-rose-700">
                                {nd.targetDate}
                              </span>{' '}
                              (مقفل حتى {nd.lockedUntilDate})
                            </div>
                          )}
                          {nd.accountingLockDate !== undefined && (
                            <div>
                              تاريخ الإقفال العام:{' '}
                              <span className="font-mono font-bold">
                                {nd.accountingLockDate || 'مفتوح'}
                              </span>
                            </div>
                          )}
                          {nd.amount !== undefined && (
                            <div className="font-mono font-bold text-slate-800">
                              المبلغ: {formatEGP(Number(nd.amount))}
                            </div>
                          )}
                          {nd.reason && <div>السبب: {nd.reason}</div>}
                          {nd.reviewNotes && <div>ملاحظات الاعتماد: {nd.reviewNotes}</div>}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Retroactive Request Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#0284c7]" />
                  رفع طلب قيد / تسوية لفترة سابقة
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  لا يؤثر هذا الطلب على الخزينة أو التقارير إلا بعد مراجعة واعتماد المدير العام
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitRequest}
              className="p-6 space-y-4 overflow-y-auto flex-1"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    نوع العملية المطلوبة *
                  </label>
                  <select
                    value={entityType}
                    onChange={(e) => {
                      setEntityType(e.target.value as any);
                      setTargetEntityId('');
                    }}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="EXPENSE_ADD">إضافة مصروف لفترة سابقة</option>
                    <option value="EXPENSE_ADJUST">تسوية / عكس مصروف مقفل</option>
                    <option value="INVOICE_ADD">إضافة فاتورة لفترة سابقة</option>
                    <option value="INVOICE_ADJUST">تسوية / إشعار دائن لفاتورة مقفلة</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    تاريخ المستند الفعلي *
                  </label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono bg-white focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
              </div>

              {/* Type-specific inputs */}
              {entityType === 'EXPENSE_ADD' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      بند المصروف *
                    </label>
                    <select
                      required
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر البند --</option>
                      {context.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      بيان المصروف *
                    </label>
                    <input
                      type="text"
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="مثال: فاتورة كهرباء شهر سابق منسية"
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                    />
                  </div>
                </div>
              )}

              {entityType === 'EXPENSE_ADJUST' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      سند المصروف الأصلي *
                    </label>
                    <select
                      required
                      value={targetEntityId}
                      onChange={(e) => {
                        setTargetEntityId(e.target.value);
                        const found = context.recentExpenses.find(
                          (x) => x.id === e.target.value
                        );
                        if (found) {
                          setAmount(String(found.amount));
                          if (found.safeId) setSafeId(found.safeId);
                          if (found.expenseDate) {
                            setEffectiveDate(
                              new Date(found.expenseDate).toISOString().slice(0, 10)
                            );
                          }
                        }
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر سند المصروف --</option>
                      {context.recentExpenses.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.voucherNo} — {formatEGP(ex.amount)} ({(ex.description || '').slice(0, 30)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      نوع التسوية *
                    </label>
                    <select
                      value={adjustmentDirection}
                      onChange={(e) =>
                        setAdjustmentDirection(e.target.value as 'DECREASE' | 'INCREASE')
                      }
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="DECREASE">عكس / استرداد قيمة للخزينة (تخفيض المصروف)</option>
                      <option value="INCREASE">إضافة فرق مصروف إضافي مرتبط بالسند</option>
                    </select>
                  </div>
                </div>
              )}

              {entityType === 'INVOICE_ADD' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        المريض *
                      </label>
                      <select
                        required
                        value={patientId}
                        onChange={(e) => setPatientId(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">-- اختر المريض --</option>
                        {context.patients.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} ({p.fileNumber})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        الطبيب (اختياري)
                      </label>
                      <select
                        value={doctorId}
                        onChange={(e) => setDoctorId(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">-- بدون طبيب محدد --</option>
                        {context.doctors.map((d) => (
                          <option key={d.id} value={d.id}>
                            د. {d.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        الخدمة الطبية (اختياري)
                      </label>
                      <select
                        value={serviceId}
                        onChange={(e) => {
                          setServiceId(e.target.value);
                          const srv = context.services.find((s) => s.id === e.target.value);
                          if (srv && !amount) setAmount(String(srv.price));
                        }}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                      >
                        <option value="">-- اختر الخدمة --</option>
                        {context.services.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({formatEGP(s.price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 pt-6 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markAsPaid}
                        onChange={(e) => setMarkAsPaid(e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-xs font-bold text-slate-700">
                        الفاتورة مسددة بالكامل وتُورَّد للخزينة
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {entityType === 'INVOICE_ADJUST' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الفاتورة الأصلية *
                    </label>
                    <select
                      required
                      value={targetEntityId}
                      onChange={(e) => {
                        setTargetEntityId(e.target.value);
                        const inv = context.recentInvoices.find(
                          (x) => x.id === e.target.value
                        );
                        if (inv) {
                          setAmount(String(inv.paidAmount || inv.totalAmount));
                          const refDate = inv.invoiceDate || inv.createdAt;
                          if (refDate) {
                            setEffectiveDate(new Date(refDate).toISOString().slice(0, 10));
                          }
                        }
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="">-- اختر الفاتورة --</option>
                      {context.recentInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNumber} — {inv.patientName} ({formatEGP(inv.totalAmount)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      نوع التسوية *
                    </label>
                    <select
                      value={adjustmentDirection}
                      onChange={(e) =>
                        setAdjustmentDirection(e.target.value as 'DECREASE' | 'INCREASE')
                      }
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                    >
                      <option value="DECREASE">إشعار دائن / رد مبلغ (تخفيض الفاتورة)</option>
                      <option value="INCREASE">فاتورة تسوية إضافية (زيادة قيمة)</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    المبلغ (EGP) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    dir="ltr"
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold focus:outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    الخزينة المرتبطة *
                  </label>
                  <select
                    required
                    value={safeId}
                    onChange={(e) => setSafeId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white focus:outline-none focus:border-[#0284c7]"
                  >
                    <option value="">-- اختر الخزينة --</option>
                    {context.safes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatEGP(s.currentBalance)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  السبب التفصيلي للتعديل / الإدخال بأثر رجعي *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="اشرح سبب عدم الإدخال في حينه أو سبب التسوية بوضوح لمراجعة المدير العام..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs bg-white focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  إرفاق صورة المستند / الإيصال المؤيد (PNG / JPG / PDF — اختياري وموصى به)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-slate-300 hover:border-[#0284c7] bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer">
                    <Paperclip className="w-4 h-4 text-[#0284c7]" />
                    <span>{evidenceName ? 'تغيير المستند' : 'اختيار ملف مستند'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={handleFileAttach}
                      className="hidden"
                    />
                  </label>
                  {evidenceName && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                      <FileText className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[200px]">{evidenceName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEvidenceName(null);
                          setEvidenceDataUrl(null);
                        }}
                        className="text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-black cursor-pointer"
                >
                  {submitting ? 'جاري الرفع...' : 'رفع الطلب للاعتماد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve / Reject Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                {reviewModal.action === 'APPROVE'
                  ? `اعتماد وتنفيذ الطلب ${reviewModal.req.requestNumber}`
                  : `رفض الطلب ${reviewModal.req.requestNumber}`}
              </h2>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleReviewSubmit} className="p-6 space-y-4">
              {reviewError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {reviewError}
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-slate-800">
                  {ENTITY_TYPE_META[reviewModal.req.entityType].label}
                </div>
                <div className="text-slate-600">
                  التاريخ الفعلي: <span className="font-mono font-bold">{reviewModal.req.effectiveDate}</span> — المبلغ:{' '}
                  <span className="font-mono font-bold">{formatEGP(reviewModal.req.amount)}</span>
                </div>
                <div className="text-slate-600">مقدم الطلب: {reviewModal.req.requestedByName}</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {reviewModal.action === 'APPROVE'
                    ? 'ملاحظات الاعتماد (اختياري)'
                    : 'سبب الرفض *'}
                </label>
                <textarea
                  required={reviewModal.action === 'REJECT'}
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder={
                    reviewModal.action === 'APPROVE'
                      ? 'مثال: تم التحقق من أصل الفاتورة والموافقة على القيد'
                      : 'اكتب سبب رفض الطلب لتوثيقه في سجل الرقابة...'
                  }
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className={`px-5 py-2 rounded-xl text-white text-xs font-black cursor-pointer disabled:opacity-50 ${
                    reviewModal.action === 'APPROVE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {reviewSubmitting
                    ? 'جاري التنفيذ...'
                    : reviewModal.action === 'APPROVE'
                      ? 'تأكيد الاعتماد والتنفيذ'
                      : 'تأكيد الرفض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Evidence Preview Modal */}
      {previewEvidence && isSafeEvidenceUrl(previewEvidence.dataUrl) && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-black text-slate-900 truncate">
                المستند المؤيد: {previewEvidence.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewEvidence(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-50 flex items-center justify-center">
              {previewEvidence.dataUrl.startsWith('data:application/pdf;') ? (
                <iframe
                  src={previewEvidence.dataUrl}
                  title={previewEvidence.name}
                  className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={previewEvidence.dataUrl}
                  alt={previewEvidence.name}
                  className="max-w-full max-h-[72vh] rounded-xl border border-slate-200 object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
