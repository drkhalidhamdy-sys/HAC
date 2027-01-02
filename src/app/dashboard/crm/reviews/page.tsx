'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Star,
  Plus,
  Search,
  MessageSquareReply,
  Sparkles,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ThumbsUp,
  Eye,
  EyeOff,
  MessageCircle,
  Phone,
  Users,
  Calendar,
  FileEdit,
  Settings2,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import {
  buildWhatsappHref,
  REVIEW_CHANNELS,
  REVIEW_CHANNEL_LABELS,
} from '@/lib/crm';

interface ReviewRow {
  id: string;
  patientId: string | null;
  patientName: string;
  patientPhone: string | null;
  doctorId: string | null;
  doctorName: string | null;
  specialtyId: string | null;
  specialtyName: string | null;
  rating: number;
  channel: string;
  comment: string;
  reply: string | null;
  repliedAt: string | null;
  repliedByName: string | null;
  createdByName?: string | null;
  isFeatured: boolean;
  status: string;
  createdAt: string;
}

interface PreviousDayPatientRow {
  patientId: string;
  fileNumber: string;
  fullName: string;
  phone: string;
  doctorId: string | null;
  doctorName: string | null;
  specialtyId: string | null;
  specialtyName: string | null;
  invoiceNumbers: string[];
  visitCount: number;
  timeSlot: string | null;
  source: 'INVOICE' | 'APPOINTMENT' | 'BOTH';
  hasReview: boolean;
  review: {
    id: string;
    rating: number;
    comment: string;
    channel: string;
    createdAt: string;
    createdByName?: string | null;
  } | null;
}

interface RefItem {
  id: string;
  name?: string;
  fullName?: string;
  phone?: string;
  specialtyId?: string;
}

interface ReviewPermissions {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

const EMPTY_FORM = {
  patientId: '',
  patientName: '',
  patientPhone: '',
  doctorId: '',
  specialtyId: '',
  rating: 5,
  channel: 'IN_CLINIC',
  comment: '',
  isFeatured: false,
};

const WA_TEMPLATE_STORAGE_KEY = 'crm_reviews_wa_followup_template_v1';

function getLocalDateOffset(daysOffset: number): string {
  const dt = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

function formatArabicDateLabel(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  })
    .format(dt)
    .replaceAll('،', '');
}

function buildDefaultFollowupTemplate(centerName: string): string {
  return `السلام عليكم أ/ {الاسم}، معكم فريق خدمة العملاء بـ ${centerName}. نتمنى أن تكون زيارتكم {الطبيب} قد نالت رضاكم، ويسعدنا معرفة رأيكم وتقييمكم للخدمة المقدمة لتحسين تجربتكم دائماً.`;
}

export default function CrmReviewsPage() {
  const [visitDate, setVisitDate] = useState<string>(() => getLocalDateOffset(-1));
  const [centerName, setCenterName] = useState<string>('المركز الطبي');
  const [previousDayPatients, setPreviousDayPatients] = useState<
    PreviousDayPatientRow[]
  >([]);
  const [permissions, setPermissions] = useState<ReviewPermissions>({
    canCreate: true,
    canEdit: true,
    canDelete: true,
  });

  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [doctors, setDoctors] = useState<RefItem[]>([]);
  const [specialties, setSpecialties] = useState<RefItem[]>([]);
  const [patients, setPatients] = useState<RefItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Previous-day follow-up UI controls
  const [followUpSearch, setFollowUpSearch] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState<
    'ALL' | 'PENDING' | 'REVIEWED'
  >('ALL');
  const [contactedIds, setContactedIds] = useState<Record<string, boolean>>({});
  const [waTemplateOpen, setWaTemplateOpen] = useState(false);
  const [waTemplate, setWaTemplate] = useState<string>('');
  const [customTemplateLoaded, setCustomTemplateLoaded] = useState(false);

  // Reviews list filters
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [replyTarget, setReplyTarget] = useState<ReviewRow | null>(null);
  const [replyText, setReplyText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ReviewRow | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(WA_TEMPLATE_STORAGE_KEY);
      if (saved && saved.trim()) {
        setWaTemplate(saved);
      }
    } catch {
      // ignore storage errors
    } finally {
      setCustomTemplateLoaded(true);
    }
  }, []);

  const loadReviews = useCallback(async (targetVisitDate: string) => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch(
        `/api/crm/reviews?visitDate=${encodeURIComponent(targetVisitDate)}`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحميل التقييمات');
      setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
      setDoctors(Array.isArray(data?.doctors) ? data.doctors : []);
      setSpecialties(Array.isArray(data?.specialties) ? data.specialties : []);
      setPatients(Array.isArray(data?.patients) ? data.patients : []);
      setPreviousDayPatients(
        Array.isArray(data?.previousDayPatients) ? data.previousDayPatients : []
      );
      if (typeof data?.centerName === 'string' && data.centerName.trim()) {
        setCenterName(data.centerName.trim());
      }
      if (data?.permissions) {
        setPermissions({
          canCreate: Boolean(data.permissions.canCreate),
          canEdit: Boolean(data.permissions.canEdit),
          canDelete: Boolean(data.permissions.canDelete),
        });
      }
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
      if (user) loadReviews(visitDate);
      else setLoading(false);
    });
    return () => unsub();
  }, [loadReviews, visitDate]);

  const effectiveWaTemplate = useMemo(() => {
    if (waTemplate.trim()) return waTemplate;
    return buildDefaultFollowupTemplate(centerName);
  }, [waTemplate, centerName]);

  const handleSaveWaTemplate = (nextValue: string) => {
    setWaTemplate(nextValue);
    try {
      if (nextValue.trim()) {
        window.localStorage.setItem(WA_TEMPLATE_STORAGE_KEY, nextValue);
      } else {
        window.localStorage.removeItem(WA_TEMPLATE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const buildPatientWhatsappMessage = useCallback(
    (patient: PreviousDayPatientRow) => {
      const doctorPhrase = patient.doctorName
        ? `مع د. ${patient.doctorName.replace(/^د\.?\s*/, '')}`
        : 'بالمركز';
      return effectiveWaTemplate
        .replaceAll('{الاسم}', patient.fullName)
        .replaceAll('{الطبيب}', doctorPhrase)
        .replace(/\s{2,}/g, ' ')
        .trim();
    },
    [effectiveWaTemplate]
  );

  const followUpStats = useMemo(() => {
    const total = previousDayPatients.length;
    const reviewed = previousDayPatients.filter((p) => p.hasReview).length;
    const pending = total - reviewed;
    return { total, reviewed, pending };
  }, [previousDayPatients]);

  const filteredPreviousPatients = useMemo(() => {
    const q = followUpSearch.trim().toLowerCase();
    return previousDayPatients.filter((p) => {
      if (followUpFilter === 'PENDING' && p.hasReview) return false;
      if (followUpFilter === 'REVIEWED' && !p.hasReview) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.fileNumber || '').toLowerCase().includes(q) ||
        (p.doctorName || '').toLowerCase().includes(q) ||
        (p.specialtyName || '').toLowerCase().includes(q)
      );
    });
  }, [previousDayPatients, followUpSearch, followUpFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (ratingFilter !== 'ALL' && String(r.rating) !== ratingFilter) return false;
      if (!q) return true;
      return (
        r.patientName.toLowerCase().includes(q) ||
        (r.patientPhone || '').toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        (r.doctorName || '').toLowerCase().includes(q) ||
        (r.specialtyName || '').toLowerCase().includes(q)
      );
    });
  }, [reviews, search, ratingFilter]);

  const stats = useMemo(() => {
    const total = reviews.length;
    const avg =
      total > 0
        ? Math.round(
            (reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / total) * 10
          ) / 10
        : 0;
    const positive = reviews.filter((r) => r.rating >= 4).length;
    const replied = reviews.filter((r) => Boolean(r.reply)).length;
    return { total, avg, positive, replied };
  }, [reviews]);

  const handleSelectPatient = (patientId: string) => {
    const found = patients.find((p) => p.id === patientId);
    setForm((prev) => ({
      ...prev,
      patientId,
      patientName: found?.fullName || prev.patientName,
      patientPhone: found?.phone || prev.patientPhone,
    }));
  };

  const openReviewForVisitedPatient = (patient: PreviousDayPatientRow) => {
    setForm({
      patientId: patient.patientId,
      patientName: patient.fullName,
      patientPhone: patient.phone || '',
      doctorId: patient.doctorId || '',
      specialtyId: patient.specialtyId || '',
      rating: 5,
      channel: 'WHATSAPP',
      comment: '',
      isFeatured: false,
    });
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حفظ التقييم');
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setFeedback({ type: 'success', text: 'تم تسجيل تقييم المريض بنجاح' });
      await loadReviews(visitDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/reviews', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: replyTarget.id, reply: replyText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر حفظ الرد');
      setReplyTarget(null);
      setReplyText('');
      setFeedback({ type: 'success', text: 'تم حفظ رد المركز على التقييم بنجاح' });
      await loadReviews(visitDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePatch = async (
    id: string,
    patch: Record<string, unknown>
  ) => {
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/crm/reviews', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id, ...patch }),
      });
      if (!res.ok) throw new Error('تعذر التحديث');
      await loadReviews(visitDate);
    } catch {
      setFeedback({ type: 'error', text: 'تعذر تحديث حالة التقييم' });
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
        `/api/crm/reviews?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE', headers }
      );
      if (!res.ok) throw new Error('تعذر حذف التقييم');
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف التقييم بنجاح' });
      await loadReviews(visitDate);
    } catch {
      setFeedback({ type: 'error', text: 'تعذر حذف التقييم' });
    } finally {
      setSaving(false);
    }
  };

  const yesterdayStr = getLocalDateOffset(-1);
  const todayStr = getLocalDateOffset(0);

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <Star className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>آراء وتقييمات المرضى</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متابعة مرضى اليوم السابق عبر واتساب وتوثيق تقييماتهم والرد الرسمي عليها لقياس رضا المرضى
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadReviews(visitDate)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          {permissions.canCreate && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              تسجيل تقييم جديد
            </button>
          )}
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
          tone="amber"
          icon={Star}
          label="متوسط التقييم العام"
          value={`${stats.avg} / 5`}
        />
        <PastelKpiCard
          tone="sky"
          icon={Sparkles}
          label="إجمالي التقييمات"
          value={stats.total}
        />
        <PastelKpiCard
          tone="mint"
          icon={ThumbsUp}
          label="تقييمات إيجابية (4-5 نجوم)"
          value={stats.positive}
        />
        <PastelKpiCard
          tone="slate"
          icon={Users}
          label={
            visitDate === yesterdayStr
              ? 'مرضى اليوم السابق للمتابعة'
              : 'مرضى التاريخ المحدد'
          }
          value={followUpStats.total}
          subtitle={
            followUpStats.total > 0
              ? `تم تقييم ${followUpStats.reviewed} · متبقي ${followUpStats.pending}`
              : 'لا توجد زيارات مسجلة'
          }
        />
      </div>

      {/* Previous-Day Patients Follow-Up Section (WhatsApp + Record Review) */}
      <div className="bg-white rounded-2xl border border-emerald-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-emerald-50/70 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-emerald-950 flex flex-wrap items-center gap-2">
                <span>
                  {visitDate === yesterdayStr
                    ? 'مرضى اليوم السابق — متابعة الآراء عبر واتساب'
                    : 'مرضى الزيارات — متابعة الآراء عبر واتساب'}
                </span>
                <span className="px-2.5 py-0.5 rounded-lg bg-white border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                  {formatArabicDateLabel(visitDate)}
                </span>
              </h2>
              <p className="text-[11px] text-emerald-900/80 mt-0.5">
                تواصل مباشرة مع المرضى عبر واتساب لاستطلاع رأيهم، ثم اضغط «تسجيل الرأي» لتوثيق التقييم باسم المريض والطبيب تلقائياً
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setVisitDate(yesterdayStr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                visitDate === yesterdayStr
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              اليوم السابق
            </button>
            <button
              type="button"
              onClick={() => setVisitDate(todayStr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                visitDate === todayStr
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              اليوم
            </button>
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
              <input
                type="date"
                value={visitDate}
                onChange={(e) => {
                  if (e.target.value) setVisitDate(e.target.value);
                }}
                aria-label="تاريخ زيارات المرضى"
                className="bg-white border border-slate-200 rounded-xl pr-8 pl-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setWaTemplateOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              نص رسالة واتساب
            </button>
          </div>
        </div>

        {/* Editable WhatsApp Message Template */}
        {waTemplateOpen && customTemplateLoaded && (
          <div className="px-5 py-3.5 bg-emerald-50/40 border-b border-emerald-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="font-bold text-emerald-950">
                قالب رسالة واتساب التلقائية (يمكنك استخدام{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                  {'{الاسم}'}
                </code>{' '}
                و{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                  {'{الطبيب}'}
                </code>
                ):
              </label>
              <button
                type="button"
                onClick={() => handleSaveWaTemplate('')}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                استعادة الرسالة الافتراضية
              </button>
            </div>
            <textarea
              rows={2}
              value={waTemplate || buildDefaultFollowupTemplate(centerName)}
              onChange={(e) => handleSaveWaTemplate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-200 bg-white outline-none focus:border-emerald-500"
            />
          </div>
        )}

        {/* Search & Status Filters for Previous-Day Patients */}
        <div className="px-5 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={followUpSearch}
              onChange={(e) => setFollowUpSearch(e.target.value)}
              placeholder="بحث في مرضى اليوم السابق بالاسم أو رقم التليفون أو الطبيب..."
              className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setFollowUpFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                followUpFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              الكل ({followUpStats.total})
            </button>
            <button
              type="button"
              onClick={() => setFollowUpFilter('PENDING')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                followUpFilter === 'PENDING'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50/60 text-amber-800 border-amber-200 hover:bg-amber-50'
              }`}
            >
              بانتظار التقييم ({followUpStats.pending})
            </button>
            <button
              type="button"
              onClick={() => setFollowUpFilter('REVIEWED')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition-colors ${
                followUpFilter === 'REVIEWED'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-emerald-50/60 text-emerald-800 border-emerald-200 hover:bg-emerald-50'
              }`}
            >
              تم تسجيل التقييم ({followUpStats.reviewed})
            </button>
          </div>
        </div>

        {/* Previous-Day Patients Table */}
        {loading ? (
          <div className="px-5 py-8 text-center text-xs text-slate-400">
            جاري تحميل قائمة مرضى اليوم السابق...
          </div>
        ) : filteredPreviousPatients.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-400">
            {previousDayPatients.length === 0
              ? `لا توجد زيارات أو فواتير مسجلة للمرضى بتاريخ ${visitDate}. يمكنك اختيار تاريخ آخر من الأعلى.`
              : 'لا يوجد مرضى مطابقون لمعايير البحث أو الفلتر المحدد.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500">
                  <th className="text-right font-bold px-5 py-3 whitespace-nowrap">
                    اسم المريض
                  </th>
                  <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                    رقم التليفون
                  </th>
                  <th className="text-right font-bold px-4 py-3 whitespace-nowrap">
                    الطبيب / العيادة
                  </th>
                  <th className="text-center font-bold px-4 py-3 whitespace-nowrap">
                    حالة المتابعة
                  </th>
                  <th className="text-left font-bold px-5 py-3 whitespace-nowrap">
                    التواصل وتسجيل الرأي
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPreviousPatients.map((patient) => {
                  const waHref = buildWhatsappHref(
                    patient.phone,
                    buildPatientWhatsappMessage(patient)
                  );
                  const isContactedNow = Boolean(contactedIds[patient.patientId]);
                  return (
                    <tr
                      key={patient.patientId}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        patient.hasReview ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {patient.fullName}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          ملف: {patient.fileNumber}
                          {patient.visitCount > 1
                            ? ` · ${patient.visitCount} زيارات`
                            : ''}
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {patient.phone ? (
                          <a
                            href={`tel:${patient.phone}`}
                            className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-700 hover:text-[#0284c7]"
                            dir="ltr"
                          >
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            <span>{patient.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">غير مسجل</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {patient.doctorName ? `د. ${patient.doctorName}` : '—'}
                        </div>
                        {patient.specialtyName && (
                          <div className="text-[11px] text-slate-500">
                            {patient.specialtyName}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {patient.hasReview && patient.review ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              تم التقييم ({patient.review.rating}/5 ★)
                            </span>
                            {patient.review.createdByName && (
                              <span className="text-[10px] text-slate-400">
                                بواسطة: {patient.review.createdByName}
                              </span>
                            )}
                          </div>
                        ) : isContactedNow ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-[#0284c7] border border-sky-200 font-bold text-[11px]">
                            <MessageCircle className="w-3.5 h-3.5" />
                            تم فتح واتساب
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                            بانتظار المتابعة
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {waHref ? (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                setContactedIds((prev) => ({
                                  ...prev,
                                  [patient.patientId]: true,
                                }))
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-colors shadow-2xs"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              واتساب
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 font-bold cursor-not-allowed">
                              <MessageCircle className="w-3.5 h-3.5" />
                              بدون رقم
                            </span>
                          )}

                          {permissions.canCreate && (
                            <button
                              type="button"
                              onClick={() => openReviewForVisitedPatient(patient)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
                                patient.hasReview
                                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                  : 'bg-[#0284c7] hover:bg-[#0369a1] text-white shadow-2xs'
                              }`}
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              {patient.hasReview ? 'رأي إضافي' : 'تسجيل الرأي'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Filters for Recorded Reviews */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-3">
        <div className="text-sm font-bold text-slate-800 ml-2">
          سجل الآراء والتقييمات المسجلة ({filtered.length})
        </div>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المريض، رقم التليفون، الطبيب، التخصص، أو نص التقييم..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
          />
        </div>
        <select
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
        >
          <option value="ALL">كل التقييمات</option>
          <option value="5">5 نجوم</option>
          <option value="4">4 نجوم</option>
          <option value="3">3 نجوم</option>
          <option value="2">نجمتان</option>
          <option value="1">نجمة واحدة</option>
        </select>
      </div>

      {/* Reviews Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          جاري تحميل تقييمات المرضى...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          لا توجد تقييمات مسجلة بعد. اضغط «تسجيل الرأي» بجانب أي مريض أو «تسجيل تقييم جديد».
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((rev) => {
            const revWaHref = buildWhatsappHref(
              rev.patientPhone,
              `السلام عليكم أ/ ${rev.patientName}، نشكركم على تقييمكم الكريم لـ ${centerName}.`
            );
            return (
              <div
                key={rev.id}
                className={`bg-white rounded-2xl border p-5 space-y-3 ${
                  rev.isFeatured
                    ? 'border-amber-300 ring-1 ring-amber-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        {rev.patientName}
                      </h3>
                      {rev.patientPhone && (
                        <span
                          className="text-[11px] font-mono text-slate-500"
                          dir="ltr"
                        >
                          {rev.patientPhone}
                        </span>
                      )}
                      {revWaHref && (
                        <a
                          href={revWaHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="مراسلة المريض عبر واتساب"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-[10px] font-bold"
                        >
                          <MessageCircle className="w-3 h-3" />
                          واتساب
                        </a>
                      )}
                      {rev.isFeatured && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                          تقييم مميز
                        </span>
                      )}
                      {rev.status === 'HIDDEN' && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                          مخفي
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-2">
                      <span>{REVIEW_CHANNEL_LABELS[rev.channel] || rev.channel}</span>
                      {rev.specialtyName && <span>· {rev.specialtyName}</span>}
                      {rev.doctorName && <span>· د. {rev.doctorName}</span>}
                      {rev.createdByName && (
                        <span>· سُجّل بواسطة: {rev.createdByName}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0" dir="ltr">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= rev.rating
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-100">
                  {rev.comment}
                </p>

                {rev.reply && (
                  <div className="bg-sky-50/70 border border-sky-200/70 rounded-xl p-3 text-xs space-y-1">
                    <div className="font-bold text-[#0284c7] flex items-center gap-1.5">
                      <MessageSquareReply className="w-3.5 h-3.5" />
                      رد إدارة المركز {rev.repliedByName ? `(${rev.repliedByName})` : ''}
                    </div>
                    <p className="text-slate-700">{rev.reply}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                  <span className="font-mono text-slate-400">
                    {new Date(rev.createdAt).toLocaleDateString('ar-EG')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {permissions.canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTarget(rev);
                            setReplyText(rev.reply || '');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 text-[#0284c7] font-bold hover:bg-sky-100 cursor-pointer flex items-center gap-1"
                        >
                          <MessageSquareReply className="w-3.5 h-3.5" />
                          {rev.reply ? 'تعديل الرد' : 'رد على التقييم'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            handleTogglePatch(rev.id, {
                              isFeatured: !rev.isFeatured,
                            })
                          }
                          title={rev.isFeatured ? 'إلغاء التمييز' : 'تمييز التقييم'}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            rev.isFeatured
                              ? 'bg-amber-50 text-amber-600'
                              : 'text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            handleTogglePatch(rev.id, {
                              status: rev.status === 'HIDDEN' ? 'PUBLISHED' : 'HIDDEN',
                            })
                          }
                          title={rev.status === 'HIDDEN' ? 'إظهار' : 'إخفاء'}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          {rev.status === 'HIDDEN' ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                    {permissions.canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rev)}
                        title="حذف"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Review Modal */}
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
                تسجيل رأي وتقييم مريض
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
                  ربط بملف مريض (اختياري)
                </label>
                <select
                  value={form.patientId}
                  onChange={(e) => handleSelectPatient(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                >
                  <option value="">إدخال اسم المريض يدوياً...</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} {p.phone ? `(${p.phone})` : ''}
                    </option>
                  ))}
                  {form.patientId &&
                    !patients.some((p) => p.id === form.patientId) && (
                      <option value={form.patientId}>
                        {form.patientName}{' '}
                        {form.patientPhone ? `(${form.patientPhone})` : ''}
                      </option>
                    )}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    اسم المريض *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.patientName}
                    onChange={(e) =>
                      setForm({ ...form, patientName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    رقم تليفون المريض
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.patientPhone}
                    onChange={(e) =>
                      setForm({ ...form, patientPhone: e.target.value })
                    }
                    placeholder="01xxxxxxxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    مصدر التقييم
                  </label>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm({ ...form, channel: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    {REVIEW_CHANNELS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    التخصص
                  </label>
                  <select
                    value={form.specialtyId}
                    onChange={(e) =>
                      setForm({ ...form, specialtyId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-[#0284c7]"
                  >
                    <option value="">عام</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    الطبيب
                  </label>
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
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  التقييم (نجوم) *
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setForm({ ...form, rating: star })}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= form.rating
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-bold text-slate-600 mr-2">
                    ({form.rating} / 5)
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  رأي المريض *
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.comment}
                  onChange={(e) => setForm({ ...form, comment: e.target.value })}
                  placeholder="اكتب ملاحظات وتقييم المريض عن الخدمة..."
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
                  {saving ? 'جاري الحفظ...' : 'حفظ التقييم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reply Modal */}
      {replyTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setReplyTarget(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              الرد على تقييم {replyTarget.patientName}
            </h3>
            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
              {replyTarget.comment}
            </p>
            <form onSubmit={handleSaveReply} className="space-y-3 text-xs">
              <textarea
                required
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="اكتب رد المركز الرسمي..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  حفظ الرد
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
            <h3 className="text-base font-bold text-slate-900">
              تأكيد حذف التقييم
            </h3>
            <p className="text-xs text-slate-600">
              هل أنت متأكد من حذف تقييم <strong>{deleteTarget.patientName}</strong>؟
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
