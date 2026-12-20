"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  LayoutGrid,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { PastelKpiCard } from "@/components/PastelReportKit";
import WorkspaceCardsCustomizer, {
  WORKSPACE_CARD_ICONS,
} from "@/components/WorkspaceCardsCustomizer";
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  WORKSPACE_CARD_MAP,
  WORKSPACE_PRESET_BUNDLES,
  type WorkspaceCardRuntimeData,
} from "@/lib/workspace-cards";

export default function LiveCardsSettingsPage() {
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [allowedCardIds, setAllowedCardIds] = useState<string[]>(
    DEFAULT_WORKSPACE_CARD_IDS
  );
  const [cardsData, setCardsData] = useState<
    Record<string, WorkspaceCardRuntimeData>
  >({});
  const [cardsMonth, setCardsMonth] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [customizerOpen, setCustomizerOpen] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchCards = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/workspace/cards", { headers });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data?.selectedCardIds)) {
          setSelectedCardIds(data.selectedCardIds);
        }
        if (Array.isArray(data?.allowedCardIds)) {
          setAllowedCardIds(data.allowedCardIds);
        }
        if (data?.cardsData && typeof data.cardsData === "object") {
          setCardsData(data.cardsData);
        }
        if (typeof data?.month === "string") {
          setCardsMonth(data.month);
        }
      } else {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحميل بيانات البطاقات الحية",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء تحميل البطاقات الحية",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        fetchCards();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [fetchCards]);

  const allowedSet = useMemo(() => new Set(allowedCardIds), [allowedCardIds]);
  const selectedSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds]);

  const handleSaveCards = async (nextIds: string[]) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/workspace/cards", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ cardIds: nextIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ إعدادات البطاقات الحية",
        });
        return;
      }
      setSelectedCardIds(
        Array.isArray(data?.selectedCardIds) ? data.selectedCardIds : nextIds
      );
      setCustomizerOpen(false);
      setFeedback({
        type: "success",
        text: "تم حفظ إعدادات البطاقات الحية وتحديث مساحتي بنجاح",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء حفظ إعدادات البطاقات الحية",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPreset = (presetCardIds: string[]) => {
    const filtered = presetCardIds.filter((id) => allowedSet.has(id));
    void handleSaveCards(filtered);
  };

  const handleResetDefault = () => {
    const defaults = DEFAULT_WORKSPACE_CARD_IDS.filter((id) =>
      allowedSet.has(id)
    );
    void handleSaveCards(defaults);
  };

  return (
    <div
      className="p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6"
      dir="rtl"
    >
      {/* Page Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl md:text-2xl font-black text-slate-900 truncate">
              إدارة البطاقات الحية
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
              <span>المفعّلة حالياً: {selectedCardIds.length} بطاقة</span>
              <span aria-hidden="true">·</span>
              <span>المتاحة: {allowedCardIds.length} بطاقة</span>
              {cardsMonth && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold">{cardsMonth}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loading || saving}
            onClick={() => setCustomizerOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>إضافة أو إزالة بطاقات من أقسام النظام</span>
          </button>

          <Link
            href="/dashboard/workspace"
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <span>الانتقال إلى مساحتي</span>
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>
      </div>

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
            aria-label="إغلاق التنبيه"
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Live Cards Preview */}
      <section
        className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 space-y-4"
        aria-label="البطاقات الحية المفعّلة حالياً"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 text-sm font-black text-slate-900">
            <span>البطاقات الحية المفعّلة في مساحتي</span>
            <span className="text-xs font-mono tabular-nums font-bold text-slate-500">
              ({selectedCardIds.length})
            </span>
          </div>

          <button
            type="button"
            disabled={loading || saving}
            onClick={handleResetDefault}
            className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>استعادة الافتراضي</span>
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-[88px] rounded-2xl bg-slate-50 border border-slate-200/80 p-4 animate-pulse space-y-2.5"
              >
                <div className="h-3 w-20 bg-slate-200/80 rounded" />
                <div className="h-6 w-28 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : selectedCardIds.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <div className="text-sm font-bold text-slate-800">
              لا توجد بطاقات حية مفعّلة حالياً في مساحتي
            </div>
            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>إضافة أو إزالة بطاقات من أقسام النظام</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {selectedCardIds.map((id) => {
              const def = WORKSPACE_CARD_MAP.get(id);
              if (!def) return null;
              const live = cardsData[id];
              const Icon = WORKSPACE_CARD_ICONS[def.icon];
              return (
                <Link
                  key={id}
                  href={def.href}
                  className="block group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] rounded-2xl"
                >
                  <PastelKpiCard
                    label={def.title}
                    value={live?.value ?? "—"}
                    tone={def.tone}
                    icon={Icon}
                    dir={live?.dir || "rtl"}
                    compact
                    className="h-full group-hover:-translate-y-0.5 transition-transform duration-150"
                  />
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Preset Bundles */}
      <section
        className="bg-white rounded-2xl border border-slate-200 p-5 md:p-6 space-y-4"
        aria-label="باقات البطاقات الحية الجاهزة"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h2 className="text-sm font-black text-slate-900">
            باقات جاهزة للبطاقات الحية
          </h2>
          <span className="text-xs text-slate-500">
            تطبيق سريع بنقرة واحدة
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {WORKSPACE_PRESET_BUNDLES.map((preset) => {
            const validIds = preset.cardIds.filter((id) => allowedSet.has(id));
            const isActive =
              validIds.length === selectedCardIds.length &&
              validIds.every((id) => selectedSet.has(id));

            return (
              <button
                key={preset.id}
                type="button"
                disabled={loading || saving}
                onClick={() => handleApplyPreset(preset.cardIds)}
                className={`text-right p-4 rounded-xl border transition cursor-pointer disabled:opacity-60 flex items-center justify-between gap-3 ${
                  isActive
                    ? "bg-sky-50/70 border-[#0284c7]"
                    : "bg-slate-50/50 border-slate-200 hover:bg-white hover:border-slate-300"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-900 truncate">
                    {preset.label}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                    {validIds.length} بطاقات
                  </div>
                </div>

                {isActive && (
                  <span className="w-6 h-6 rounded-lg bg-[#0284c7] text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Full 16-Section Cards Customizer Modal */}
      {customizerOpen && (
        <WorkspaceCardsCustomizer
          open={customizerOpen}
          initialSelectedIds={selectedCardIds}
          allowedCardIds={allowedCardIds}
          cardsData={cardsData}
          saving={saving}
          onClose={() => setCustomizerOpen(false)}
          onSave={handleSaveCards}
        />
      )}
    </div>
  );
}
