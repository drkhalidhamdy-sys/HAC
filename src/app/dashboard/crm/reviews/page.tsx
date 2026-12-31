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
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';
import { REVIEW_CHANNELS, REVIEW_CHANNEL_LABELS } from '@/lib/crm';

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
  isFeatured: boolean;
  status: string;
  createdAt: string;
}

interface RefItem {
  id: string;
  name?: string;
  fullName?: string;
  phone?: string;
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

export default function CrmReviewsPage() {
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [doctors, setDoctors] = useState<RefItem[]>([]);
  const [specialties, setSpecialties] = useState<RefItem[]>([]);
  const [patients, setPatients] = useState<RefItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/crm/reviews', { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'تعذر تحميل التقييمات');
      setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
      setDoctors(Array.isArray(data?.doctors) ? data.doctors : []);
      setSpecialties(Array.isArray(data?.specialties) ? data.specialties : []);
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
      if (user) loadReviews();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadReviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (ratingFilter !== 'ALL' && String(r.rating) !== ratingFilter) return false;
      if (!q) return true;
      return (
        r.patientName.toLowerCase().includes(q) ||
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
      await loadReviews();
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
      await loadReviews();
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
      await loadReviews();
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
      await loadReviews();
    } catch {
      setFeedback({ type: 'error', text: 'تعذر حذف التقييم' });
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
            <Star className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>آراء وتقييمات المرضى</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            توثيق تقييمات المرضى بعد الزيارات والرد الرسمي عليها ومتابعة رضا المرضى عن الأطباء والعيادات
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadReviews}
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
            تسجيل تقييم جديد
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
          icon={MessageSquareReply}
          label="تقييمات تم الرد عليها"
          value={stats.replied}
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
            placeholder="بحث باسم المريض، الطبيب، التخصص، أو نص التقييم..."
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
          لا توجد تقييمات مسجلة بعد. اضغط «تسجيل تقييم جديد» لتوثيق أول تقييم.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((rev) => (
            <div
              key={rev.id}
              className={`bg-white rounded-2xl border p-5 space-y-3 ${
                rev.isFeatured ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {rev.patientName}
                    </h3>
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
                      handleTogglePatch(rev.id, { isFeatured: !rev.isFeatured })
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
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rev)}
                    title="حذف"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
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
              <h2 className="text-base font-bold text-slate-900">تسجيل تقييم مريض</h2>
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
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم المريض *</label>
                  <input
                    required
                    type="text"
                    value={form.patientName}
                    onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مصدر التقييم</label>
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
                  <label className="block font-bold text-slate-700 mb-1">التخصص</label>
                  <select
                    value={form.specialtyId}
                    onChange={(e) => setForm({ ...form, specialtyId: e.target.value })}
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
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الطبيب</label>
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
                <label className="block font-bold text-slate-700 mb-1">التقييم (نجوم) *</label>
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
                <label className="block font-bold text-slate-700 mb-1">رأي المريض *</label>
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
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف التقييم</h3>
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
