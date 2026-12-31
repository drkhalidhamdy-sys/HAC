'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';

interface PeriodSummary {
  billed: number;
  collected: number;
  receivables: number;
  expenses: number;
  netProfit: number;
  profitMarginPct: number;
  collectionRatePct: number;
  invoicesCount: number;
  expensesCount: number;
}

interface FinancialPayload {
  centerName: string;
  currency: string;
  currentMonth: string;
  generatedAt: string;
  financial: {
    thisMonth: PeriodSummary;
    last30Days: PeriodSummary;
    last90Days: PeriodSummary;
    allTimeReceivables: number;
    totalSafeBalance: number;
    safes: { name: string; type: string; balance: number }[];
    expenseBreakdown90d: {
      category: string;
      amount: number;
      count: number;
      sharePct: number;
    }[];
    monthlyTrend: {
      month: string;
      revenue: number;
      expenses: number;
      netProfit: number;
      invoicesCount: number;
      newPatients: number;
    }[];
  };
  specialtyPerformance90d: {
    name: string;
    doctorsCount: number;
    appointmentsCount: number;
    completedCount: number;
    invoicesCount: number;
    billed: number;
    collected: number;
    sharePct: number;
  }[];
  topDoctors90d: {
    name: string;
    specialty: string;
    appointmentsCount: number;
    completedCount: number;
    invoicesCount: number;
    collected: number;
  }[];
  noShowOrCancelRate30dPct: number;
  appointments30dTotal: number;
}

interface FinancialAuditResult {
  healthScore: number;
  healthLabel: string;
  executiveSummary: string;
  strengths: string[];
  risksAndLeaks: {
    title: string;
    severity: string;
    detail: string;
    estimatedImpact: string;
  }[];
  actionPlan: {
    priority: string;
    title: string;
    steps: string;
    expectedGain: string;
  }[];
  nextMonthForecast: {
    expectedRevenue: number;
    expectedExpenses: number;
    expectedNetProfit: number;
    rationale: string;
  };
}

function fmt(n: number): string {
  return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const PERIOD_OPTIONS = [
  { id: 'THIS_MONTH', label: 'الشهر الحالي' },
  { id: '30D', label: 'آخر 30 يوم' },
  { id: '90D', label: 'آخر 90 يوم' },
] as const;

const QUICK_FINANCIAL_QUESTIONS = [
  'كيف يمكن خفض المصروفات بنسبة 15% خلال الشهر القادم؟',
  'ما هي أفضل خطة لتحصيل المديونيات المتراكمة على المرضى؟',
  'أي التخصصات تحقق أعلى عائد وأيها يحتاج مراجعة تسعير؟',
  'هل السيولة الحالية في الخزائن كافية لتغطية مصروفات الشهر القادم؟',
];

export default function FinancialAnalystPage() {
  const [payload, setPayload] = useState<FinancialPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<'THIS_MONTH' | '30D' | '90D'>('90D');
  const [audit, setAudit] = useState<FinancialAuditResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaReply, setQaReply] = useState('');
  const [qaError, setQaError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoading(false);
        return;
      }
      const res = await fetch('/api/ai/financial-analyst', { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'تعذر تحميل البيانات المالية');
      setPayload(json.data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'تعذر تحميل البيانات المالية'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) loadData();
      else setLoading(false);
    });
    return () => unsub();
  }, [loadData]);

  const runFullAudit = async () => {
    setAnalyzing(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/financial-analyst', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ mode: 'FULL_AUDIT', period }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'تعذر تشغيل التحليل المالي الذكي');
      }
      setAudit(json.analysis);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء التحليل المالي'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const askFinancialQuestion = async (rawQ: string) => {
    const q = rawQ.trim();
    if (!q || asking) return;
    setAsking(true);
    setQaError('');
    setQuestion(q);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/financial-analyst', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ mode: 'CUSTOM_QUESTION', question: q }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'تعذر الإجابة عن السؤال المالي');
      }
      setQaReply(json.reply || '');
    } catch (err: unknown) {
      setQaError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء تحليل السؤال'
      );
    } finally {
      setAsking(false);
    }
  };

  const activePeriodStats: PeriodSummary | null = payload
    ? period === 'THIS_MONTH'
      ? payload.financial.thisMonth
      : period === '30D'
        ? payload.financial.last30Days
        : payload.financial.last90Days
    : null;

  const currency = payload?.currency || 'ج.م';

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <TrendingUp className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>المحلل المالي الذكي</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            قراءة لحظية للإيرادات والمصروفات والخزائن والتخصصات مع تدقيق مالي شامل وتوقعات ذكية عبر Gemini
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/ai/copilot"
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            المساعد الذكي الشامل
          </Link>
          <button
            type="button"
            onClick={loadData}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث الأرقام
          </button>
          <button
            type="button"
            onClick={runFullAudit}
            disabled={analyzing || loading}
            className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {analyzing
                ? 'جاري التدقيق المالي بـ Gemini...'
                : 'تشغيل التحليل المالي الذكي'}
            </span>
          </button>
        </div>
      </div>

      {/* Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                period === opt.id
                  ? 'bg-[#0284c7] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {payload && (
          <span className="text-[11px] text-slate-500">
            آخر تحديث من قاعدة البيانات:{' '}
            <strong className="font-mono">
              {new Date(payload.generatedAt).toLocaleTimeString('ar-EG')}
            </strong>
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelKpiCard
          compact
          tone="sky"
          icon={Wallet}
          label="الإيرادات المحصّلة"
          value={`${fmt(activePeriodStats?.collected ?? 0)} ${currency}`}
          subtitle={`نسبة التحصيل: ${activePeriodStats?.collectionRatePct ?? 0}% (${activePeriodStats?.invoicesCount ?? 0} فاتورة)`}
        />
        <PastelKpiCard
          compact
          tone="rose"
          icon={BarChart3}
          label="إجمالي المصروفات"
          value={`${fmt(activePeriodStats?.expenses ?? 0)} ${currency}`}
          subtitle={`${activePeriodStats?.expensesCount ?? 0} سند صرف مسجل`}
        />
        <PastelKpiCard
          compact
          tone={(activePeriodStats?.netProfit ?? 0) >= 0 ? 'mint' : 'rose'}
          icon={TrendingUp}
          label="صافي الربح"
          value={`${fmt(activePeriodStats?.netProfit ?? 0)} ${currency}`}
          subtitle={`هامش الربح: ${activePeriodStats?.profitMarginPct ?? 0}%`}
        />
        <PastelKpiCard
          compact
          tone="amber"
          icon={ArrowUpRight}
          label="السيولة والمديونيات"
          value={`${fmt(payload?.financial.totalSafeBalance ?? 0)} ${currency}`}
          subtitle={`مديونيات متبقية: ${fmt(payload?.financial.allTimeReceivables ?? 0)} ${currency}`}
        />
      </div>

      {/* AI Audit Result Panel */}
      {audit && (
        <div className="bg-white rounded-2xl border border-sky-200 shadow-xs overflow-hidden space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 flex flex-col items-center justify-center">
                <span className="text-base font-black text-[#0284c7] font-mono">
                  {Math.round(audit.healthScore)}
                </span>
                <span className="text-[9px] font-bold text-slate-500">/100</span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-black text-slate-900">
                    تقرير التدقيق المالي الذكي (Gemini)
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                    {audit.healthLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {audit.executiveSummary}
                </p>
              </div>
            </div>
          </div>

          {/* Forecast Strip */}
          {audit.nextMonthForecast && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#0284c7]" />
                التوقع المالي للشهر القادم
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-white rounded-lg p-3 border border-slate-200">
                  <div className="text-slate-500">الإيراد المتوقع</div>
                  <div className="font-mono font-black text-sky-700 text-sm mt-0.5">
                    {fmt(audit.nextMonthForecast.expectedRevenue)} {currency}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-slate-200">
                  <div className="text-slate-500">المصروفات المتوقعة</div>
                  <div className="font-mono font-black text-rose-700 text-sm mt-0.5">
                    {fmt(audit.nextMonthForecast.expectedExpenses)} {currency}
                  </div>
                </div>
                <div className="bg-white rounded-lg p-3 border border-slate-200">
                  <div className="text-slate-500">صافي الربح المتوقع</div>
                  <div className="font-mono font-black text-emerald-700 text-sm mt-0.5">
                    {fmt(audit.nextMonthForecast.expectedNetProfit)} {currency}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {audit.nextMonthForecast.rationale}
              </p>
            </div>
          )}

          {/* Strengths & Risks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-emerald-200/80 bg-emerald-50/40 rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                نقاط القوة المالية
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {(audit.strengths || []).map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-emerald-600 font-bold">•</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-rose-200/80 bg-rose-50/40 rounded-xl p-4 space-y-2.5">
              <h3 className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                المخاطر وبنود الاستنزاف
              </h3>
              <div className="space-y-2.5">
                {(audit.risksAndLeaks || []).map((risk, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-lg p-3 border border-rose-100 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {risk.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          risk.severity === 'HIGH'
                            ? 'bg-rose-100 text-rose-700'
                            : risk.severity === 'MEDIUM'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {risk.severity === 'HIGH'
                          ? 'أولوية عالية'
                          : risk.severity === 'MEDIUM'
                            ? 'متوسطة'
                            : 'منخفضة'}
                      </span>
                    </div>
                    <p className="text-slate-600">{risk.detail}</p>
                    <div className="text-[11px] font-semibold text-rose-700">
                      الأثر المقدر: {risk.estimatedImpact}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Action Plan */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#0284c7]" />
              خطة العمل المقترحة لرفع الربحية
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(audit.actionPlan || []).map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {item.title}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-sky-100 text-[#0284c7] text-[10px] font-bold">
                      {item.priority === 'URGENT'
                        ? 'عاجل'
                        : item.priority === 'SHORT_TERM'
                          ? 'قريب المدى'
                          : 'استراتيجي'}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{item.steps}</p>
                  <div className="text-[11px] font-bold text-emerald-700">
                    العائد المتوقع: {item.expectedGain}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ask Financial Analyst Box */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0284c7]" />
            اسأل المحلل المالي عن أرقام المركز
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {QUICK_FINANCIAL_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => askFinancialQuestion(q)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[11px] font-semibold text-slate-700 hover:text-[#0284c7] transition cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askFinancialQuestion(question);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={asking}
            placeholder="اكتب سؤالك المالي هنا..."
            className="flex-1 border border-slate-300 focus:border-[#0284c7] rounded-xl px-4 py-2.5 text-xs sm:text-sm outline-none"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            {asking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>تحليل السؤال</span>
          </button>
        </form>

        {qaError && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{qaError}</span>
          </div>
        )}

        {qaReply && (
          <div className="p-4 rounded-xl bg-sky-50/50 border border-sky-200 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
            {qaReply}
          </div>
        )}
      </div>

      {/* Live Financial Data Tables */}
      {payload && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 6-Month Trend */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 font-bold text-sm text-slate-900">
              الأداء المالي الشهري (آخر 6 أشهر)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3 font-bold">الشهر</th>
                    <th className="p-3 font-bold">الإيراد المحصّل</th>
                    <th className="p-3 font-bold">المصروفات</th>
                    <th className="p-3 font-bold">صافي الربح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payload.financial.monthlyTrend.map((m) => (
                    <tr key={m.month} className="hover:bg-slate-50/70">
                      <td className="p-3 font-mono font-bold text-slate-800">
                        {m.month}
                      </td>
                      <td className="p-3 font-mono text-sky-700 font-semibold">
                        {fmt(m.revenue)}
                      </td>
                      <td className="p-3 font-mono text-rose-700">
                        {fmt(m.expenses)}
                      </td>
                      <td
                        className={`p-3 font-mono font-bold ${
                          m.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {fmt(m.netProfit)} {currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expense Breakdown */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 font-bold text-sm text-slate-900">
              توزيع المصروفات حسب البند (آخر 90 يوم)
            </div>
            <div className="p-5 space-y-3">
              {payload.financial.expenseBreakdown90d.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  لا توجد مصروفات مسجلة في آخر 90 يوماً.
                </p>
              ) : (
                payload.financial.expenseBreakdown90d.slice(0, 6).map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">
                        {item.category}
                      </span>
                      <span className="font-mono text-slate-700">
                        {fmt(item.amount)} {currency} ({item.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{ width: `${Math.min(100, item.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Specialty Profitability */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden lg:col-span-2">
            <div className="px-5 py-3.5 border-b border-slate-100 font-bold text-sm text-slate-900">
              إيرادات التخصصات ومساهمتها (آخر 90 يوم)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3 font-bold">التخصص</th>
                    <th className="p-3 font-bold">الأطباء</th>
                    <th className="p-3 font-bold">المواعيد</th>
                    <th className="p-3 font-bold">الفواتير</th>
                    <th className="p-3 font-bold">الإيراد المحصّل</th>
                    <th className="p-3 font-bold">الحصة %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payload.specialtyPerformance90d.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-6 text-center text-slate-400"
                      >
                        لا توجد تخصصات مسجلة بعد.
                      </td>
                    </tr>
                  ) : (
                    payload.specialtyPerformance90d.map((sp) => (
                      <tr key={sp.name} className="hover:bg-slate-50/70">
                        <td className="p-3 font-bold text-slate-900">
                          {sp.name}
                        </td>
                        <td className="p-3 font-mono">{sp.doctorsCount}</td>
                        <td className="p-3 font-mono">{sp.appointmentsCount}</td>
                        <td className="p-3 font-mono">{sp.invoicesCount}</td>
                        <td className="p-3 font-mono font-bold text-emerald-700">
                          {fmt(sp.collected)} {currency}
                        </td>
                        <td className="p-3 font-mono font-semibold text-sky-700">
                          {sp.sharePct}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}