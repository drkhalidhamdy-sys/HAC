'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  MessageCircle,
  MessageSquareQuote,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  DEFAULT_WEBSITE_CONFIG,
  WEBSITE_ACCENT_PRESETS,
  type CenterProfileConfig,
  type WebsiteConfig,
  type WebsiteTestimonial,
} from '@/lib/center-settings';

type TabId = 'appearance' | 'content' | 'social' | 'testimonials';

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type.toLowerCase())) {
    throw new Error('يرجى اختيار صورة بصيغة JPG أو PNG أو WebP فقط');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('حجم الصورة كبير جداً (الحد الأقصى قبل الضغط 12 ميجابايت)');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
      el.src = objectUrl;
    });

    const maxWidth = 1400;
    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر معالجة الصورة في المتصفح');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 900_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > 1_150_000) {
      throw new Error('حجم الصورة بعد الضغط لا يزال كبيراً، يرجى اختيار صورة أصغر');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function ImageFieldCard({
  label,
  hint,
  value,
  defaultValue,
  onChange,
  onError,
}: {
  label: string;
  hint: string;
  value: string;
  defaultValue: string;
  onChange: (next: string) => void;
  onError: (msg: string) => void;
}) {
  const [processing, setProcessing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر رفع الصورة');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-slate-800">{label}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>
        </div>
        {value !== defaultValue && (
          <button
            type="button"
            onClick={() => onChange(defaultValue)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الافتراضية</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <div className="sm:col-span-4 aspect-[16/10] rounded-lg overflow-hidden border border-slate-200 bg-white flex items-center justify-center">
          {value ? (
            <img
              src={value}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-6 h-6 text-slate-300" />
          )}
        </div>

        <div className="sm:col-span-8 space-y-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              رابط الصورة (أو ارفع صورة من جهازك)
            </label>
            <input
              type="text"
              dir="ltr"
              value={value.startsWith('data:image/') ? '' : value}
              placeholder={
                value.startsWith('data:image/')
                  ? 'تم رفع صورة مخصصة من جهازك بنجاح'
                  : 'https://... أو /images/website/...'
              }
              onChange={(e) => onChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 font-mono focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-teal-600 hover:text-teal-700 text-xs font-bold text-slate-700 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{processing ? 'جاري ضغط الصورة...' : 'رفع صورة من الجهاز'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={processing}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <span className="text-[11px] text-slate-400">
              يتم ضغط الصورة تلقائياً لتبقى سريعة التحميل
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors cursor-pointer">
      <div className="min-w-0">
        <div className="text-xs font-bold text-slate-900">{label}</div>
        <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
          {description}
        </div>
      </div>
      <div className="relative shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div className="w-10 h-6 bg-slate-200 rounded-full peer peer-checked:bg-teal-600 transition-colors" />
        <div className="absolute top-0.5 right-0.5 w-5 h-5 bg-white rounded-full shadow-xs transition-transform peer-checked:-translate-x-4" />
      </div>
    </label>
  );
}

export default function WebsiteSettingsClient({
  initialWebsite,
  profile,
  updatedAt,
}: {
  initialWebsite: WebsiteConfig;
  profile: CenterProfileConfig;
  updatedAt: string | null;
}) {
  const [activeTab, setActiveTab] = useState<TabId>('appearance');
  const [form, setForm] = useState<WebsiteConfig>(initialWebsite);
  const [lastSaved, setLastSaved] = useState<string | null>(updatedAt);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const updateField = <K extends keyof WebsiteConfig>(
    key: K,
    value: WebsiteConfig[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (feedback?.type === 'error') setFeedback(null);
  };

  const addTestimonial = () => {
    if (form.testimonials.length >= 12) return;
    const item: WebsiteTestimonial = {
      id: `t-${Date.now()}`,
      name: '',
      specialty: '',
      quote: '',
    };
    setForm((prev) => ({
      ...prev,
      showTestimonialsSection: true,
      testimonials: [...prev.testimonials, item],
    }));
  };

  const updateTestimonial = (
    id: string,
    field: keyof Omit<WebsiteTestimonial, 'id'>,
    value: string
  ) => {
    setForm((prev) => ({
      ...prev,
      testimonials: prev.testimonials.map((t) =>
        t.id === id ? { ...t, [field]: value } : t
      ),
    }));
  };

  const removeTestimonial = (id: string) => {
    setForm((prev) => ({
      ...prev,
      testimonials: prev.testimonials.filter((t) => t.id !== id),
    }));
  };

  const handleResetDefaults = () => {
    setForm(DEFAULT_WEBSITE_CONFIG);
    setFeedback({
      type: 'success',
      text: 'تم استعادة الإعدادات الافتراضية مؤقتاً — اضغط "حفظ التغييرات" لاعتمادها على الموقع',
    });
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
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
        body: JSON.stringify({
          section: 'website',
          website: form,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ إعدادات الموقع الإلكتروني',
        });
        return;
      }
      if (data?.settings?.website) {
        setForm(data.settings.website);
      }
      setLastSaved(data?.settings?.updatedAt || new Date().toISOString());
      setFeedback({
        type: 'success',
        text: 'تم حفظ ونشر التعديلات على الموقع الإلكتروني بنجاح',
      });
    } catch {
      setFeedback({ type: 'error', text: 'تعذر الاتصال بالخادم أثناء الحفظ' });
    } finally {
      setSaving(false);
    }
  };

  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'appearance', label: 'الألوان والأقسام', icon: Palette },
    { id: 'content', label: 'النصوص والصور', icon: LayoutGrid },
    { id: 'social', label: 'واتساب والتواصل', icon: Share2 },
    { id: 'testimonials', label: `آراء المرضى (${form.testimonials.length})`, icon: MessageSquareQuote },
  ];

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full max-w-6xl mx-auto space-y-6" dir="rtl">
      {/* Page Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: form.accentColor }}
          >
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-900">إدارة الموقع الإلكتروني</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تحكّم في الألوان، النصوص، الصور، الأقسام الظاهرة، روابط التواصل وواتساب مباشرة بدون تعديل كود
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastSaved && (
            <span
              suppressHydrationWarning
              className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl tabular-nums"
            >
              آخر حفظ: {new Date(lastSaved).toLocaleString('ar-EG')}
            </span>
          )}
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>معاينة الموقع</span>
          </Link>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold transition-opacity hover:opacity-95 disabled:opacity-50 cursor-pointer"
            style={{ backgroundColor: form.accentColor }}
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ ونشر التغييرات'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          {feedback.type === 'success' && (
            <Link
              href="/"
              className="underline underline-offset-4 hover:text-emerald-950 whitespace-nowrap"
            >
              فتح الموقع الآن ←
            </Link>
          )}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 rounded-2xl w-fit border border-slate-200/80">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* ==================== TAB 1: APPEARANCE & VISIBILITY ==================== */}
        {activeTab === 'appearance' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Accent Color Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-5 h-fit">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  اللون الرئيسي للموقع
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  يُطبَّق على الأزرار الرئيسية، عناوين الأقسام، وإبراز الأسعار والحجز
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {WEBSITE_ACCENT_PRESETS.map((preset) => {
                  const selected =
                    form.accentColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateField('accentColor', preset.color)}
                      className={`p-2.5 rounded-xl border text-right flex items-center gap-2.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md shrink-0 border border-black/10"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-800">لون مخصص</div>
                  <div className="text-[11px] text-slate-500">
                    اختر درجة داكنة واضحة لضمان تباين ممتاز للنص الأبيض
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="color"
                    value={form.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                    aria-label="اختيار لون مخصص للموقع"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={7}
                    value={form.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value)}
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-800"
                  />
                </div>
              </div>

              {/* Mini Preview Strip */}
              <div className="p-4 rounded-xl border border-slate-200 bg-[#fafcfb] space-y-2.5">
                <div
                  className="text-[11px] font-bold"
                  style={{ color: form.accentColor }}
                >
                  معاينة التناسق اللوني
                </div>
                <div className="text-sm font-extrabold text-slate-900">
                  {profile.centerName}
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <span
                    className="px-3.5 py-1.5 rounded-lg text-white text-xs font-bold"
                    style={{ backgroundColor: form.accentColor }}
                  >
                    {form.heroCtaText || 'احجز موعدك الآن'}
                  </span>
                  <span
                    className="text-xs font-mono font-extrabold tabular-nums"
                    style={{ color: form.accentColor }}
                  >
                    250 ج.م
                  </span>
                </div>
              </div>
            </div>

            {/* Section Visibility Toggles */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  التحكم في الأقسام الظاهرة بالموقع
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  يمكنك إظهار أو إخفاء أي قسم حسب احتياج المركز في أي وقت
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ToggleRow
                  label="شريط الإحصائيات"
                  description="عرض عدد التخصصات والأطباء والخدمات أسفل الواجهة"
                  checked={form.showStatsStrip}
                  onChange={(v) => updateField('showStatsStrip', v)}
                />
                <ToggleRow
                  label="قسم التخصصات والمرافق"
                  description="دليل العيادات التخصصية مع صور تجهيزات المركز"
                  checked={form.showSpecialtiesSection}
                  onChange={(v) => updateField('showSpecialtiesSection', v)}
                />
                <ToggleRow
                  label="قسم الخدمات والإجراءات"
                  description="عرض الخدمات المسجلة في النظام مع فلترة بالتخصص"
                  checked={form.showServicesSection}
                  onChange={(v) => updateField('showServicesSection', v)}
                />
                <ToggleRow
                  label="إظهار أسعار الخدمات"
                  description="إظهار السعر بجانب كل خدمة أو إخفاؤه للاكتفاء بالاسم"
                  checked={form.showServicePrices}
                  onChange={(v) => updateField('showServicePrices', v)}
                />
                <ToggleRow
                  label="قسم فريق الأطباء"
                  description="عرض قائمة الأطباء النشطين وجدول أيام العمل"
                  checked={form.showDoctorsSection}
                  onChange={(v) => updateField('showDoctorsSection', v)}
                />
                <ToggleRow
                  label="قسم آراء المرضى"
                  description="إظهار تقييمات وشهادات المرضى المضافة من تبويب الآراء"
                  checked={form.showTestimonialsSection}
                  onChange={(v) => updateField('showTestimonialsSection', v)}
                />
                <ToggleRow
                  label="نموذج الحجز أونلاين"
                  description="السماح للمرضى بحجز موعد يصل مباشرة لقسم الاستقبال"
                  checked={form.showBookingSection}
                  onChange={(v) => updateField('showBookingSection', v)}
                />
                <ToggleRow
                  label="زر واتساب السريع"
                  description="إظهار زر تواصل واتساب عائم عند إضافة رقم الواتساب"
                  checked={form.showWhatsappFloat}
                  onChange={(v) => updateField('showWhatsappFloat', v)}
                />
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: TEXTS & IMAGES ==================== */}
        {activeTab === 'content' && (
          <div className="space-y-6">
            {/* Hero Section */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  الواجهة الرئيسية (أعلى الصفحة)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  أول ما يراه الزائر عند فتح موقع المركز الطبي
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    السطر التعريفي العلوي
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={form.heroKicker}
                    onChange={(e) => updateField('heroKicker', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    نص زر الحجز الرئيسي
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={form.heroCtaText}
                    onChange={(e) => updateField('heroCtaText', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  العنوان الرئيسي الكبير
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={form.heroTitle}
                  onChange={(e) => updateField('heroTitle', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الوصف التعريفي أسفل العنوان
                </label>
                <textarea
                  rows={3}
                  maxLength={450}
                  value={form.heroSubtitle}
                  onChange={(e) => updateField('heroSubtitle', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-teal-600 focus:outline-none resize-none"
                />
              </div>

              <ImageFieldCard
                label="الصورة الرئيسية للواجهة"
                hint="يفضّل صورة أفقية واضحة للاستقبال أو واجهة المركز (نسبة 16:9)"
                value={form.heroImageUrl}
                defaultValue={DEFAULT_WEBSITE_CONFIG.heroImageUrl}
                onChange={(url) => updateField('heroImageUrl', url)}
                onError={(msg) => setFeedback({ type: 'error', text: msg })}
              />
            </div>

            {/* Facilities Highlights */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  بطاقات المرافق والتجهيزات الطبية
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تظهر بجانب قائمة التخصصات لإبراز جودة الأجهزة والعيادات بالمركز
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3 border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-extrabold text-slate-900">
                    البطاقة الأولى
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.facility1Title}
                    onChange={(e) => updateField('facility1Title', e.target.value)}
                    placeholder="عنوان البطاقة الأولى"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    maxLength={320}
                    value={form.facility1Desc}
                    onChange={(e) => updateField('facility1Desc', e.target.value)}
                    placeholder="وصف مختصر..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 focus:border-teal-600 focus:outline-none resize-none"
                  />
                  <ImageFieldCard
                    label="صورة البطاقة الأولى"
                    hint="صورة أفقية للتجهيزات أو الأجهزة الطبية"
                    value={form.facility1ImageUrl}
                    defaultValue={DEFAULT_WEBSITE_CONFIG.facility1ImageUrl}
                    onChange={(url) => updateField('facility1ImageUrl', url)}
                    onError={(msg) => setFeedback({ type: 'error', text: msg })}
                  />
                </div>

                <div className="space-y-3 border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-extrabold text-slate-900">
                    البطاقة الثانية
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.facility2Title}
                    onChange={(e) => updateField('facility2Title', e.target.value)}
                    placeholder="عنوان البطاقة الثانية"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    maxLength={320}
                    value={form.facility2Desc}
                    onChange={(e) => updateField('facility2Desc', e.target.value)}
                    placeholder="وصف مختصر..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 focus:border-teal-600 focus:outline-none resize-none"
                  />
                  <ImageFieldCard
                    label="صورة البطاقة الثانية"
                    hint="صورة أفقية للعيادات أو غرف الكشف"
                    value={form.facility2ImageUrl}
                    defaultValue={DEFAULT_WEBSITE_CONFIG.facility2ImageUrl}
                    onChange={(url) => updateField('facility2ImageUrl', url)}
                    onError={(msg) => setFeedback({ type: 'error', text: msg })}
                  />
                </div>
              </div>
            </div>

            {/* Booking & Footer */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  قسم الحجز الإلكتروني والتذييل
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    عنوان قسم الحجز
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={form.bookingTitle}
                    onChange={(e) => updateField('bookingTitle', e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ملاحظة إضافية في تذييل الموقع (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={form.footerNote}
                    onChange={(e) => updateField('footerNote', e.target.value)}
                    placeholder="مثال: معتمدون لدى كبرى شركات التأمين الطبي"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  وصف قسم الحجز
                </label>
                <textarea
                  rows={2}
                  maxLength={360}
                  value={form.bookingSubtitle}
                  onChange={(e) => updateField('bookingSubtitle', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:border-teal-600 focus:outline-none resize-none"
                />
              </div>

              <ImageFieldCard
                label="صورة قسم الحجز والتواصل"
                hint="تظهر في قسم الحجز الإلكتروني بجانب بيانات التواصل"
                value={form.bookingImageUrl}
                defaultValue={DEFAULT_WEBSITE_CONFIG.bookingImageUrl}
                onChange={(url) => updateField('bookingImageUrl', url)}
                onError={(msg) => setFeedback({ type: 'error', text: msg })}
              />
            </div>
          </div>
        )}

        {/* ==================== TAB 3: WHATSAPP, MAP & SOCIAL ==================== */}
        {activeTab === 'social' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  واتساب وخريطة الموقع
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تسهيل وصول المرضى للمركز والتواصل المباشر مع الاستقبال
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <span>رقم واتساب المركز (بالكود الدولي)</span>
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    maxLength={24}
                    value={form.whatsappNumber}
                    onChange={(e) => updateField('whatsappNumber', e.target.value)}
                    placeholder="201012345678"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-right text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    أدخل الرقم بالكود الدولي بدون علامة (+) أو أصفار زائدة — مثال لمصر: 201012345678، للسعودية: 966501234567
                  </p>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <MapPin className="w-4 h-4 text-teal-700" />
                    <span>رابط الموقع على خرائط جوجل (Google Maps)</span>
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    maxLength={500}
                    value={form.mapUrl}
                    onChange={(e) => updateField('mapUrl', e.target.value)}
                    placeholder="https://maps.google.com/?q=..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h3 className="text-xs font-extrabold text-slate-900">
                  حسابات التواصل الاجتماعي (تظهر في تذييل الموقع)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      فيسبوك (Facebook)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={300}
                      value={form.facebookUrl}
                      onChange={(e) => updateField('facebookUrl', e.target.value)}
                      placeholder="https://facebook.com/..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      إنستغرام (Instagram)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={300}
                      value={form.instagramUrl}
                      onChange={(e) => updateField('instagramUrl', e.target.value)}
                      placeholder="https://instagram.com/..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      منصة إكس (X / Twitter)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={300}
                      value={form.xUrl}
                      onChange={(e) => updateField('xUrl', e.target.value)}
                      placeholder="https://x.com/..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      يوتيوب (YouTube)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={300}
                      value={form.youtubeUrl}
                      onChange={(e) => updateField('youtubeUrl', e.target.value)}
                      placeholder="https://youtube.com/..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      تيك توك (TikTok)
                    </label>
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={300}
                      value={form.tiktokUrl}
                      onChange={(e) => updateField('tiktokUrl', e.target.value)}
                      placeholder="https://tiktok.com/@..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Synced Center Profile Info Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    بيانات مرتبطة تلقائياً من ملف المركز
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    تُحدَّث في الموقع والفواتير والروشتات معاً
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 text-xs border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">اسم المركز:</span>
                  <span className="font-bold text-slate-900">{profile.centerName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">الهاتف:</span>
                  <span className="font-mono font-semibold text-slate-800" dir="ltr">
                    {profile.phone || 'غير محدد'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">العنوان:</span>
                  <span className="font-semibold text-slate-800 text-left">
                    {[profile.city, profile.address].filter(Boolean).join(' — ') ||
                      'غير محدد'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">مواعيد العمل:</span>
                  <span className="font-semibold text-slate-800 text-left">
                    {profile.workingHours || 'غير محدد'}
                  </span>
                </div>
              </div>

              <Link
                href="/dashboard/settings/center-profile"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 transition-colors"
              >
                <Building2 className="w-4 h-4" />
                <span>تعديل اسم المركز والشعار والهاتف والعنوان</span>
              </Link>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: PATIENT TESTIMONIALS ==================== */}
        {activeTab === 'testimonials' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  آراء وتقييمات المرضى
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  أضف شهادات حقيقية للمرضى (حتى 12 رأي) لتعزيز الثقة في خدمات المركز
                </p>
              </div>
              <button
                type="button"
                onClick={addTestimonial}
                disabled={form.testimonials.length >= 12}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: form.accentColor }}
              >
                <Plus className="w-4 h-4" />
                <span>إضافة رأي مريض</span>
              </button>
            </div>

            <ToggleRow
              label="تفعيل عرض قسم آراء المرضى في الموقع"
              description="لن يظهر القسم للزوار إلا عند تفعيل هذا الخيار ووجود رأي واحد على الأقل"
              checked={form.showTestimonialsSection}
              onChange={(v) => updateField('showTestimonialsSection', v)}
            />

            {form.testimonials.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl space-y-2">
                <MessageSquareQuote className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-xs font-bold text-slate-700">
                  لم تتم إضافة آراء مرضى بعد
                </div>
                <p className="text-[11px] text-slate-500">
                  اضغط على "إضافة رأي مريض" لكتابة أول شهادة تظهر على الموقع
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {form.testimonials.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-600 tabular-nums">
                        رأي رقم {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeTestimonial(item.id)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          اسم المريض *
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={item.name}
                          onChange={(e) =>
                            updateTestimonial(item.id, 'name', e.target.value)
                          }
                          placeholder="مثال: أ. سارة محمود"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          العيادة / التخصص (اختياري)
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={item.specialty}
                          onChange={(e) =>
                            updateTestimonial(item.id, 'specialty', e.target.value)
                          }
                          placeholder="مثال: عيادة الأسنان"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        نص التقييم أو الشهادة *
                      </label>
                      <textarea
                        rows={2}
                        maxLength={360}
                        value={item.quote}
                        onChange={(e) =>
                          updateTestimonial(item.id, 'quote', e.target.value)
                        }
                        placeholder="اكتب تجربة المريض مع المركز والأطباء..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-600 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bottom Action Footer */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة النصوص والألوان الافتراضية</span>
          </button>

          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              معاينة الموقع
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold transition-opacity hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: form.accentColor }}
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ ونشر التغييرات'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
