'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Database,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  Package,
} from 'lucide-react';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import { PastelKpiCard } from '@/components/PastelReportKit';

interface CopilotSnapshot {
  centerName: string;
  currency: string;
  currentMonth: string;
  generatedAt: string;
  monthCollected: number;
  monthExpenses: number;
  monthNetProfit: number;
  monthProfitMarginPct: number;
  totalSafeBalance: number;
  allTimeReceivables: number;
  totalPatients: number;
  newPatientsThisMonth: number;
  appointmentsTodayTotal: number;
  appointments30dTotal: number;
  lowStockAlerts: number;
  openEquipmentTickets: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

const FOCUS_AREAS = [
  { id: 'ALL', label: 'شامل لكل المركز' },
  { id: 'FINANCE', label: 'المالية والأرباح' },
  { id: 'OPERATIONS', label: 'العيادات والأطباء' },
  { id: 'MARKETING', label: 'التسويق ومصادر المرضى' },
  { id: 'INVENTORY_HR', label: 'المخزون والأجهزة والموظفون' },
] as const;

const SUGGESTED_PROMPTS = [
  'لخّص أداء المركز المالي والتشغيلي هذا الشهر بالأرقام وأهم 3 أولويات اليوم.',
  'ما هي أكثر بنود المصروفات استنزافاً وكيف نرفع هامش الربح؟',
  'أي التخصصات والأطباء الأعلى إيراداً، وأيها يحتاج تنشيطاً تسويقياً؟',
  'حلل مصادر وصول المرضى الحالية واقترح خطة عملية لزيادة الحجوزات.',
  'ما وضع المديونيات المتبقية ونواقص المخزون وتذاكر الأعطال الحالية؟',
  'صغ رسالة واتساب احترافية ومختصرة لمتابعة المرضى وتذكيرهم بالكشف الدوري.',
];

function formatNum(n: number): string {
  return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export default function AiCopilotPage() {
  const [snapshot, setSnapshot] = useState<CopilotSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(true);
  const [focusArea, setFocusArea] = useState<string>('ALL');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'مرحباً بك في المساعد الذكي المتصل مباشرة بقاعدة بيانات المركز! يمكنك سؤالي عن الإيرادات والمصروفات، أداء العيادات والأطباء، مصادر وصول المرضى، نواقص المخزون، أو طلب صياغة تقارير ورسائل إدارية وطبية بناءً على أرقامك الفعلية.',
      timestamp: '',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoadingSnapshot(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setLoadingSnapshot(false);
        return;
      }
      const res = await fetch('/api/ai/copilot', { headers });
      const data = await res.json();
      if (res.ok && data?.context) {
        setSnapshot(data.context);
      }
    } catch {
      // silent refresh failure handled by retry
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) loadSnapshot();
      else setLoadingSnapshot(false);
    });
    return () => unsub();
  }, [loadSnapshot]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || sending) return;

    setError('');
    setPrompt('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const historyPayload = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/copilot', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question: q,
          focusArea,
          history: historyPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error || 'تعذر الحصول على رد من المساعد الذكي حالياً'
        );
      }

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'حدث خطأ أثناء الاتصال بالمساعد الذكي'
      );
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(prompt);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleClearChat = () => {
    setError('');
    setMessages((prev) => prev.slice(0, 1));
  };

  const currency = snapshot?.currency || 'ج.م';

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-[#0284c7] shrink-0" />
            <span>المساعد الذكي للمركز الطبي</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            متصل لحظياً ببيانات {snapshot?.centerName || 'المركز'} في قاعدة البيانات لتحليل الأداء والإجابة على استفسارات الإدارة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/ai/financial-analyst"
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            المحلل المالي الذكي
          </Link>
          <button
            type="button"
            onClick={loadSnapshot}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingSnapshot ? 'animate-spin' : ''}`}
            />
            تحديث البيانات الحية
          </button>
        </div>
      </div>

      {/* Live Snapshot Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelKpiCard
          compact
          tone="sky"
          icon={Wallet}
          label={`إيراد الشهر (${snapshot?.currentMonth || 'الحالي'})`}
          value={`${formatNum(snapshot?.monthCollected ?? 0)} ${currency}`}
          subtitle={`السيولة بالخزائن: ${formatNum(snapshot?.totalSafeBalance ?? 0)} ${currency}`}
        />
        <PastelKpiCard
          compact
          tone={
            (snapshot?.monthNetProfit ?? 0) >= 0 ? 'mint' : 'rose'
          }
          icon={TrendingUp}
          label="صافي ربح الشهر"
          value={`${formatNum(snapshot?.monthNetProfit ?? 0)} ${currency}`}
          subtitle={`المصروفات: ${formatNum(snapshot?.monthExpenses ?? 0)} ${currency} (${snapshot?.monthProfitMarginPct ?? 0}%)`}
        />
        <PastelKpiCard
          compact
          tone="slate"
          icon={Users}
          label="قاعدة المرضى والمواعيد"
          value={snapshot?.totalPatients ?? 0}
          subtitle={`مواعيد اليوم: ${snapshot?.appointmentsTodayTotal ?? 0} · جدد هذا الشهر: ${snapshot?.newPatientsThisMonth ?? 0}`}
        />
        <PastelKpiCard
          compact
          tone={
            (snapshot?.lowStockAlerts ?? 0) > 0 ||
            (snapshot?.openEquipmentTickets ?? 0) > 0
              ? 'amber'
              : 'mint'
          }
          icon={Package}
          label="تنبيهات التشغيل والمديونيات"
          value={`${snapshot?.lowStockAlerts ?? 0} نواقص`}
          subtitle={`مديونيات: ${formatNum(snapshot?.allTimeReceivables ?? 0)} ${currency} · أعطال: ${snapshot?.openEquipmentTickets ?? 0}`}
        />
      </div>

      {/* Main Chat Container */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {/* Focus Area Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 ml-1">
              <Database className="w-3.5 h-3.5 text-[#0284c7]" />
              نطاق التحليل:
            </span>
            {FOCUS_AREAS.map((area) => (
              <button
                key={area.id}
                type="button"
                onClick={() => setFocusArea(area.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  focusArea === area.id
                    ? 'bg-[#0284c7] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {area.label}
              </button>
            ))}
          </div>

          {messages.length > 1 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              محادثة جديدة
            </button>
          )}
        </div>

        {/* Messages Area */}
        <div className="p-5 space-y-4 min-h-[340px] max-h-[520px] overflow-y-auto bg-slate-50/40">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#0284c7] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-4 mb-1.5">
                  <span
                    className={`text-[11px] font-bold flex items-center gap-1 ${
                      m.role === 'user' ? 'text-sky-100' : 'text-[#0284c7]'
                    }`}
                  >
                    {m.role === 'assistant' && <Bot className="w-3.5 h-3.5" />}
                    {m.role === 'user' ? 'أنت' : 'المساعد الذكي (Gemini)'}
                  </span>
                  <div className="flex items-center gap-2">
                    {m.timestamp && (
                      <span
                        className={`text-[10px] ${
                          m.role === 'user' ? 'text-sky-100/80' : 'text-slate-400'
                        }`}
                      >
                        {m.timestamp}
                      </span>
                    )}
                    {m.role === 'assistant' && m.id !== 'welcome' && (
                      <button
                        type="button"
                        onClick={() => handleCopy(m.id, m.text)}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="نسخ الرد"
                      >
                        {copiedId === m.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <div>{m.text}</div>
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex justify-end">
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2 shadow-2xs">
                <Loader2 className="w-4 h-4 text-[#0284c7] animate-spin" />
                <span>جاري قراءة بيانات المركز وتحليلها عبر Gemini...</span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mx-5 mt-3 flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Quick Prompts */}
        <div className="px-5 pt-3.5 pb-2 border-t border-slate-100 bg-white">
          <div className="text-[11px] font-bold text-slate-500 mb-2">
            أسئلة سريعة مبنية على بيانات مركزك:
          </div>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_PROMPTS.map((item) => (
              <button
                key={item}
                type="button"
                disabled={sending}
                onClick={() => sendQuestion(item)}
                className="text-right px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[11px] font-semibold text-slate-700 hover:text-[#0284c7] transition cursor-pointer disabled:opacity-50"
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleFormSubmit}
          className="p-4 sm:p-5 bg-white flex flex-col sm:flex-row gap-2.5"
        >
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={sending}
            placeholder="اسأل عن أي رقم أو تقرير في المركز (مثال: كم صافي ربح هذا الشهر مقارنة بالشهر الماضي؟)"
            className="flex-1 border border-slate-300 focus:border-[#0284c7] rounded-xl px-4 py-3 text-xs sm:text-sm outline-none transition"
          />
          <button
            type="submit"
            disabled={sending || !prompt.trim()}
            className="bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white px-6 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>تحليل وإرسال</span>
          </button>
        </form>
      </div>
    </div>
  );
}
