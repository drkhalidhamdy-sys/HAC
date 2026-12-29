'use client';

import { useState, useEffect } from 'react';
import { Download, Smartphone, Share, PlusSquare, MoreVertical, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

type Variant = 'header' | 'sidebar' | 'login';

export function PWAInstallButton({ variant = 'header' }: { variant?: Variant }) {
  const { isInstalled, canPromptNative, isIOS, isMobileDevice, promptInstall } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled) return null;

  // Show on mobile/iOS always, and on desktop whenever native prompt is ready or in sidebar/login
  const shouldRender =
    canPromptNative || isIOS || isMobileDevice || variant !== 'header';

  if (!shouldRender) return null;

  const handleClick = async () => {
    if (canPromptNative) {
      const accepted = await promptInstall();
      if (accepted) {
        setJustInstalled(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {variant === 'header' && (
        <button
          type="button"
          onClick={handleClick}
          title="تثبيت التطبيق على الجوال"
          className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0284c7] text-xs font-bold transition cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">تثبيت التطبيق</span>
          <span className="sm:hidden">تثبيت</span>
        </button>
      )}

      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition shadow-sm cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>تثبيت تطبيق الجوال</span>
        </button>
      )}

      {variant === 'login' && (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0284c7] text-xs font-bold transition cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>
            {canPromptNative
              ? 'تثبيت تطبيق المركز الطبي على هذا الجهاز'
              : 'كيفية تثبيت التطبيق على الجوال (أندرويد / آيفون)'}
          </span>
        </button>
      )}

      {justInstalled && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 z-50 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>تم تثبيت تطبيق المركز الطبي بنجاح على جهازك</span>
        </div>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-sky-50/70">
              <div className="flex items-center gap-2.5">
                <img
                  src="/api/app-icon?size=192"
                  alt="أيقونة التطبيق"
                  className="w-9 h-9 rounded-xl shadow-sm bg-white object-contain p-0.5"
                />
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    تثبيت تطبيق المركز الطبي
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    يعمل كتطبيق مستقل بشاشة كاملة على جوالك
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
              {isIOS ? (
                <div className="space-y-3">
                  <div className="font-bold text-slate-900 text-sm">
                    خطوات التثبيت على الآيفون والآيباد (Safari):
                  </div>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        1
                      </span>
                      <span className="flex-1">
                        اضغط على زر <strong className="text-slate-900">المشاركة</strong>{' '}
                        <Share className="w-3.5 h-3.5 inline text-[#0284c7] mx-0.5" />{' '}
                        في شريط متصفح Safari.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        2
                      </span>
                      <span className="flex-1">
                        مرّر للأسفل واختر{' '}
                        <strong className="text-slate-900">
                          إضافة إلى الشاشة الرئيسية
                        </strong>{' '}
                        <PlusSquare className="w-3.5 h-3.5 inline text-[#0284c7] mx-0.5" />{' '}
                        (Add to Home Screen).
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        3
                      </span>
                      <span className="flex-1">
                        اضغط <strong className="text-slate-900">إضافة (Add)</strong>{' '}
                        وستظهر أيقونة المركز الطبي مباشرة على شاشتك الرئيسية.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="font-bold text-slate-900 text-sm">
                    خطوات التثبيت على أندرويد (Chrome) أو الكمبيوتر:
                  </div>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        1
                      </span>
                      <span className="flex-1">
                        افتح قائمة المتصفح{' '}
                        <MoreVertical className="w-3.5 h-3.5 inline text-[#0284c7]" />{' '}
                        في الزاوية العلوية من Chrome.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        2
                      </span>
                      <span className="flex-1">
                        اختر{' '}
                        <strong className="text-slate-900">
                          تثبيت التطبيق (Install App)
                        </strong>{' '}
                        أو <strong className="text-slate-900">الإضافة إلى الشاشة الرئيسية</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="w-5 h-5 rounded-full bg-[#0284c7] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                        3
                      </span>
                      <span className="flex-1">
                        تأكد أنك فتحت الرابط مباشرة في المتصفح (وليس داخل معاينة) ليظهر خيار التثبيت الفوري.
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                حسناً، فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function MobileInstallBanner() {
  const { isInstalled, canPromptNative, isIOS, isMobileDevice, promptInstall } =
    usePWAInstall();
  const [dismissed, setDismissed] = useState(true);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    try {
      const hidden = window.sessionStorage.getItem('pwa_banner_dismissed');
      setDismissed(hidden === '1');
    } catch {
      setDismissed(false);
    }
  }, []);

  if (isInstalled || dismissed) return null;
  if (!canPromptNative && !isIOS && !isMobileDevice) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem('pwa_banner_dismissed', '1');
    } catch {}
  };

  const handleAction = async () => {
    if (canPromptNative) {
      const ok = await promptInstall();
      if (ok) dismiss();
    } else {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      <div className="md:hidden print:hidden mx-3 mt-3 mb-1 rounded-2xl bg-gradient-to-l from-[#0284c7] to-[#0369a1] text-white p-3 shadow-sm flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/api/app-icon?size=192"
            alt="المركز الطبي"
            className="w-9 h-9 rounded-xl bg-white object-contain p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-black truncate">
              تثبيت تطبيق المركز الطبي
            </div>
            <div className="text-[11px] text-sky-100 truncate">
              وصول سريع بشاشة كاملة من جوالك
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleAction}
            className="px-3 py-1.5 rounded-xl bg-white text-[#0284c7] text-xs font-black shadow-sm active:scale-95 transition cursor-pointer"
          >
            تثبيت
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="إغلاق الشريط"
            className="p-1.5 rounded-lg text-sky-100 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showIOSModal && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-[2px] flex items-end justify-center"
          dir="rtl"
          onClick={() => setShowIOSModal(false)}
        >
          <div
            className="mobile-chrome-surface w-full bg-white rounded-t-3xl p-5 space-y-4 shadow-2xl border-t pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                تثبيت التطبيق على الشاشة الرئيسية
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                اضغط على زر <strong className="text-slate-900">المشاركة</strong>{' '}
                <Share className="w-3.5 h-3.5 inline text-[#0284c7]" /> في متصفح
                Safari، ثم اختر{' '}
                <strong className="text-slate-900">
                  إضافة إلى الشاشة الرئيسية
                </strong>{' '}
                <PlusSquare className="w-3.5 h-3.5 inline text-[#0284c7]" />.
              </p>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                افتح قائمة المتصفح{' '}
                <MoreVertical className="w-3.5 h-3.5 inline text-[#0284c7]" />{' '}
                واختر <strong className="text-slate-900">تثبيت التطبيق</strong>{' '}
                لإضافته على شاشة الجوال.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#0284c7] text-white text-xs font-bold"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
}
