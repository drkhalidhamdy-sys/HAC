'use client';

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BadgeDollarSign,
  Calculator,
  CheckCircle2,
  Layers,
  Loader2,
  MessageSquare,
  Package,
  Search,
  Send,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { getAuthHeaders } from "@/lib/firebase";
import type { PricerServiceRow, SmartPricerContextData } from "@/lib/ai-context";

interface PricingTierResult {
  key?: string;
  label: string;
  price: number;
  doctorShareAmount: number;
  centerNetProfit: number;
  marginPercent: number;
  rationale: string;
}

interface SingleServiceAiResult {
  summary: string;
  breakEvenPrice: number;
  tiers: PricingTierResult[];
  warnings: string[];
  recommendations: string[];
}

interface PortfolioAuditResult {
  executiveSummary: string;
  underpricedOpportunities: {
    serviceName: string;
    currentPrice: number;
    suggestedPrice: number;
    reason: string;
  }[];
  bundleIdeas: {
    bundleName: string;
    includedServices: string;
    suggestedPrice: number;
    expectedBenefit: string;
  }[];
  actionPlan: string[];
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

const PRICING_QUICK_PROMPTS = [
  "كيف أحدد نسبة الطبيب المثالية دون الإضرار بهامش ربح المركز؟",
  "اقترح استراتيجية تسعير لجذب مرضى جدد دون الدخول في حرب أسعار",
  "ما أفضل طريقة لتسعير باقات الجلسات المتعددة مع الحفاظ على الربحية؟",
  "كيف أوزع المصروفات الثابتة للمركز على أسعار الكشوفات والإجراءات؟",
];

export default function SmartPricerClient({
  initialContext,
}: {
  initialContext: SmartPricerContextData;
}) {
  const [activeTab, setActiveTab] = useState<"CALCULATOR" | "PORTFOLIO" | "CHAT">(
    "CALCULATOR"
  );

  // Calculator inputs
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [serviceName, setServiceName] = useState<string>("");
  const [specialtyName, setSpecialtyName] = useState<string>("عام");
  const [currentPrice, setCurrentPrice] = useState<string>("0");
  const [suppliesCost, setSuppliesCost] = useState<string>("50");
  const [doctorSharePct, setDoctorSharePct] = useState<string>("40");
  const [overheadCost, setOverheadCost] = useState<string>("40");
  const [targetMarginPct, setTargetMarginPct] = useState<string>("30");
  const [marketTier, setMarketTier] = useState<string>("متوسط");
  const [competitorRange, setCompetitorRange] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [demandCount90d, setDemandCount90d] = useState<number>(0);

  // AI States
  const [loadingSingle, setLoadingSingle] = useState(false);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singleResult, setSingleResult] = useState<SingleServiceAiResult | null>(null);

  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<PortfolioAuditResult | null>(null);
  const [portfolioSearch, setPortfolioSearch] = useState("");

  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const currency = initialContext.currency || "ج.م";

  const handleSelectExistingService = (svcId: string) => {
    setSelectedServiceId(svcId);
    setSingleResult(null);
    setSingleError(null);
    if (!svcId) {
      setServiceName("");
      setSpecialtyName("عام");
      setCurrentPrice("0");
      setDoctorSharePct("40");
      setDemandCount90d(0);
      return;
    }
    const found = initialContext.services.find((s) => s.id === svcId);
    if (found) {
      setServiceName(found.name);
      setSpecialtyName(found.specialtyName);
      setCurrentPrice(String(found.price));
      setDoctorSharePct(String(found.avgDoctorCommissionPct));
      setDemandCount90d(found.demandCount90d);
    }
  };

  const loadServiceIntoCalculator = (svc: PricerServiceRow) => {
    handleSelectExistingService(svc.id);
    setActiveTab("CALCULATOR");
  };

  // Real-time deterministic break-even & target price math
  const liveMath = useMemo(() => {
    const supplies = Math.max(0, Number(suppliesCost) || 0);
    const overhead = Math.max(0, Number(overheadCost) || 0);
    const docPct = Math.min(95, Math.max(0, Number(doctorSharePct) || 0));
    const marginPct = Math.min(85, Math.max(0, Number(targetMarginPct) || 0));
    const curPrice = Math.max(0, Number(currentPrice) || 0);

    const directCosts = supplies + overhead;
    const centerRevenueFraction = Math.max(0.05, 1 - docPct / 100);
    const breakEvenPrice = directCosts / centerRevenueFraction;

    const netFraction = 1 - docPct / 100 - marginPct / 100;
    const targetPrice =
      netFraction > 0.05 ? directCosts / netFraction : breakEvenPrice * 1.35;

    const roundedTarget = Math.ceil(targetPrice / 10) * 10;
    const docAmountAtTarget = (roundedTarget * docPct) / 100;
    const netProfitAtTarget = roundedTarget - docAmountAtTarget - directCosts;
    const actualMarginAtTarget =
      roundedTarget > 0 ? (netProfitAtTarget / roundedTarget) * 100 : 0;

    const currentDocAmt = (curPrice * docPct) / 100;
    const currentNetProfit = curPrice - currentDocAmt - directCosts;
    const currentMarginPct =
      curPrice > 0 ? (currentNetProfit / curPrice) * 100 : 0;

    return {
      breakEvenPrice: Number(breakEvenPrice.toFixed(2)),
      roundedTarget,
      docAmountAtTarget: Number(docAmountAtTarget.toFixed(2)),
      netProfitAtTarget: Number(netProfitAtTarget.toFixed(2)),
      actualMarginAtTarget: Number(actualMarginAtTarget.toFixed(1)),
      currentNetProfit: Number(currentNetProfit.toFixed(2)),
      currentMarginPct: Number(currentMarginPct.toFixed(1)),
      impossibleMargin: netFraction <= 0.05,
    };
  }, [suppliesCost, overheadCost, doctorSharePct, targetMarginPct, currentPrice]);

  const filteredServices = useMemo(() => {
    const q = portfolioSearch.trim().toLowerCase();
    if (!q) return initialContext.services;
    return initialContext.services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.specialtyName.toLowerCase().includes(q) ||
        (s.code || "").toLowerCase().includes(q)
    );
  }, [initialContext.services, portfolioSearch]);

  const handleAnalyzeSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleError(null);

    if (!serviceName.trim() || serviceName.trim().length < 2) {
      setSingleError("يرجى اختيار خدمة من القائمة أو كتابة اسم الخدمة الجديدة أولاً");
      return;
    }

    setLoadingSingle(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/ai/smart-pricer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          mode: "SINGLE_SERVICE",
          serviceName: serviceName.trim(),
          specialtyName: specialtyName.trim() || "عام",
          currentPrice: Number(currentPrice) || 0,
          suppliesCost: Number(suppliesCost) || 0,
          doctorSharePct: Number(doctorSharePct) || 0,
          overheadCost: Number(overheadCost) || 0,
          targetMarginPct: Number(targetMarginPct) || 30,
          marketTier,
          competitorRange: competitorRange.trim(),
          notes: notes.trim(),
          demandCount90d,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSingleError(data?.error || "تعذر تحليل التسعير حالياً");
        return;
      }
      setSingleResult(data.result);
    } catch {
      setSingleError("حدث خطأ في الاتصال بالمسعر الذكي");
    } finally {
      setLoadingSingle(false);
    }
  };

  const handleAuditPortfolio = async () => {
    setAuditError(null);
    setLoadingAudit(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/ai/smart-pricer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ mode: "PORTFOLIO_AUDIT" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuditError(data?.error || "تعذر فحص قائمة الأسعار حالياً");
        return;
      }
      setAuditResult(data.result);
    } catch {
      setAuditError("حدث خطأ في الاتصال أثناء فحص قائمة الأسعار");
    } finally {
      setLoadingAudit(false);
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
      const res = await fetch("/api/ai/smart-pricer", {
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
        setChatError(data?.error || "تعذر الحصول على رد من المسعر الذكي");
        return;
      }
      setChatHistory([
        ...nextHistory,
        { role: "assistant", text: data.reply || "لم يتم إرجاع رد." },
      ]);
    } catch {
      setChatError("تعذر الاتصال بالمسعر الذكي حالياً");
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
            <BadgeDollarSign className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">المسعر الذكي</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              حساب التسعير الأمثل للخدمات والباقات الطبية بناءً على التكلفة الفعلية ونسب الأطباء وحجم الطلب
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("CALCULATOR")}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "CALCULATOR"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Calculator className="w-4 h-4" />
            حاسبة التسعير الذكي
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("PORTFOLIO")}
            className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === "PORTFOLIO"
                ? "bg-[#0284c7] text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Layers className="w-4 h-4" />
            فحص قائمة الأسعار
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
            استشارة تسعيرية
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>الخدمات النشطة بالمركز</span>
            <Layers className="w-4 h-4 text-[#0284c7]" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {initialContext.services.length}{" "}
            <span className="text-xs font-bold text-slate-400">خدمة</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>الباقات والعروض النشطة</span>
            <Package className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-2">
            {initialContext.packages.length}{" "}
            <span className="text-xs font-bold text-slate-400">باقة / عرض</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>متوسط المصروفات التشغيلية الشهرية</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2 font-mono tabular-nums" dir="ltr">
            {initialContext.monthlyOverheadEstimate.toLocaleString("en-US")}{" "}
            <span className="text-xs font-sans text-slate-500">{currency}</span>
          </p>
        </div>
      </div>

      {/* TAB 1: CALCULATOR */}
      {activeTab === "CALCULATOR" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Form */}
          <form
            onSubmit={handleAnalyzeSingle}
            className="lg:col-span-5 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-slate-900">
                بيانات الخدمة والتكلفة
              </h2>
              <span className="text-[11px] font-bold text-[#0284c7] bg-[#dff0fc] px-2.5 py-1 rounded-lg">
                حساب فوري + تحليل ذكي
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                اختيار خدمة مسجلة بالمركز (اختياري)
              </label>
              <select
                value={selectedServiceId}
                onChange={(e) => handleSelectExistingService(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
              >
                <option value="">— تسعير خدمة أو باقة جديدة —</option>
                {initialContext.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.specialtyName}) — الحالي: {s.price} {currency}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اسم الخدمة / الباقة *
                </label>
                <input
                  type="text"
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  placeholder="مثال: كشف أسنان + أشعة بانوراما"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  التخصص الطبي
                </label>
                <input
                  type="text"
                  value={specialtyName}
                  onChange={(e) => setSpecialtyName(e.target.value)}
                  placeholder="مثال: الجلدية والليزر"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  السعر الحالي ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={currentPrice}
                  onChange={(e) => setCurrentPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تكلفة المستلزمات ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={suppliesCost}
                  onChange={(e) => setSuppliesCost(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نسبة الطبيب (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="95"
                  step="1"
                  value={doctorSharePct}
                  onChange={(e) => setDoctorSharePct(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تشغيلية ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={overheadCost}
                  onChange={(e) => setOverheadCost(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الهامش المستهدف %
                </label>
                <input
                  type="number"
                  min="5"
                  max="80"
                  step="1"
                  value={targetMarginPct}
                  onChange={(e) => setTargetMarginPct(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  شريحة السوق المستهدفة
                </label>
                <select
                  value={marketTier}
                  onChange={(e) => setMarketTier(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                >
                  <option value="اقتصادي">اقتصادي (جذب حجم حالات مرتفع)</option>
                  <option value="متوسط">متوسط (توازن السعر والقيمة)</option>
                  <option value="مميز VIP">مميز VIP (جودة وخدمة فائقة)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  أسعار المنافسين (اختياري)
                </label>
                <input
                  type="text"
                  value={competitorRange}
                  onChange={(e) => setCompetitorRange(e.target.value)}
                  placeholder="مثال: 350 - 500 ج.م"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                ملاحظات إضافية (اختياري)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: تشمل استشارة مجانية خلال أسبوع، أو تستخدم جهاز ليزر مستأجر..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#0284c7] outline-none resize-none"
              />
            </div>

            {singleError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{singleError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loadingSingle}
              className="w-full py-3 px-4 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
            >
              {loadingSingle ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  جاري تحليل التسعير بالذكاء الاصطناعي...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  تحليل واقتراح التسعير بالذكاء الاصطناعي
                </>
              )}
            </button>
          </form>

          {/* Right Panel: Instant Math + AI Recommendations */}
          <div className="lg:col-span-7 space-y-5">
            {/* Live Instant Mathematical Breakdown */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-slate-900">
                  الحساب المالي الفوري (قبل الذكاء الاصطناعي)
                </h2>
                {demandCount90d > 0 && (
                  <span className="text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg">
                    طلب آخر 90 يوم: {demandCount90d} حالة
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <p className="text-[11px] font-bold text-slate-500">نقطة التعادل</p>
                  <p className="text-lg font-black text-slate-900 mt-1 font-mono" dir="ltr">
                    {liveMath.breakEvenPrice.toLocaleString("en-US")}{" "}
                    <span className="text-[10px] font-sans text-slate-500">{currency}</span>
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#f0f9ff] border border-[#bae6fd]">
                  <p className="text-[11px] font-bold text-[#0284c7]">السعر الحسابي المقترح</p>
                  <p className="text-lg font-black text-[#0284c7] mt-1 font-mono" dir="ltr">
                    {liveMath.roundedTarget.toLocaleString("en-US")}{" "}
                    <span className="text-[10px] font-sans">{currency}</span>
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200/80">
                  <p className="text-[11px] font-bold text-emerald-700">صافي ربح المركز</p>
                  <p className="text-lg font-black text-emerald-700 mt-1 font-mono" dir="ltr">
                    {liveMath.netProfitAtTarget.toLocaleString("en-US")}{" "}
                    <span className="text-[10px] font-sans">{currency}</span>
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                  <p className="text-[11px] font-bold text-slate-500">نصيب الطبيب</p>
                  <p className="text-lg font-black text-slate-800 mt-1 font-mono" dir="ltr">
                    {liveMath.docAmountAtTarget.toLocaleString("en-US")}{" "}
                    <span className="text-[10px] font-sans text-slate-500">{currency}</span>
                  </p>
                </div>
              </div>

              {Number(currentPrice) > 0 && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                    liveMath.currentNetProfit < 0
                      ? "bg-rose-50 border-rose-200 text-rose-800"
                      : "bg-slate-50 border-slate-200 text-slate-700"
                  }`}
                >
                  <span>
                    الوضع بالسعر الحالي ({Number(currentPrice).toLocaleString("en-US")}{" "}
                    {currency}): صافي ربح المركز{" "}
                    <strong className="font-mono" dir="ltr">
                      {liveMath.currentNetProfit.toLocaleString("en-US")} {currency}
                    </strong>{" "}
                    (هامش {liveMath.currentMarginPct}%)
                  </span>
                  {liveMath.currentNetProfit < 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px]">
                      السعر الحالي أقل من التكلفة!
                    </span>
                  )}
                </div>
              )}

              {liveMath.impossibleMargin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    مجموع نسبة الطبيب + هامش الربح المستهدف مرتفع جداً (أكبر من 95%)؛ يرجى تقليل أحدهما للحصول على معادلة متوازنة.
                  </span>
                </div>
              )}
            </div>

            {/* AI Output Card */}
            {singleResult ? (
              <div className="bg-white p-6 rounded-3xl border border-[#bae6fd] shadow-xs space-y-5">
                <div className="flex items-center gap-2 text-[#0284c7]">
                  <Sparkles className="w-5 h-5" />
                  <h3 className="text-base font-black text-slate-900">
                    توصية المسعر الذكي لـ «{serviceName}»
                  </h3>
                </div>

                <p className="text-xs leading-relaxed text-slate-700 bg-slate-50 p-4 rounded-2xl border border-slate-200/70">
                  {singleResult.summary}
                </p>

                {/* 3 Pricing Tiers */}
                {Array.isArray(singleResult.tiers) && singleResult.tiers.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {singleResult.tiers.map((tier, idx) => {
                      const isOptimal = idx === 1;
                      return (
                        <div
                          key={`${tier.label}-${idx}`}
                          className={`p-4 rounded-2xl border space-y-2 ${
                            isOptimal
                              ? "bg-[#f0f9ff] border-[#0284c7] ring-1 ring-[#0284c7]/20"
                              : "bg-white border-slate-200"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-900">
                              {tier.label}
                            </span>
                            {isOptimal && (
                              <span className="px-2 py-0.5 rounded-md bg-[#0284c7] text-white text-[10px] font-bold">
                                موصى به
                              </span>
                            )}
                          </div>
                          <p className="text-2xl font-black text-[#0284c7] font-mono" dir="ltr">
                            {Number(tier.price || 0).toLocaleString("en-US")}{" "}
                            <span className="text-xs font-sans text-slate-500">
                              {currency}
                            </span>
                          </p>
                          <div className="text-[11px] font-bold text-slate-600 space-y-0.5 pt-1 border-t border-slate-200/70">
                            <p>
                              صافي المركز:{" "}
                              <span className="text-emerald-700 font-mono">
                                {Number(tier.centerNetProfit || 0).toLocaleString("en-US")}{" "}
                                {currency}
                              </span>{" "}
                              ({tier.marginPercent}%)
                            </p>
                            <p>
                              نصيب الطبيب:{" "}
                              <span className="font-mono">
                                {Number(tier.doctorShareAmount || 0).toLocaleString("en-US")}{" "}
                                {currency}
                              </span>
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                            {tier.rationale}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Warnings & Recommendations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Array.isArray(singleResult.warnings) &&
                    singleResult.warnings.length > 0 && (
                      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                        <h4 className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          تنبيهات التكلفة والهامش
                        </h4>
                        <ul className="space-y-1.5 text-xs text-amber-950 list-disc pr-4">
                          {singleResult.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {Array.isArray(singleResult.recommendations) &&
                    singleResult.recommendations.length > 0 && (
                      <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-2">
                        <h4 className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          توصيات لرفع الربحية
                        </h4>
                        <ul className="space-y-1.5 text-xs text-emerald-950 list-disc pr-4">
                          {singleResult.recommendations.map((rec, i) => (
                            <li key={i}>{rec}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>
              </div>
            ) : (
              <div className="bg-white p-10 rounded-3xl border border-dashed border-slate-300 text-center space-y-2">
                <Sparkles className="w-8 h-8 text-[#0284c7] mx-auto opacity-75" />
                <p className="text-sm font-black text-slate-700">
                  أدخل بيانات الخدمة واضغط «تحليل واقتراح التسعير بالذكاء الاصطناعي»
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  سيقوم المسعر الذكي بمقارنة التكلفة ونسبة الطبيب والطلب الفعلي في المركز ليقترح 3 فئات تسعير متوازنة وتوصيات لزيادة صافي الربح.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PORTFOLIO AUDIT */}
      {activeTab === "PORTFOLIO" && (
        <div className="space-y-5">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-black text-slate-900">
                فحص شامل لقائمة أسعار المركز
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                تحليل ذكي للخدمات الأعلى طلباً، اكتشاف الأسعار المنخفضة، واقتراح باقات علاجية ترفع متوسط الفاتورة
              </p>
            </div>
            <button
              type="button"
              onClick={handleAuditPortfolio}
              disabled={loadingAudit}
              className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-60 text-white text-xs font-black flex items-center gap-2 transition cursor-pointer"
            >
              {loadingAudit ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  جاري فحص القائمة...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  فحص قائمة الأسعار بالذكاء الاصطناعي
                </>
              )}
            </button>
          </div>

          {auditError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{auditError}</span>
            </div>
          )}

          {auditResult && (
            <div className="bg-white p-6 rounded-3xl border border-[#bae6fd] shadow-xs space-y-5">
              <p className="text-xs leading-relaxed text-slate-800 bg-[#f0f9ff] p-4 rounded-2xl border border-[#bae6fd]">
                {auditResult.executiveSummary}
              </p>

              {auditResult.underpricedOpportunities?.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-black text-slate-900">
                    فرص تعديل الأسعار المقترحة
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {auditResult.underpricedOpportunities.map((op, i) => (
                      <div
                        key={i}
                        className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2"
                      >
                        <p className="text-xs font-black text-slate-900">
                          {op.serviceName}
                        </p>
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="text-slate-500 line-through">
                            {op.currentPrice} {currency}
                          </span>
                          <span className="text-[#0284c7] font-black">
                            ← {op.suggestedPrice} {currency}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {op.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {auditResult.bundleIdeas?.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-black text-slate-900">
                    أفكار باقات ذكية لزيادة متوسط الفاتورة
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {auditResult.bundleIdeas.map((b, i) => (
                      <div
                        key={i}
                        className="p-4 rounded-2xl border border-teal-200 bg-teal-50/50 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-black text-teal-900">
                            {b.bundleName}
                          </p>
                          <span className="px-2.5 py-0.5 rounded-lg bg-teal-600 text-white text-xs font-black font-mono">
                            {b.suggestedPrice} {currency}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-700">
                          مكونات الباقة: {b.includedServices}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {b.expectedBenefit}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {auditResult.actionPlan?.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <h3 className="text-xs font-black text-slate-900">
                    خطة التنفيذ المقترحة
                  </h3>
                  <ol className="list-decimal pr-5 space-y-1 text-xs text-slate-700">
                    {auditResult.actionPlan.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* Live Services Table */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-black text-slate-900">
                قائمة الخدمات الحالية ({filteredServices.length})
              </h3>
              <div className="relative min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={portfolioSearch}
                  onChange={(e) => setPortfolioSearch(e.target.value)}
                  placeholder="بحث باسم الخدمة أو التخصص..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:bg-white focus:border-[#0284c7] outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-black text-slate-500 border-b border-slate-200">
                    <th className="py-3 px-4">الخدمة</th>
                    <th className="py-3 px-4">التخصص</th>
                    <th className="py-3 px-4">السعر الحالي</th>
                    <th className="py-3 px-4">متوسط نسبة الطبيب</th>
                    <th className="py-3 px-4">طلب آخر 90 يوم</th>
                    <th className="py-3 px-4 text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredServices.slice(0, 80).map((svc) => (
                    <tr key={svc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {svc.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {svc.specialtyName}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-800" dir="ltr">
                        {svc.price.toLocaleString("en-US")} {currency}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#0284c7]">
                        {svc.avgDoctorCommissionPct}%
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-600">
                        {svc.demandCount90d} حالة
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => loadServiceIntoCalculator(svc)}
                          className="px-3 py-1.5 rounded-lg bg-[#dff0fc] hover:bg-[#cde7fa] text-[#0284c7] text-[11px] font-black transition cursor-pointer"
                        >
                          تحليل السعر
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredServices.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-400 font-bold"
                      >
                        لا توجد خدمات مطابقة للبحث
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: INTERACTIVE PRICING CHAT */}
      {activeTab === "CHAT" && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col min-h-[520px]">
          <div className="p-5 border-b border-slate-100 space-y-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                استشارة المسعر الذكي
              </h2>
              <p className="text-xs text-slate-500">
                اسأل عن أي قرار تسعيري أو باقة أو نسبة طبيب بالاعتماد على بيانات المركز الحقيقية
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRICING_QUICK_PROMPTS.map((q) => (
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
                ابدأ بسؤال من الاختصارات بالأعلى أو اكتب استفسارك التسعيري في الأسفل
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
                  جاري صياغة التوصية التسعيرية...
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
              placeholder="اكتب سؤالك للمسعر الذكي..."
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
