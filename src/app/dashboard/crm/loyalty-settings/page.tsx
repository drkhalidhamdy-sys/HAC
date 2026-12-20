"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calculator,
  CheckCircle2,
  Crown,
  Gift,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { getAuthHeaders, onAnyAuthStateChanged } from "@/lib/firebase";
import { formatEGP } from "@/lib/safes";
import {
  calculateRedeemValueEgp,
  computeAutoPoints,
  computeLoyaltyTier,
  DEFAULT_LOYALTY_SETTINGS,
  type LoyaltySettings,
} from "@/lib/loyalty-settings";

interface LoyaltyStats {
  totalPatients: number;
  activeMembersCount: number;
  totalAvailablePoints: number;
  totalRedeemedPoints: number;
  transactionsCount: number;
  goldCount: number;
  platinumCount: number;
}

export default function LoyaltySettingsPage() {
  const [settings, setSettings] = useState<LoyaltySettings>(
    DEFAULT_LOYALTY_SETTINGS
  );
  const [stats, setStats] = useState<LoyaltyStats>({
    totalPatients: 0,
    activeMembersCount: 0,
    totalAvailablePoints: 0,
    totalRedeemedPoints: 0,
    transactionsCount: 0,
    goldCount: 0,
    platinumCount: 0,
  });
  const [canEdit, setCanEdit] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Live preview simulator state
  const [sampleInvoiceAmount, setSampleInvoiceAmount] =
    useState<string>("1000");

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch("/api/crm/loyalty-settings", { headers });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر تحميل إعدادات نقاط الولاء",
        });
        return;
      }
      if (data?.settings) {
        setSettings(data.settings);
      }
      if (data?.stats) {
        setStats(data.stats);
      }
      if (typeof data?.canEdit === "boolean") {
        setCanEdit(data.canEdit);
      }
    } catch {
      setFeedback({
        type: "error",
        text: "حدث خطأ أثناء تحميل إعدادات نقاط الولاء",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAnyAuthStateChanged((user) => {
      if (user && active) {
        void loadSettings();
      } else if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadSettings]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEdit) return;

    if (settings.platinumThreshold <= settings.goldThreshold) {
      setFeedback({
        type: "error",
        text: "يجب أن يكون حد الفئة البلاتينية (VIP) أكبر من حد الفئة الذهبية",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/crm/loyalty-settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "تعذر حفظ إعدادات نقاط الولاء",
        });
        return;
      }
      if (data?.settings) {
        setSettings(data.settings);
      }
      setFeedback({
        type: "success",
        text: "تم حفظ قواعد وإعدادات نقاط الولاء وتطبيقها على النظام بنجاح",
      });
      void loadSettings();
    } catch {
      setFeedback({
        type: "error",
        text: "تعذر الاتصال بالخادم لحفظ الإعدادات",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setSettings({ ...DEFAULT_LOYALTY_SETTINGS });
    setFeedback(null);
  };

  const simulation = useMemo(() => {
    const amount = Math.max(0, Number(sampleInvoiceAmount) || 0);
    const earnedPoints = computeAutoPoints(amount, settings);
    const redeemValue = calculateRedeemValueEgp(earnedPoints, settings);
    const maxDiscountAmount = Number(
      ((amount * settings.maxDiscountPercent) / 100).toFixed(2)
    );
    const effectiveCashbackPct =
      amount > 0 ? Number(((redeemValue / amount) * 100).toFixed(1)) : 0;
    const sampleTier = computeLoyaltyTier(earnedPoints, settings);

    return {
      amount,
      earnedPoints,
      redeemValue,
      maxDiscountAmount,
      effectiveCashbackPct,
      sampleTier,
    };
  }, [sampleInvoiceAmount, settings]);

  return (
    <div
      className="p-4 sm:p-6 md:p-8 w-full min-h-screen bg-[#f8fafc] space-y-6"
      dir="rtl"
    >
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl md:text-2xl font-black text-slate-900 truncate">
              إدارة وإعدادات نقاط الولاء
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
              <span>
                الحالة: {settings.enabled ? "مفعّل" : "متوقف مؤقتاً"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                1 نقطة لكل {settings.egpPerPoint} ج.م
              </span>
              <span aria-hidden="true">·</span>
              <span>
                قيمة النقطة: {settings.pointValueEgp} ج.م
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/dashboard/patients/loyalty"
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <span>أرصدة وحركات المرضى</span>
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          </Link>

          {canEdit && (
            <button
              type="button"
              disabled={loading || saving}
              onClick={() => handleSave()}
              className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Save className="w-4 h-4 shrink-0" />
              )}
              <span>{saving ? "جاري الحفظ..." : "حفظ الإعدادات"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-bold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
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
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Program KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              إجمالي النقاط المتاحة
            </span>
            <span className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900 font-mono tabular-nums">
            {loading ? "—" : stats.totalAvailablePoints.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            قيمة مكافئة:{" "}
            {loading
              ? "—"
              : formatEGP(
                  calculateRedeemValueEgp(stats.totalAvailablePoints, settings)
                )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              المرضى ذوو الرصيد النشط
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900 font-mono tabular-nums">
            {loading ? "—" : stats.activeMembersCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            من أصل {loading ? "—" : stats.totalPatients.toLocaleString()} مريض
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              النقاط المستبدلة
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Gift className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-amber-700 font-mono tabular-nums">
            {loading ? "—" : stats.totalRedeemedPoints.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            إجمالي الحركات: {loading ? "—" : stats.transactionsCount}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              فئات الولاء المميزة
            </span>
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Crown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-indigo-700 font-mono tabular-nums">
            {loading ? "—" : stats.platinumCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            بلاتيني VIP · {loading ? "—" : stats.goldCount} ذهبي
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 space-y-4 animate-pulse">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-12 bg-slate-100 rounded-xl" />
            <div className="h-12 bg-slate-100 rounded-xl" />
            <div className="h-12 bg-slate-100 rounded-xl" />
            <div className="h-12 bg-slate-100 rounded-xl" />
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Main Rules Column (2 cols) */}
            <div className="lg:col-span-2 space-y-6">
              {/* Program Activation & Earning/Redeem Rules */}
              <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-base font-black text-slate-900">
                      قواعد اكتساب واستبدال النقاط
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      تُطبّق هذه القواعد تلقائياً على حسابات نقاط الولاء في ملفات المرضى والفواتير
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                      settings.enabled
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-100 border-slate-200 text-slate-600"
                    }`}
                  >
                    {settings.enabled
                      ? "البرنامج مفعّل (انقر للإيقاف)"
                      : "البرنامج متوقف (انقر للتفعيل)"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      قيمة المدفوعات لكل نقطة واحدة (ج.م)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="10000"
                      step="0.5"
                      disabled={!canEdit}
                      value={settings.egpPerPoint}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          egpPerPoint: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      مثال: 10 يعني يحصل المريض على 1 نقطة مقابل كل 10 ج.م مدفوعة
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      قيمة النقطة الواحدة عند الاستبدال (ج.م)
                    </label>
                    <input
                      type="number"
                      min="0.05"
                      max="1000"
                      step="0.05"
                      disabled={!canEdit}
                      value={settings.pointValueEgp}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          pointValueEgp: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      مثال: 1 يعني كل 100 نقطة تساوي خصم 100 ج.م
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      الحد الأدنى للاستبدال (نقطة)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100000"
                      step="1"
                      disabled={!canEdit}
                      value={settings.minRedeemPoints}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          minRedeemPoints: Math.round(Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      أقل عدد نقاط يمكن للمريض استبداله في المرة الواحدة
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      أقصى نسبة خصم بالنقاط من الفاتورة (%)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      step="1"
                      disabled={!canEdit}
                      value={settings.maxDiscountPercent}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          maxDiscountPercent: Math.round(
                            Number(e.target.value) || 0
                          ),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      سقف الخصم المسموح بتغطيته من رصيد النقاط
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      مدة صلاحية النقاط (بالأيام)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="3650"
                      step="1"
                      disabled={!canEdit}
                      value={settings.expiryDays}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          expiryDays: Math.round(Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      أدخل 0 إذا كانت النقاط صالحة مدى الحياة دون انتهاء
                    </p>
                  </div>
                </div>
              </section>

              {/* Bonus Rules & Membership Tiers */}
              <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                <div className="pb-4 border-b border-slate-100">
                  <h2 className="text-base font-black text-slate-900">
                    المكافآت وفئات عضوية المرضى
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    حدد نقاط المكافآت المقترحة وحدود الترقية التلقائية بين فئات الولاء
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      نقاط ترحيبية للمريض الجديد
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="50000"
                      step="1"
                      disabled={!canEdit}
                      value={settings.welcomeBonusPoints}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          welcomeBonusPoints: Math.round(
                            Number(e.target.value) || 0
                          ),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      مكافأة ترشيح مريض جديد (نقطة)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="50000"
                      step="1"
                      disabled={!canEdit}
                      value={settings.referralBonusPoints}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          referralBonusPoints: Math.round(
                            Number(e.target.value) || 0
                          ),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      حد الفئة الذهبية (نقطة فأكثر)
                    </label>
                    <input
                      type="number"
                      min="10"
                      max="100000"
                      step="10"
                      disabled={!canEdit}
                      value={settings.goldThreshold}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          goldThreshold: Math.round(Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      حد الفئة البلاتينية VIP (نقطة فأكثر)
                    </label>
                    <input
                      type="number"
                      min="20"
                      max="500000"
                      step="10"
                      disabled={!canEdit}
                      value={settings.platinumThreshold}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          platinumThreshold: Math.round(
                            Number(e.target.value) || 0
                          ),
                        }))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7] disabled:bg-slate-50"
                    />
                  </div>
                </div>

                {/* Tier Summary Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs font-black text-slate-700">
                      فضي / أساسي
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      0 – {Math.max(0, settings.goldThreshold - 1)} نقطة
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                    <div className="text-xs font-black text-amber-800">
                      ذهبي
                    </div>
                    <div className="text-xs text-amber-700 mt-1 font-mono tabular-nums">
                      {settings.goldThreshold} –{" "}
                      {Math.max(
                        settings.goldThreshold,
                        settings.platinumThreshold - 1
                      )}{" "}
                      نقطة
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                    <div className="text-xs font-black text-indigo-800">
                      بلاتيني (VIP)
                    </div>
                    <div className="text-xs text-indigo-700 mt-1 font-mono tabular-nums">
                      {settings.platinumThreshold} نقطة فأكثر
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleResetDefaults}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>استعادة القيم الافتراضية</span>
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold flex items-center gap-2 transition whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {saving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{saving ? "جاري الحفظ..." : "حفظ الإعدادات"}</span>
                    </button>
                  </div>
                )}
              </section>
            </div>

            {/* Live Preview Calculator Sidebar */}
            <aside className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-slate-900">
                    محاكاة احتساب النقاط
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    اختبر الإعدادات قبل الحفظ
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  قيمة فاتورة تجريبية (ج.م)
                </label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={sampleInvoiceAmount}
                  onChange={(e) => setSampleInvoiceAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white text-sm font-mono tabular-nums text-slate-900 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">
                    النقاط المكتسبة
                  </span>
                  <span className="font-mono tabular-nums font-black text-[#0284c7]">
                    {simulation.earnedPoints.toLocaleString()} نقطة
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">
                    قيمة الاستبدال المكافئة
                  </span>
                  <span className="font-mono tabular-nums font-black text-emerald-700">
                    {formatEGP(simulation.redeemValue)}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">
                    نسبة الاسترداد الفعلي
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {simulation.effectiveCashbackPct}%
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">
                    أقصى خصم مسموح بالنقاط
                  </span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {formatEGP(simulation.maxDiscountAmount)}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">
                    الفئة الناتجة
                  </span>
                  <span className="font-bold text-slate-900">
                    {simulation.sampleTier === "PLATINUM"
                      ? "بلاتيني (VIP)"
                      : simulation.sampleTier === "GOLD"
                      ? "ذهبي"
                      : "فضي / أساسي"}
                  </span>
                </div>
              </div>

              <div className="pt-1">
                <Link
                  href="/dashboard/patients/loyalty"
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
                >
                  <span>إدارة أرصدة واستبدال نقاط المرضى</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </Link>
              </div>
            </aside>
          </div>
        </form>
      )}
    </div>
  );
}
