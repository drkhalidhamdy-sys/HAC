'use client';

import { useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  Copy,
  Gift,
  Loader2,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Send,
  Sparkles,
  Stethoscope,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import type { MarketingManagerContextData } from "@/lib/ai-context";

interface AdCopyItem {
  platform: string;
  headline: string;
  body: string;
  cta: string;
  hashtags: string;
}

interface CalendarRow {
  day: string;
  format: string;
  topic: string;
  goal: string;
}

interface BudgetKpiRow {
  channel: string;
  sharePercent: number;
  expectedOutcome: string;
}

interface CampaignPlanResult {
  campaignTitle: string;
  strategySummary: string;
  targetPersona: string;
  adCopies: AdCopyItem[];
  whatsappMessage: string;
  contentCalendar: CalendarRow[];
  budgetAndKpis: BudgetKpiRow[];
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

const MARKETING_QUICK_PROMPTS = [
  "اقترح خطة عملية لزيادة حجوزات التخصصات الأقل إقبالاً بالمركز",
  "اكتب 5 أفكار فيديوهات قصيرة (ريلز) لبناء الثقة الطبية وجذب المرضى",
  "صمم حملة واتساب لاسترجاع المرضى السابقين وإعادة تنشيط المتابعات",
  "كيف نرفع عدد التقييمات الإيجابية للمركز على خرائط جوجل وفيسبوك؟",
];

export default function MarketingManagerClient({
  initialContext,
}: {
  initialContext: MarketingManagerContextData;
}) {
  const [activeTab, setActiveTab] = useState<"CAMPAIGN" | "CHAT">("CAMPAIGN");

  // Campaign Builder Form
  const [goal, setGoal] = useState("زيادة حجوزات العيادات");
  const [specialtyName, setSpecialtyName] = useState("جميع التخصصات");
  const [platform, setPlatform] = useState("فيسبوك وإنستجرام وواتساب");
  const [budget, setBudget] = useState("5000");
  const [targetAudience, setTargetAudience] = useState("");
  const [offerDetails, setOfferDetails] = useState("");

  const [loadingPlan, setLoadingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<CampaignPlanResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Strategy Chat
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const currency = initialContext.currency || "ج.م";

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // ignore clipboard restrictions silently
    }
  };

  const handleGenerateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanError(null);
    setLoadingPlan(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/ai/marketing-manager", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          mode: "CAMPAIGN_PLAN",
          goal,
          specialtyName,
          platform,
          budget: Number(budget) || 0,
          targetAudience: targetAudience.trim(),
          offerDetails: offerDetails.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPlanError(data?.error || "تعذر إنشاء خطة الحملة حالياً");
        return;
      }
      setPlanResult(data.result);
    } catch {
      setPlanError("حدث خطأ في الاتصال بمدير التسويق الذكي");
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleSendChat = async (customText?: string) => {
    const q = (customText ?? chatInput).trim();
    if (!q || loadingChat) return;

    setChatError(null);
    const nextHistory: ChatMessage[] = [...chatHistory, { role: "user", text: q }];
    setChatHistory(nextHistory);
    setChatInput("");
    setLoadingChat(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/ai/marketing-manager", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          mode: "CHAT",
          question: q,
          history: chatHistory,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChatError(data?.error || "تعذر الحصول على استشارة مدير التسويق");
        return;
      }
      setChatHistory([
        ...nextHistory,
        { role: "assistant", text: data.reply || "لم يتم إرجاع رد." },
      ]);
    } catch {
      setChatError("تعذر الاتصال بمدير التسويق حالياً");
    } finally {
      setLoadingChat(false);
    }
  };

  return (
    <div className="p-6 md:p-8 w-full min-h-screen space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#dff0fc] text-[#0284c7] flex items-center justify-center shrink-0">
            <Megaphone className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">مدير التسويق</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              تصميم الحملات الإعلانية وخطط المحتوى الأسبوعية ورسائل الواتساب بناءً على بيانات وتخصصات المركز الفعلية
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("CAMPAIGN")}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "CAMPAIGN"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Target className="w-4 h-4" />
            مصنع الحملات والمحتوى
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("CHAT")}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "CHAT"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            استشارات مدير التسويق
          </button>
        </div>
      </div>

      {/* Live Center Marketing Snapshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>قاعدة بيانات المرضى</span>
            <Users className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {initialContext.totalPatients.toLocaleString("en-US")}{" "}
            <span className="text-xs font-bold text-slate-400">مريض</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>مرضى جدد (آخر 30 يوم)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700 tabular-nums mt-2">
            {initialContext.newPatients30d.toLocaleString("en-US")}{" "}
            <span className="text-xs font-bold text-slate-400">مريض جديد</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>التخصصات والخدمات النشطة</span>
            <Stethoscope className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {initialContext.specialties.length}{" "}
            <span className="text-xs font-bold text-slate-400">
              تخصص · {initialContext.activeServicesCount} خدمة
            </span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>الباقات والعروض النشطة</span>
            <Gift className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {initialContext.activeOffers.length}{" "}
            <span className="text-xs font-bold text-slate-400">عرض متاح</span>
          </p>
        </div>
      </div>

      {/* TAB 1: CAMPAIGN BUILDER */}
      {activeTab === "CAMPAIGN" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form */}
          <form
            onSubmit={handleGenerateCampaign}
            className="lg:col-span-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4"
          >
            <h2 className="text-base font-black text-slate-900">
              إعداد الحملة التسويقية
            </h2>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                هدف الحملة
              </label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="زيادة حجوزات العيادات">زيادة حجوزات العيادات</option>
                <option value="إطلاق خدمة أو عيادة جديدة">إطلاق خدمة أو عيادة جديدة</option>
                <option value="الترويج لعرض أو باقة موسمية">الترويج لعرض أو باقة موسمية</option>
                <option value="استرجاع المرضى السابقين وإعادة الحجز">استرجاع المرضى السابقين وإعادة الحجز</option>
                <option value="بناء الثقة والوعي الطبي بالمركز">بناء الثقة والوعي الطبي بالمركز</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                التخصص المستهدف
              </label>
              <select
                value={specialtyName}
                onChange={(e) => setSpecialtyName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="جميع التخصصات">جميع تخصصات المركز</option>
                {initialContext.specialties.map((sp) => (
                  <option key={sp.id} value={sp.name}>
                    {sp.name} ({sp.doctorsCount} طبيب · {sp.invoices90d} زيارة/90 يوم)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                القنوات والمنصات
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="فيسبوك وإنستجرام وواتساب">فيسبوك وإنستجرام وواتساب</option>
                <option value="تيك توك وإنستجرام ريلز">تيك توك وإنستجرام ريلز</option>
                <option value="رسائل واتساب لمرضى المركز">رسائل واتساب لمرضى المركز</option>
                <option value="إعلانات بحث جوجل وخرائط جوجل">إعلانات بحث جوجل وخرائط جوجل</option>
                <option value="حملة شاملة على جميع القنوات">حملة شاملة على جميع القنوات</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                الميزانية الإعلانية المقترحة ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="مثال: 5000"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                الجمهور المستهدف (اختياري)
              </label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="مثال: الأمهات والأسر، أو الشباب من 20-40 سنة"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                تفاصيل العرض أو الميزة التنافسية (اختياري)
              </label>
              <textarea
                rows={3}
                value={offerDetails}
                onChange={(e) => setOfferDetails(e.target.value)}
                placeholder="مثال: خصم 20% على الكشف الأول، أو استشاريون متخصصون مع أحدث الأجهزة..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none resize-none"
              />
            </div>

            {planError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{planError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loadingPlan}
              className="w-full py-3 px-4 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
            >
              {loadingPlan ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  جاري إعداد الحملة والمحتوى الإعلاني...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  إنشاء خطة الحملة والمحتوى الإعلاني
                </>
              )}
            </button>

            {/* Quick Lead Sources Snapshot */}
            {initialContext.leadSources.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-black text-slate-500">
                  مصادر المرضى الحالية بالمركز
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {initialContext.leadSources.slice(0, 6).map((src) => (
                    <span
                      key={src.source}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold"
                    >
                      {src.source}: {src.count}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </form>

          {/* Generated Campaign Output */}
          <div className="lg:col-span-8 space-y-5">
            {planResult ? (
              <>
                {/* Strategy Summary */}
                <div className="bg-white p-6 rounded-3xl border border-[#bae6fd] shadow-xs space-y-4">
                  <div className="flex items-center gap-2 text-[#0284c7]">
                    <Sparkles className="w-5 h-5" />
                    <h2 className="text-lg font-black text-slate-900">
                      {planResult.campaignTitle}
                    </h2>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 bg-[#f0f9ff] p-4 rounded-2xl border border-[#bae6fd]">
                    {planResult.strategySummary}
                  </p>

                  {planResult.targetPersona && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700">
                      <span className="font-black text-slate-900">الجمهور المستهدف المثالي: </span>
                      {planResult.targetPersona}
                    </div>
                  )}
                </div>

                {/* Ready-to-Copy Ad Copies */}
                {planResult.adCopies?.length > 0 && (
                  <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
                    <h3 className="text-base font-black text-slate-900">
                      نماذج الإعلانات والمنشورات الجاهزة للنشر
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {planResult.adCopies.map((ad, idx) => {
                        const fullCopy = `${ad.headline}\n\n${ad.body}\n\n${ad.cta}\n\n${ad.hashtags}`;
                        const copyKey = `ad-${idx}`;
                        return (
                          <div
                            key={idx}
                            className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="px-2.5 py-0.5 rounded-lg bg-[#dff0fc] text-[#0284c7] text-[11px] font-black">
                                  {ad.platform}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(copyKey, fullCopy)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  {copiedKey === copyKey ? (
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
                              <p className="text-sm font-black text-slate-900">
                                {ad.headline}
                              </p>
                              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                                {ad.body}
                              </p>
                            </div>
                            <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                              <p className="text-xs font-black text-[#0284c7]">
                                {ad.cta}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {ad.hashtags}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Ready WhatsApp Message */}
                {planResult.whatsappMessage && (
                  <div className="bg-emerald-50/70 p-6 rounded-3xl border border-emerald-200 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                        <MessageCircle className="w-4 h-4 text-emerald-600" />
                        رسالة واتساب جاهزة للإرسال لمرضى المركز
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy("wa-msg", planResult.whatsappMessage)
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                      >
                        {copiedKey === "wa-msg" ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            تم نسخ الرسالة
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            نسخ رسالة الواتساب
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-emerald-950 leading-relaxed whitespace-pre-wrap bg-white/80 p-4 rounded-2xl border border-emerald-200/70">
                      {planResult.whatsappMessage}
                    </p>
                  </div>
                )}

                {/* 7-Day Content Calendar */}
                {planResult.contentCalendar?.length > 0 && (
                  <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="p-5 border-b border-slate-100 flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-[#0284c7]" />
                      <h3 className="text-sm font-black text-slate-900">
                        جدول المحتوى الأسبوعي المقترح
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-[11px] font-black text-slate-500 border-b border-slate-200">
                            <th className="py-3 px-4">اليوم</th>
                            <th className="py-3 px-4">نوع المحتوى</th>
                            <th className="py-3 px-4">الفكرة والموضوع</th>
                            <th className="py-3 px-4">الهدف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {planResult.contentCalendar.map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-black text-slate-900 whitespace-nowrap">
                                {row.day}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="px-2.5 py-0.5 rounded-lg bg-[#dff0fc] text-[#0284c7] font-bold">
                                  {row.format}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-slate-800 font-semibold">
                                {row.topic}
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {row.goal}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Budget & KPIs */}
                {planResult.budgetAndKpis?.length > 0 && (
                  <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
                    <h3 className="text-sm font-black text-slate-900">
                      توزيع الميزانية ومؤشرات الأداء المتوقعة
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {planResult.budgetAndKpis.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-slate-900">
                              {item.channel}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[#0284c7] text-white text-[11px] font-black font-mono">
                              {item.sharePercent}%
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            {item.expectedOutcome}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white p-12 rounded-3xl border border-dashed border-slate-300 text-center space-y-2.5">
                <Megaphone className="w-9 h-9 text-[#0284c7] mx-auto opacity-75" />
                <p className="text-sm font-black text-slate-800">
                  اختر هدف الحملة والتخصص ثم اضغط «إنشاء خطة الحملة والمحتوى الإعلاني»
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto">
                  سيقوم مدير التسويق الذكي بدراسة تخصصات المركز وعروضه الفعلية وتوليد نصوص إعلانية جاهزة للنسخ، رسالة واتساب، وجدول محتوى أسبوعي متكامل.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: INTERACTIVE MARKETING STRATEGY CHAT */}
      {activeTab === "CHAT" && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col min-h-[520px]">
          <div className="p-5 border-b border-slate-100 space-y-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                استشارات مدير التسويق الذكي
              </h2>
              <p className="text-xs text-slate-500">
                ناقش أفكار النمو وزيادة الحجوزات ورفع كفاءة الإعلانات بالاعتماد على أرقام المركز الفعلية
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {MARKETING_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loadingChat}
                  onClick={() => handleSendChat(q)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-[#dff0fc] hover:text-[#0284c7] text-slate-700 text-[11px] font-bold transition cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[420px]">
            {chatHistory.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400 font-bold">
                اختر أحد الأسئلة السريعة بالأعلى أو اكتب استشارتك التسويقية في الأسفل
              </div>
            ) : (
              chatHistory.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}
                >
                  <div
                    className={`max-w-3xl rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-[#0284c7] text-white font-semibold"
                        : "bg-slate-50 border border-slate-200 text-slate-800"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))
            )}
            {loadingChat && (
              <div className="flex justify-end">
                <div className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0284c7]" />
                  جاري إعداد الاستراتيجية التسويقية...
                </div>
              </div>
            )}
          </div>

          {chatError && (
            <div className="mx-5 mb-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{chatError}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-4 border-t border-slate-100 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="اكتب استشارتك لمدير التسويق..."
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
            />
            <button
              type="submit"
              disabled={loadingChat || !chatInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              إرسال
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
