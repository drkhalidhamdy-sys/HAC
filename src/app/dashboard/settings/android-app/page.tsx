'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Save,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';

export default function AndroidPlayStoreSetupPage() {
  const [origin, setOrigin] = useState<string>('');
  const [packageName, setPackageName] = useState<string>('');
  const [fingerprintsText, setFingerprintsText] = useState<string>('');
  const [isVerifiedConfigured, setIsVerifiedConfigured] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/settings/android-app', { headers });
      const data = await res.json();
      if (res.ok) {
        setPackageName(data?.packageName || '');
        setFingerprintsText(
          Array.isArray(data?.sha256CertFingerprints)
            ? data.sha256CertFingerprints.join('\n')
            : ''
        );
        setIsVerifiedConfigured(Boolean(data?.isVerifiedConfigured));
      }
    } catch (err) {
      console.error('Android app config load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadConfig();
      } else {
        setLoading(false);
      }
    });
    return unsub;
  }, [loadConfig]);

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/android-app', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          packageName: packageName.trim(),
          sha256CertFingerprints: fingerprintsText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ إعدادات تطبيق الأندرويد',
        });
        return;
      }
      setPackageName(data?.packageName || '');
      setFingerprintsText(
        Array.isArray(data?.sha256CertFingerprints)
          ? data.sha256CertFingerprints.join('\n')
          : ''
      );
      setIsVerifiedConfigured(Boolean(data?.isVerifiedConfigured));
      setFeedback({
        type: 'success',
        text: 'تم حفظ إعدادات تطبيق الأندرويد وتحديث ملف التحقق assetlinks.json بنجاح',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء الاتصال بالخادم',
      });
    } finally {
      setSaving(false);
    }
  };

  const appUrl = origin || 'https://your-published-app-url';
  const privacyUrl = `${appUrl}/privacy-policy`;
  const assetLinksUrl = `${appUrl}/.well-known/assetlinks.json`;
  const manifestUrl = `${appUrl}/manifest.webmanifest`;

  const readinessItems = [
    { label: 'ملف تعريف التطبيق (Web Manifest)', ready: true, href: '/manifest.webmanifest' },
    { label: 'ملف التشغيل بدون إنترنت (Service Worker)', ready: true, href: '/sw.js' },
    { label: 'أيقونات الأندرويد عالية الدقة (192 / 512 / Maskable)', ready: true, href: '/pwa-512x512.png' },
    { label: 'صفحة سياسة الخصوصية المطلوبة لمتجر Google Play', ready: true, href: '/privacy-policy' },
    {
      label: 'ملف إخفاء شريط المتصفح (assetlinks.json)',
      ready: isVerifiedConfigured,
      href: '/.well-known/assetlinks.json',
    },
  ];

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <Link href="/dashboard/settings" className="font-bold text-[#0284c7] hover:underline">
              الإعدادات
            </Link>
            <span aria-hidden="true">/</span>
            <span>تطبيق الأندرويد و Google Play</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <Smartphone className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>إعداد تطبيق الأندرويد (APK / Google Play)</span>
          </h1>
          <p className="text-xs text-slate-500">
            تجهيز التطبيق لتحويله إلى ملف APK للتثبيت المباشر وملف AAB للنشر الرسمي على متجر Google Play
          </p>
        </div>

        <Link
          href="/privacy-policy"
          target="_blank"
          className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
        >
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          معاينة سياسة الخصوصية
          <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
        </Link>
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
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Readiness Checklist & Copyable URLs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-black text-slate-900">
            1. جاهزية التطبيق للنشر على Google Play
          </h2>
          <div className="divide-y divide-slate-100">
            {readinessItems.map((item) => (
              <div
                key={item.label}
                className="py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.ready ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span className="font-bold text-slate-800">{item.label}</span>
                </div>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-bold text-[#0284c7] hover:underline whitespace-nowrap shrink-0"
                >
                  {item.ready ? 'جاهز' : 'بانتظار البصمة'}
                </a>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-black text-slate-900">
            2. الروابط المطلوبة أثناء التحويل والنشر
          </h2>
          <div className="space-y-3">
            {[
              { key: 'app', label: 'رابط التطبيق (تضعه في PWABuilder)', value: appUrl },
              {
                key: 'privacy',
                label: 'رابط سياسة الخصوصية (إجباري في Google Play Console)',
                value: privacyUrl,
              },
              {
                key: 'assetlinks',
                label: 'ملف التحقق (assetlinks.json)',
                value: assetLinksUrl,
              },
              { key: 'manifest', label: 'ملف الـ Manifest', value: manifestUrl },
            ].map((row) => (
              <div key={row.key} className="space-y-1">
                <div className="text-[11px] font-bold text-slate-600">{row.label}</div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={row.value}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(row.key, row.value)}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === row.key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        تم النسخ
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        نسخ
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Digital Asset Links Configuration Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-base font-black text-slate-900">
            3. ربط التوقيع لإخفاء شريط المتصفح (Digital Asset Links)
          </h2>
          <p className="text-xs text-slate-500">
            بعد توليد ملف التطبيق من PWABuilder أو رفعه على Google Play Console، الصق معرف الحزمة وبصمة SHA-256 هنا ليفتح تطبيق الأندرويد بملء الشاشة كتطبيق أصلي تماماً.
          </p>
        </div>

        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">
            جاري تحميل الإعدادات الحالية...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                معرف الحزمة (Package Name)
              </label>
              <input
                type="text"
                dir="ltr"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="com.clinic.medicalerp"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                بصمة شهادة التوقيع (SHA-256 — يمكن إضافة أكثر من بصمة في سطور منفصلة)
              </label>
              <textarea
                rows={3}
                dir="ltr"
                value={fingerprintsText}
                onChange={(e) => setFingerprintsText(e.target.value)}
                placeholder="AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 outline-none focus:border-[#0284c7]"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || loading}
            className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                جاري الحفظ...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                حفظ وتحديث ملف التحقق
              </>
            )}
          </button>
        </div>
      </form>

      {/* 4. Practical 4-Step Publishing Guide */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-black text-slate-900">
          4. خطوات استخراج ملف APK / AAB والنشر على متجر Google Play
        </h2>
        <ol className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed list-decimal pr-5">
          <li>
            <strong>نشر التطبيق على رابط عام (HTTPS):</strong> اضغط على زر <strong>Publish</strong> في AI Studio للحصول على الرابط الدائم للتطبيق.
          </li>
          <li>
            <strong>استخراج ملفي APK و AAB مجاناً بدون برمجة:</strong> افتح موقع{' '}
            <a
              href="https://www.pwabuilder.com"
              target="_blank"
              rel="noreferrer"
              className="text-[#0284c7] font-bold hover:underline"
              dir="ltr"
            >
              pwabuilder.com
            </a>{' '}
            والصق رابط التطبيق المنشور، ثم اختر <strong>Package For Stores ← Android ← Generate Package</strong> لتحميل ملف مضغوط يحتوي على <code>.apk</code> للتجربة المباشرة و<code>.aab</code> للرفع على Google Play مع ملف البصمة <code>assetlinks.json</code>.
          </li>
          <li>
            <strong>تثبيت بصمة الشهادة هنا:</strong> انسخ معرف الحزمة (Package ID) وبصمة <strong>SHA-256</strong> من حزمة PWABuilder (وبعدها بصمة App Signing من Google Play Console) واحفظها في النموذج أعلاه ليختفي شريط المتصفح تماماً.
          </li>
          <li>
            <strong>الرفع على Google Play Console:</strong> أنشئ حساب مطور على{' '}
            <a
              href="https://play.google.com/console"
              target="_blank"
              rel="noreferrer"
              className="text-[#0284c7] font-bold hover:underline"
              dir="ltr"
            >
              play.google.com/console
            </a>{' '}
            (رسوم لمرة واحدة 25 دولاراً)، ثم ارفع ملف <code>.aab</code> وأدخل رابط سياسة الخصوصية المنسوخ من الأعلى وأيقونة التطبيق ولقطات الشاشة وأرسله للمراجعة.
          </li>
        </ol>
      </div>
    </div>
  );
}
