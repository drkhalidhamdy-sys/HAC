'use client';

import { useEffect, useRef, useState } from "react";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  AppearancePreferences,
  BACKGROUND_THEME_PRESETS,
  COLOR_THEME_PRESETS,
  DEFAULT_APPEARANCE,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  NUMERAL_FONT_SIZE_OPTIONS,
  NUMERAL_STYLE_OPTIONS,
  REPORT_CARDS_STYLE_OPTIONS,
  SIDEBAR_MAIN_FONT_SIZE_OPTIONS,
  SUBMENU_FONT_SIZE_OPTIONS,
  UI_LAYOUT_OPTIONS,
  applyAppearanceToDocument,
  readLocalAppearance,
  resolveBackgroundPreset,
  resolveColorTokens,
  resolveEffectiveFontStacks,
  sanitizeAppearance,
} from "@/lib/appearance";
import {
  Palette,
  PaintBucket,
  Type,
  ALargeSmall,
  ListTree,
  Hash,
  Check,
  RotateCcw,
  Save,
  CheckCircle2,
  AlertCircle,
  X,
  Eye,
  Pipette,
  LayoutPanelTop,
  Sparkles,
  UserCheck,
  Users,
  Copy,
} from "lucide-react";

export default function AppearanceClient() {
  const [editScope, setEditScope] = useState<"personal" | "default">("personal");
  const [prefs, setPrefs] = useState<AppearancePreferences>(DEFAULT_APPEARANCE);
  const [savedPersonalPrefs, setSavedPersonalPrefs] =
    useState<AppearancePreferences>(DEFAULT_APPEARANCE);
  const [savedDefaultPrefs, setSavedDefaultPrefs] =
    useState<AppearancePreferences>(DEFAULT_APPEARANCE);
  const [hasPersonalOverride, setHasPersonalOverride] = useState<boolean>(false);
  const [canManageDefault, setCanManageDefault] = useState<boolean>(false);
  const [isDefaultCustomized, setIsDefaultCustomized] = useState<boolean>(false);
  const [applyToExistingUsers, setApplyToExistingUsers] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const savedPrefs =
    editScope === "default" ? savedDefaultPrefs : savedPersonalPrefs;

  const savedPersonalPrefsRef = useRef<AppearancePreferences>(savedPersonalPrefs);
  useEffect(() => {
    savedPersonalPrefsRef.current = savedPersonalPrefs;
  }, [savedPersonalPrefs]);

  useEffect(() => {
    return () => {
      applyAppearanceToDocument(savedPersonalPrefsRef.current, false);
    };
  }, []);

  useEffect(() => {
    const local = readLocalAppearance();
    if (local) {
      setPrefs(local);
      setSavedPersonalPrefs(local);
    }

    let active = true;
    const loadFromServer = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (active) setLoading(false);
          return;
        }
        const res = await fetch("/api/settings/appearance", { headers });
        if (res.ok) {
          const data = await res.json();
          if (active && data?.appearance) {
            const cleanPersonal = sanitizeAppearance(data.appearance);
            const cleanDefault = sanitizeAppearance(
              data.defaultAppearance ?? DEFAULT_APPEARANCE
            );
            setSavedPersonalPrefs(cleanPersonal);
            setSavedDefaultPrefs(cleanDefault);
            setHasPersonalOverride(Boolean(data.hasPersonalOverride));
            setCanManageDefault(Boolean(data.canManageDefault));
            setIsDefaultCustomized(Boolean(data.isDefaultCustomized));
            setPrefs(cleanPersonal);
            applyAppearanceToDocument(cleanPersonal, true);
          }
        }
      } catch (err) {
        console.error("Error loading appearance:", err);
      } finally {
        if (active) setLoading(false);
      }
    };

    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        loadFromServer();
      } else if (active) {
        setLoading(false);
      }
    });

    const onExternalAppearanceChange = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePreferences>).detail;
      if (detail?.uiLayout) {
        setPrefs((prev) =>
          prev.uiLayout === detail.uiLayout
            ? prev
            : { ...prev, uiLayout: detail.uiLayout }
        );
      }
    };
    window.addEventListener("appearance-change", onExternalAppearanceChange);

    return () => {
      active = false;
      unsub();
      window.removeEventListener(
        "appearance-change",
        onExternalAppearanceChange
      );
    };
  }, []);

  const handleSwitchScope = (nextScope: "personal" | "default") => {
    if (nextScope === editScope) return;
    setEditScope(nextScope);
    setFeedback(null);
    const nextPrefs =
      nextScope === "default" ? savedDefaultPrefs : savedPersonalPrefs;
    setPrefs(nextPrefs);
    applyAppearanceToDocument(nextPrefs, false);
  };

  const updatePreview = (next: AppearancePreferences) => {
    setPrefs(next);
    setFeedback(null);
    applyAppearanceToDocument(next, false);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      if (editScope === "default") {
        const res = await fetch("/api/settings/appearance", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({
            scope: "default",
            appearance: prefs,
            applyToExistingUsers,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedback({
            type: "error",
            text: data?.error || "تعذر حفظ المظهر الافتراضي للمستخدمين الجدد",
          });
          return;
        }
        const persistedDefault = sanitizeAppearance(
          data?.defaultAppearance ?? prefs
        );
        setSavedDefaultPrefs(persistedDefault);
        setIsDefaultCustomized(Boolean(data?.isDefaultCustomized));
        setPrefs(persistedDefault);

        if (applyToExistingUsers || !hasPersonalOverride) {
          setSavedPersonalPrefs(persistedDefault);
          setHasPersonalOverride(false);
          applyAppearanceToDocument(persistedDefault, true);
        } else {
          applyAppearanceToDocument(persistedDefault, false);
        }

        setApplyToExistingUsers(false);
        setFeedback({
          type: "success",
          text: applyToExistingUsers
            ? "تم حفظ المظهر الافتراضي للمستخدمين الجدد وتعميمه على جميع المستخدمين الحاليين بنجاح"
            : "تم حفظ المظهر الافتراضي بنجاح؛ سيظهر تلقائياً عند دخول أي مستخدم جديد للنظام",
        });
        return;
      }

      const res = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ scope: "personal", appearance: prefs }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ إعدادات المظهر",
        });
        return;
      }
      const persisted = sanitizeAppearance(data?.appearance ?? prefs);
      setPrefs(persisted);
      setSavedPersonalPrefs(persisted);
      setHasPersonalOverride(true);
      applyAppearanceToDocument(persisted, true);
      setFeedback({
        type: "success",
        text: "تم حفظ إعدادات المظهر الشخصي وتطبيقها على حسابك بنجاح",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء الاتصال بالخادم لحفظ المظهر",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAdoptAsDefaultForNewUsers = async () => {
    if (!canManageDefault) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          scope: "default",
          appearance: prefs,
          applyToExistingUsers: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر اعتماد المظهر كافتراضي للمستخدمين الجدد",
        });
        return;
      }
      const persistedDefault = sanitizeAppearance(
        data?.defaultAppearance ?? prefs
      );
      setSavedDefaultPrefs(persistedDefault);
      setIsDefaultCustomized(Boolean(data?.isDefaultCustomized));
      setFeedback({
        type: "success",
        text: "تم اعتماد هذا المظهر كافتراضي للمستخدمين الجدد بنجاح؛ سيظهر تلقائياً عند دخول أي مستخدم جديد",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء الاتصال بالخادم لاعتماد المظهر الافتراضي",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      if (editScope === "default") {
        const res = await fetch("/api/settings/appearance", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({
            scope: "default",
            reset: true,
            applyToExistingUsers,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedback({
            type: "error",
            text: data?.error || "تعذر استعادة افتراضي النظام الأصلي",
          });
          return;
        }
        const resetDefault = sanitizeAppearance(
          data?.defaultAppearance ?? DEFAULT_APPEARANCE
        );
        setSavedDefaultPrefs(resetDefault);
        setIsDefaultCustomized(false);
        setPrefs(resetDefault);
        if (applyToExistingUsers || !hasPersonalOverride) {
          setSavedPersonalPrefs(resetDefault);
          setHasPersonalOverride(false);
          applyAppearanceToDocument(resetDefault, true);
        } else {
          applyAppearanceToDocument(resetDefault, false);
        }
        setApplyToExistingUsers(false);
        setFeedback({
          type: "success",
          text: "تمت استعادة المظهر الافتراضي الأصلي للنظام للمستخدمين الجدد بنجاح",
        });
        return;
      }

      const res = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ scope: "personal", reset: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر استعادة المظهر الافتراضي",
        });
        return;
      }
      const nextFallback = sanitizeAppearance(
        data?.appearance ?? savedDefaultPrefs
      );
      setPrefs(nextFallback);
      setSavedPersonalPrefs(nextFallback);
      setHasPersonalOverride(false);
      applyAppearanceToDocument(nextFallback, true);
      setFeedback({
        type: "success",
        text: isDefaultCustomized
          ? "تمت استعادة المظهر الافتراضي المعتمد للمركز على حسابك بنجاح"
          : "تمت استعادة اللون وحجم ونوع الخط الافتراضي بنجاح",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء استعادة المظهر الافتراضي",
      });
    } finally {
      setSaving(false);
    }
  };

  const hasUnsavedChanges =
    JSON.stringify(prefs) !== JSON.stringify(savedPrefs);
  const activeTokens = resolveColorTokens(prefs);
  const activeBgPreset = resolveBackgroundPreset(prefs);
  const activeFontOption =
    FONT_FAMILY_OPTIONS.find((f) => f.id === prefs.fontFamily) ||
    FONT_FAMILY_OPTIONS[0];
  const activeSizeOption =
    FONT_SIZE_OPTIONS.find((s) => s.id === prefs.fontSize) ||
    FONT_SIZE_OPTIONS[1];
  const activeSidebarMainSizeOption =
    SIDEBAR_MAIN_FONT_SIZE_OPTIONS.find(
      (s) => s.id === prefs.sidebarMainFontSize
    ) || SIDEBAR_MAIN_FONT_SIZE_OPTIONS[1];
  const activeSubmenuSizeOption =
    SUBMENU_FONT_SIZE_OPTIONS.find((s) => s.id === prefs.submenuFontSize) ||
    SUBMENU_FONT_SIZE_OPTIONS[0];
  const activeNumeralOption =
    NUMERAL_STYLE_OPTIONS.find((n) => n.id === prefs.numeralStyle) ||
    NUMERAL_STYLE_OPTIONS[0];
  const activeNumeralSizeOption =
    NUMERAL_FONT_SIZE_OPTIONS.find((n) => n.id === prefs.numeralFontSize) ||
    NUMERAL_FONT_SIZE_OPTIONS.find((n) => n.id === "md") ||
    NUMERAL_FONT_SIZE_OPTIONS[0];
  const { effectiveBodyFont } = resolveEffectiveFontStacks(
    prefs.fontFamily,
    prefs.numeralStyle
  );

  return (
    <div className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500 flex items-center gap-2">
            <span>الإعدادات</span>
            <span aria-hidden="true">/</span>
            <span>المظهر وتخصيص الواجهة</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900">
            إعدادات المظهر والألوان والخطوط
          </h1>
          <p className="text-sm text-slate-500">
            اختر اللون الأساسي للنظام وحجم الخط ونوع الخط العربي مع معاينة فورية مباشرة قبل الحفظ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManageDefault && editScope === "personal" && (
            <button
              type="button"
              disabled={saving}
              onClick={handleAdoptAsDefaultForNewUsers}
              className="bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0284c7] px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              اعتماد كافتراضي للمستخدمين الجدد
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {editScope === "default"
              ? "استعادة افتراضي النظام"
              : isDefaultCustomized
              ? "الرجوع لافتراضي المركز"
              : "استعادة الافتراضي"}
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="bg-[#0284c7] hover:bg-[#0369a1] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving
              ? "جاري الحفظ..."
              : editScope === "default"
              ? "حفظ كافتراضي للمستخدمين الجدد"
              : hasUnsavedChanges
              ? "حفظ التغييرات"
              : "حفظ الإعدادات"}
          </button>
        </div>
      </div>

      {/* Scope Switcher (Personal Theme vs Default Theme for New Users) */}
      {canManageDefault && (
        <div className="space-y-3">
          <div className="bg-white p-1.5 rounded-2xl border border-slate-200 inline-flex flex-wrap items-center gap-1.5 shadow-xs">
            <button
              type="button"
              onClick={() => handleSwitchScope("personal")}
              className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                editScope === "personal"
                  ? "bg-[#0284c7] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>مظهري الشخصي</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchScope("default")}
              className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                editScope === "default"
                  ? "bg-[#0284c7] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>المظهر الافتراضي للمستخدمين الجدد</span>
              {isDefaultCustomized && (
                <span
                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                    editScope === "default"
                      ? "bg-amber-400 text-slate-900"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  مخصّص
                </span>
              )}
            </button>
          </div>

          {editScope === "default" && (
            <div className="rounded-2xl border border-sky-200 bg-sky-50/75 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-black text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0284c7]" />
                    <span>تحديد المظهر الافتراضي الذي يظهر تلقائياً عند دخول أي مستخدم جديد</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    كل اختيار تعدّله أدناه يُحفظ كقالب المظهر الافتراضي للمركز (اللون، الخلفية، الخطوط، الأرقام، نمط الواجهة والبطاقات) ويُطبق فوراً لأي مستخدم جديد يسجّل دخوله أو لأي مستخدم لم يخصص مظهره الشخصي.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreview({ ...savedPersonalPrefs })}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-sky-200 text-[#0284c7] text-[11px] font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  نسخ مظهري الشخصي هنا
                </button>
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs font-bold text-slate-800 cursor-pointer select-none pt-2 border-t border-sky-200/70">
                <input
                  type="checkbox"
                  checked={applyToExistingUsers}
                  onChange={(e) => setApplyToExistingUsers(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-[#0284c7] cursor-pointer"
                />
                <span>
                  تعميم هذا المظهر أيضاً على جميع المستخدمين الحاليين عند الحفظ (إزالة تخصيصاتهم الفردية السابقة)
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unsaved Notice */}
      {hasUnsavedChanges && !feedback && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-bold">
          <span>
            {editScope === "default"
              ? 'يتم الآن عرض معاينة حية للمظهر الافتراضي للمستخدمين الجدد. اضغط على "حفظ كافتراضي للمستخدمين الجدد" لتثبيته.'
              : 'يتم الآن عرض معاينة حية لاختياراتك الجديدة. اضغط على "حفظ التغييرات" لتثبيتها في حسابك.'}
          </span>
          <button
            type="button"
            onClick={() => {
              setPrefs(savedPrefs);
              applyAppearanceToDocument(savedPrefs, false);
            }}
            className="text-amber-800 underline hover:text-amber-950 cursor-pointer"
          >
            التراجع عن المعاينة
          </button>
        </div>
      )}

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Right Column: Controls */}
        <div className="xl:col-span-8 space-y-6">
          {/* Section 0: UI Layout Mode (Clean vs Classic) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: activeTokens.soft,
                    color: activeTokens.primary,
                  }}
                >
                  <LayoutPanelTop className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    نمط واجهة النظام (الواجهة المبسطة / الكلاسيكية)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    يمكنك التبديل فوراً بين الواجهة النظيفة المبسطة والواجهة الكلاسيكية السابقة في أي وقت دون فقدان أي قسم أو مهمة
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {UI_LAYOUT_OPTIONS.map((opt) => {
                const isSelected = prefs.uiLayout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        uiLayout: opt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="space-y-2 w-full">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {opt.label}
                        </span>
                        {isSelected && (
                          <span
                            className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: activeTokens.primary }}
                          >
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>

                    <ul className="space-y-1.5 pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                      {opt.highlights.map((h) => (
                        <li key={h} className="flex items-center gap-1.5">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: activeTokens.primary }}
                          />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 0.5: Recent Pastel Cards & Report Charts Toggle */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: activeTokens.soft,
                    color: activeTokens.primary,
                  }}
                >
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    ألوان الباستيل في البطاقات والتقارير (التغييرات الأخيرة)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    يمكنك تفعيل أو إلغاء ألوان الباستيل والرسوم البيانية الدائرية الجديدة في البطاقات والتقارير بضغطة زر
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={prefs.reportCardsStyle === "pastel"}
                onClick={() =>
                  updatePreview({
                    ...prefs,
                    reportCardsStyle:
                      prefs.reportCardsStyle === "pastel" ? "classic" : "pastel",
                  })
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer whitespace-nowrap shrink-0 border ${
                  prefs.reportCardsStyle === "pastel"
                    ? "bg-[#E6F4EA] border-[#D5EBD9] text-[#1B7039] hover:bg-[#d8eedf]"
                    : "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70"
                }`}
              >
                <span
                  className={`w-8 h-4.5 rounded-full p-0.5 flex items-center transition-colors ${
                    prefs.reportCardsStyle === "pastel"
                      ? "bg-[#1B7039] justify-start"
                      : "bg-slate-400 justify-end"
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs block" />
                </span>
                <span>
                  {prefs.reportCardsStyle === "pastel"
                    ? "التغييرات الأخيرة مفعّلة"
                    : "التغييرات الأخيرة ملغاة (الوضع السابق)"}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {REPORT_CARDS_STYLE_OPTIONS.map((opt) => {
                const isSelected = prefs.reportCardsStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        reportCardsStyle: opt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="space-y-2 w-full">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {opt.label}
                        </span>
                        {isSelected && (
                          <span
                            className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: activeTokens.primary }}
                          >
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>

                    {opt.id === "pastel" ? (
                      <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 w-full">
                        <div className="rounded-lg bg-[#E6F4EA] border border-[#D5EBD9] px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#1B7039]">الدخل</div>
                        </div>
                        <div className="rounded-lg bg-[#FBE9EA] border border-[#F5D6D8] px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#A8242C]">المصروف</div>
                        </div>
                        <div className="rounded-lg bg-[#E8F2F8] border border-[#D5E7F2] px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#0A6A8C]">السيولة</div>
                        </div>
                        <div className="rounded-lg bg-[#FDF3E3] border border-[#F7E4C4] px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#9A5508]">مستحقات</div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 w-full">
                        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-emerald-700">الدخل</div>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-rose-700">المصروف</div>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#0284c7]">السيولة</div>
                        </div>
                        <div className="rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-center">
                          <div className="text-[10px] font-bold text-amber-700">مستحقات</div>
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 1: Color Palette */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: activeTokens.soft,
                    color: activeTokens.primary,
                  }}
                >
                  <Palette className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900">
                    01. اختيار لون النظام الأساسي
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    يُطبّق اللون على القوائم النشطة والأزرار الرئيسية وعناصر التمييز في جميع الشاشات
                  </p>
                </div>
              </div>
              {loading && (
                <span className="text-xs font-semibold text-slate-400">
                  جاري التحميل...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {COLOR_THEME_PRESETS.map((preset) => {
                const isSelected = prefs.colorTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        colorTheme: preset.id,
                      })
                    }
                    className={`text-right p-3.5 rounded-xl border transition-all flex flex-col gap-2.5 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-6 h-6 rounded-lg border border-black/10 shrink-0"
                          style={{ backgroundColor: preset.primary }}
                        />
                        <span
                          className="w-4 h-6 rounded-md border border-black/5 shrink-0"
                          style={{ backgroundColor: preset.soft }}
                        />
                      </div>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: preset.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {preset.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                        {preset.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Custom Color Picker Row */}
            <div
              className={`p-4 rounded-xl border transition flex flex-wrap items-center justify-between gap-4 ${
                prefs.colorTheme === "custom"
                  ? "bg-slate-50 border-slate-900"
                  : "bg-slate-50/60 border-slate-200"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                  <Pipette className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-black text-slate-900">
                    لون مخصص لهوية المركز
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    اختر درجة لونية دقيقة من منتقي الألوان لتطبيقها فوراً على النظام
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer bg-white border border-slate-200 rounded-xl px-3 py-1.5 hover:border-slate-300 transition">
                  <input
                    type="color"
                    value={prefs.customColor || "#0284c7"}
                    onChange={(e) =>
                      updatePreview({
                        ...prefs,
                        colorTheme: "custom",
                        customColor: e.target.value,
                      })
                    }
                    className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                    aria-label="اختيار لون مخصص"
                  />
                  <span
                    dir="ltr"
                    className="text-xs font-mono font-bold text-slate-700 tabular-nums uppercase"
                  >
                    {prefs.customColor || "#0284c7"}
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    updatePreview({
                      ...prefs,
                      colorTheme: "custom",
                      customColor: prefs.customColor || "#0284c7",
                    })
                  }
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    prefs.colorTheme === "custom"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {prefs.colorTheme === "custom" ? "مُفعّل" : "تطبيق المخصص"}
                </button>
              </div>
            </div>
          </section>

          {/* Section 2: System Background Color (Very Light Colors) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <PaintBucket className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  02. اختيار لون خلفية النظام
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر درجة فاتحة جداً ومريحة للعين لخلفية صفحات النظام مع الحفاظ على وضوح البطاقات البيضاء
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {BACKGROUND_THEME_PRESETS.map((bgOpt) => {
                const isSelected = prefs.backgroundTheme === bgOpt.id;
                return (
                  <button
                    key={bgOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        backgroundTheme: bgOpt.id,
                      })
                    }
                    className={`text-right p-3.5 rounded-xl border transition-all flex flex-col gap-2.5 cursor-pointer ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div
                        className="w-full h-11 rounded-lg border p-1.5 flex items-center gap-1.5"
                        style={{
                          backgroundColor: bgOpt.bg,
                          borderColor: bgOpt.border,
                        }}
                      >
                        <span className="h-full flex-1 rounded bg-white border border-slate-200/70 shadow-2xs" />
                        <span
                          className="w-2.5 h-full rounded-sm shrink-0"
                          style={{ backgroundColor: activeTokens.soft }}
                        />
                      </div>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {bgOpt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                        {bgOpt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 3: Font Size */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <ALargeSmall className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  03. حجم الخط العام
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اضبط مقياس الخطوط والنصوص في القوائم والنماذج والجداول بما يناسب دقة شاشتك
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {FONT_SIZE_OPTIONS.map((sizeOpt) => {
                const isSelected = prefs.fontSize === sizeOpt.id;
                return (
                  <button
                    key={sizeOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        fontSize: sizeOpt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
                        {sizeOpt.sampleLabel}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div
                      className="font-black text-slate-900 py-1"
                      style={{ fontSize: sizeOpt.rootPx }}
                    >
                      أبجد هوز
                    </div>

                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {sizeOpt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {sizeOpt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section: Sidebar Main Sections Font Size */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <ALargeSmall className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  04. حجم خط الأقسام الرئيسية في القائمة الجانبية
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تحكم في مقاس خط أسماء الأقسام الرئيسية في القائمة الجانبية للنظام
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {SIDEBAR_MAIN_FONT_SIZE_OPTIONS.map((mainOpt) => {
                const isSelected = prefs.sidebarMainFontSize === mainOpt.id;
                return (
                  <button
                    key={mainOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        sidebarMainFontSize: mainOpt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
                        {mainOpt.sampleLabel}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div
                      className="font-bold text-slate-900 py-1 truncate"
                      style={{ fontSize: mainOpt.px }}
                    >
                      الاستقبال والمواعيد
                    </div>

                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {mainOpt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {mainOpt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section: Submenu Font Size */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <ListTree className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  05. حجم خط القائمة الفرعية
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تحكم في حجم خط الروابط المنسدلة داخل القائمة الجانبية لكل قسم
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {SUBMENU_FONT_SIZE_OPTIONS.map((subOpt) => {
                const isSelected = prefs.submenuFontSize === subOpt.id;
                return (
                  <button
                    key={subOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        submenuFontSize: subOpt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
                        {subOpt.sampleLabel}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div
                      className="font-bold text-slate-800 py-1 truncate"
                      style={{ fontSize: subOpt.px }}
                    >
                      • دفتر الاستقبال اليومي
                    </div>

                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {subOpt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {subOpt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 4: Font Family */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <Type className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  06. نوع الخط العربي
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تظهر كل بطاقة أدناه بنوع الخط الفعلي لتتمكن من المقارنة قبل الاختيار
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {FONT_FAMILY_OPTIONS.map((fontOpt) => {
                const isSelected = prefs.fontFamily === fontOpt.id;
                return (
                  <button
                    key={fontOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        fontFamily: fontOpt.id,
                      })
                    }
                    style={{ fontFamily: fontOpt.cssValue }}
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 w-full">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {fontOpt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {fontOpt.englishName}
                        </div>
                      </div>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div className="p-3 rounded-lg bg-slate-100/70 border border-slate-200/70 text-slate-800 space-y-1">
                      <div className="text-sm font-bold">
                        المركز الطبي المتكامل — عيادة الباطنة والأسنان
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        فاتورة رقم INV-1042 · الإجمالي 1,250.00 ج.م
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 leading-relaxed">
                      {fontOpt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 5: Numeral Style */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <Hash className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  07. شكل الأرقام
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  اختر طريقة عرض الأرقام في الجداول والفواتير والتواريخ عبر جميع شاشات النظام
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {NUMERAL_STYLE_OPTIONS.map((numOpt) => {
                const isSelected = prefs.numeralStyle === numOpt.id;
                return (
                  <button
                    key={numOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        numeralStyle: numOpt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-sm font-black text-slate-900">
                        {numOpt.label}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div
                      data-numeral-exempt="true"
                      style={
                        numOpt.previewFontFamily
                          ? { fontFamily: numOpt.previewFontFamily }
                          : undefined
                      }
                      className="p-3 rounded-lg bg-slate-100/70 border border-slate-200/70 space-y-1.5"
                    >
                      <div className="text-base font-bold text-slate-900 tracking-wide tabular-nums">
                        {numOpt.sampleDigits}
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                        <span>{numOpt.sampleDate}</span>
                        <span className="font-bold text-slate-900" dir="ltr">
                          {numOpt.sampleAmount}
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 leading-relaxed">
                      {numOpt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 6: Numeral Font Size */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.primary,
                }}
              >
                <ALargeSmall className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  08. مقاس خط الأرقام
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  تحكم في حجم الأرقام والمبالغ المالية والفواتير والمؤشرات بشكل مستقل عن حجم النص
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {NUMERAL_FONT_SIZE_OPTIONS.map((numSizeOpt) => {
                const isSelected = prefs.numeralFontSize === numSizeOpt.id;
                return (
                  <button
                    key={numSizeOpt.id}
                    type="button"
                    onClick={() =>
                      updatePreview({
                        ...prefs,
                        numeralFontSize: numSizeOpt.id,
                      })
                    }
                    className={`text-right p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "bg-slate-50 border-slate-900 ring-1 ring-slate-900/10"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span
                        data-numeral-size-exempt="true"
                        className="text-xs font-bold text-slate-500 tabular-nums"
                      >
                        {numSizeOpt.sampleLabel}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: activeTokens.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <div
                      dir="ltr"
                      data-numeral-size-exempt="true"
                      className="font-black text-slate-900 py-1 text-right tabular-nums"
                      style={{
                        fontSize: numSizeOpt.previewPx,
                        fontFamily:
                          activeNumeralOption.previewFontFamily ||
                          effectiveBodyFont,
                      }}
                    >
                      40,675.00
                    </div>

                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {numSizeOpt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                        {numSizeOpt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Left Column: Sticky Live Preview */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6 space-y-4">
          <div
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
            style={{ fontFamily: effectiveBodyFont }}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                <Eye
                  className="w-4 h-4"
                  style={{ color: activeTokens.primary }}
                />
                <span>معاينة المظهر الحي</span>
              </div>
              <span className="text-xs text-slate-500 font-semibold">
                تحديث فوري
              </span>
            </div>

            {/* Active Summary Metadata (Clean unboxed typography) */}
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                الواجهة:{" "}
                {prefs.uiLayout === "clean" ? "مبسطة نظيفة" : "كلاسيكية"}
              </span>
              <span aria-hidden="true">·</span>
              <span>الخط: {activeFontOption.label}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                الحجم: {activeSizeOption.sampleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                الرئيسية: {activeSidebarMainSizeOption.sampleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                الفرعية: {activeSubmenuSizeOption.sampleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                الأرقام:{" "}
                {activeNumeralOption.id === "arabic"
                  ? "عربية"
                  : activeNumeralOption.id === "inter"
                  ? "عصرية"
                  : activeNumeralOption.id === "geometric"
                  ? "هندسية"
                  : activeNumeralOption.id === "mono"
                  ? "أحادية"
                  : "متناسقة"}
              </span>
              <span aria-hidden="true">·</span>
              <span
                data-numeral-size-exempt="true"
                className="tabular-nums"
              >
                مقاس الأرقام: {activeNumeralSizeOption.sampleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>الخلفية: {activeBgPreset.label}</span>
              <span aria-hidden="true">·</span>
              <span
                dir="ltr"
                data-numeral-exempt="true"
                className="font-mono uppercase tabular-nums"
              >
                {activeTokens.primary}
              </span>
            </div>

            {/* Simulated Mini Navigation Item & Header */}
            <div
              className="p-4 rounded-xl border space-y-3"
              style={{
                backgroundColor: activeBgPreset.bg,
                borderColor: activeBgPreset.border,
              }}
            >
              <div
                className="px-3.5 py-2.5 rounded-xl text-white font-bold flex items-center justify-between"
                style={{
                  backgroundColor: activeTokens.primary,
                  fontSize: activeSidebarMainSizeOption.px,
                }}
              >
                <span>القسم النشط في القائمة الجانبية</span>
                <span className="tabular-nums">16</span>
              </div>

              <div
                className="px-3.5 py-2 rounded-xl font-bold"
                style={{
                  backgroundColor: activeTokens.soft,
                  color: activeTokens.hover,
                  fontSize: activeSubmenuSizeOption.px,
                }}
              >
                • العنصر المحدد حالياً في القائمة الفرعية
              </div>
              <div
                className="px-3.5 py-1 text-slate-600"
                style={{ fontSize: activeSubmenuSizeOption.px }}
              >
                • عنصر آخر في القائمة الفرعية
              </div>
            </div>

            {/* Simulated Clinical Invoice Row */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-700">
                <span>نموذج بيانات مريض وفاتورة</span>
                <span className="tabular-nums font-mono text-slate-500">
                  #1048
                </span>
              </div>
              <div className="p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">اسم المريض</span>
                  <span className="font-bold text-slate-900">
                    أحمد محمود عبد الرحمن
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">الخدمة الطبية</span>
                  <span className="font-semibold text-slate-800">
                    كشف استشاري باطنة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">المبلغ المدفوع</span>
                  <span
                    dir="ltr"
                    className="font-bold tabular-nums"
                    style={{ color: activeTokens.primary }}
                  >
                    EGP 760.00
                  </span>
                </div>
              </div>
            </div>

            {/* Simulated Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="flex-1 py-2.5 px-4 rounded-xl text-white text-xs font-black transition whitespace-nowrap cursor-pointer"
                style={{ backgroundColor: activeTokens.primary }}
              >
                {saving
                  ? "جاري الحفظ..."
                  : editScope === "default"
                  ? "حفظ كافتراضي للجدد"
                  : "حفظ واعتماد المظهر"}
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={saving}
                className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition whitespace-nowrap cursor-pointer"
              >
                إعادة ضبط
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
