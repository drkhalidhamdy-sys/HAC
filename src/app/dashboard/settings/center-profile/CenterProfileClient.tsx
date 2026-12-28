'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  FileBadge2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import type { CenterProfileConfig } from '@/lib/center-settings';

const MAX_RAW_LOGO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_SVG_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const DIRECT_PASS_BYTES = 400 * 1024; // Keep small logos untouched

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة'));
      }
    };
    reader.readAsDataURL(file);
  });
}

function optimizeRasterLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر معالجة ملف الصورة المختار'));
    };
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const isJpeg = file.type === 'image/jpeg' || file.type === 'image/jpg';

      const renderAt = (maxDim: number, quality: number): string => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('تعذر تجهيز الصورة');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        if (isJpeg) {
          return canvas.toDataURL('image/jpeg', quality);
        }
        // Prefer WebP for PNG/WebP to preserve transparency at much smaller sizes
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp.startsWith('data:image/webp')) {
          return webp;
        }
        return canvas.toDataURL('image/png');
      };

      try {
        let dataUrl = renderAt(800, 0.88);
        if (dataUrl.length > 650_000) {
          dataUrl = renderAt(560, 0.8);
        }
        if (dataUrl.length > 650_000) {
          dataUrl = renderAt(420, 0.72);
        }
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('تعذر ضغط صورة الشعار'));
      }
    };
    img.src = objectUrl;
  });
}

export default function CenterProfileClient({
  initialProfile,
  updatedAt,
}: {
  initialProfile: CenterProfileConfig;
  updatedAt: string | null;
}) {
  const [form, setForm] = useState<CenterProfileConfig>(initialProfile);
  const [lastSaved, setLastSaved] = useState<string | null>(updatedAt);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', text: 'يرجى اختيار ملف صورة صالح (PNG / JPG / WebP / SVG)' });
      return;
    }

    if (file.type === 'image/svg+xml') {
      if (file.size > MAX_SVG_LOGO_BYTES) {
        setFeedback({
          type: 'error',
          text: 'حجم ملف SVG كبير جداً (الحد الأقصى 2 ميجابايت)',
        });
        return;
      }
      setUploadingLogo(true);
      setFeedback(null);
      try {
        const dataUrl = await readFileAsDataUrl(file);
        setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'تعذر قراءة ملف الشعار',
        });
      } finally {
        setUploadingLogo(false);
      }
      return;
    }

    if (file.size > MAX_RAW_LOGO_BYTES) {
      setFeedback({
        type: 'error',
        text: 'حجم صورة الشعار كبير جداً (الحد الأقصى 10 ميجابايت)',
      });
      return;
    }

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const dataUrl =
        file.size <= DIRECT_PASS_BYTES
          ? await readFileAsDataUrl(file)
          : await optimizeRasterLogo(file);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر رفع صورة الشعار',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.centerName.trim()) {
      setFeedback({ type: 'error', text: 'يرجى إدخال اسم المركز الطبي' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/center', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ section: 'profile', profile: form }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data?.error || 'تعذر حفظ ملف المركز' });
        return;
      }
      if (data?.settings?.profile) {
        setForm(data.settings.profile);
        if (typeof window !== 'undefined' && data.settings.profile.centerName) {
          window.dispatchEvent(
            new CustomEvent('center-profile-updated', {
              detail: { centerName: data.settings.profile.centerName },
            })
          );
        }
      }
      setLastSaved(data?.settings?.updatedAt || new Date().toISOString());
      setFeedback({ type: 'success', text: 'تم حفظ بيانات ملف المركز بنجاح' });
    } catch {
      setFeedback({ type: 'error', text: 'حدث خطأ أثناء الاتصال بالخادم' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">ملف المركز الطبي</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              إدارة هوية المركز، الشعار، بيانات التواصل، والتراخيص الرسمية الظاهرة في الفواتير والروشتات
            </p>
          </div>
        </div>

        {lastSaved && (
          <div
            suppressHydrationWarning
            className="text-xs text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl"
          >
            آخر تحديث: {new Date(lastSaved).toLocaleString('ar-EG')}
          </div>
        )}
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Form Fields */}
        <div className="lg:col-span-2 space-y-6">
          {/* Basic Identity */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="w-4 h-4 text-teal-600" />
              الهوية والبيانات الأساسية
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم المركز (بالعربية) *
                </label>
                <input
                  type="text"
                  required
                  value={form.centerName}
                  onChange={(e) => setForm({ ...form, centerName: e.target.value })}
                  placeholder="مثال: المركز الطبي المتكامل"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم المركز (بالإنجليزية)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.englishName}
                  onChange={(e) => setForm({ ...form, englishName: e.target.value })}
                  placeholder="Integrated Medical Center"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                مواعيد العمل الرسمية
              </label>
              <input
                type="text"
                value={form.workingHours}
                onChange={(e) => setForm({ ...form, workingHours: e.target.value })}
                placeholder="مثال: يومياً من 9:00 صباحاً حتى 10:00 مساءً"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm"
              />
            </div>
          </div>

          {/* Contact & Location */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Phone className="w-4 h-4 text-teal-600" />
              بيانات التواصل والعنوان
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  رقم الهاتف الرئيسي
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="01000000000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  هاتف إضافي / واتساب
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.secondaryPhone}
                  onChange={(e) => setForm({ ...form, secondaryPhone: e.target.value })}
                  placeholder="01100000000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  البريد الإلكتروني الرسمي
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="info@medicalcenter.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  الموقع الإلكتروني
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  placeholder="https://medicalcenter.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  المدينة / المحافظة
                </label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="مثال: القاهرة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  العنوان التفصيلي
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="الشارع، رقم المبنى، الدور..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm"
                />
              </div>
            </div>
          </div>

          {/* Official Licenses */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileBadge2 className="w-4 h-4 text-teal-600" />
              البيانات القانونية والتراخيص
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  رقم التسجيل الضريبي
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.taxNumber}
                  onChange={(e) => setForm({ ...form, taxNumber: e.target.value })}
                  placeholder="000-000-000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  رقم السجل التجاري
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.commercialRegister}
                  onChange={(e) =>
                    setForm({ ...form, commercialRegister: e.target.value })
                  }
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  رقم ترخيص العلاج الحر
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.licenseNumber}
                  onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                  placeholder="MOH-2026-01"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-sm text-left"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Logo + Live Preview + Save */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <ImageIcon className="w-4 h-4 text-teal-600" />
              شعار المركز
            </h2>

            <div className="flex flex-col items-center justify-center p-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 gap-3">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt="شعار المركز"
                  className="max-h-24 max-w-full object-contain rounded-xl"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center">
                  <Building2 className="w-8 h-8" />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer ${
                    uploadingLogo ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingLogo ? 'جاري تجهيز الشعار...' : 'رفع شعار'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingLogo}
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>

                {form.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, logoUrl: '' })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    إزالة
                  </button>
                )}
              </div>

              <p className="text-[11px] text-slate-500 text-center">
                يدعم PNG و JPG و WebP و SVG حتى 10 ميجابايت (يتم تحسين الصور الكبيرة تلقائياً)
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                أو رابط مباشر للشعار (URL)
              </label>
              <input
                type="text"
                dir="ltr"
                value={form.logoUrl}
                onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                placeholder="https://example.com/logo.png"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:border-teal-500 focus:outline-none text-xs text-left"
              />
            </div>
          </div>

          {/* Live Header Preview */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="text-xs font-bold text-slate-500">
              معاينة ترويسة المركز في المطبوعات
            </div>
            <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 text-center space-y-1.5">
              {form.logoUrl && (
                <img
                  src={form.logoUrl}
                  alt="Logo preview"
                  className="h-12 mx-auto object-contain mb-1"
                />
              )}
              <div className="font-black text-base text-slate-900">
                {form.centerName || 'المركز الطبي المتكامل'}
              </div>
              {form.englishName && (
                <div className="text-[11px] font-semibold text-slate-500" dir="ltr">
                  {form.englishName}
                </div>
              )}
              {(form.address || form.city) && (
                <div className="text-[11px] text-slate-600">
                  {[form.city, form.address].filter(Boolean).join(' — ')}
                </div>
              )}
              {(form.phone || form.secondaryPhone) && (
                <div className="text-[11px] text-slate-600 tabular-nums" dir="ltr">
                  {[form.phone, form.secondaryPhone].filter(Boolean).join(' • ')}
                </div>
              )}
              {form.taxNumber && (
                <div className="text-[11px] text-slate-500">
                  الرقم الضريبي: <span className="tabular-nums font-semibold">{form.taxNumber}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-black shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ ملف المركز'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
