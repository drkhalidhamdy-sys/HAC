'use client';

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles, Send } from "lucide-react";

export default function AiCopilotPage() {
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "مرحباً بك في المساعد الذكي لإدارة المركز الطبي! اسألني عن ملخص الإيرادات، اقتراحات تقليل المصروفات، أو صياغة رسالة متابعة للمرضى.",
    },
  ]);

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    const q = prompt;
    setPrompt("");
    setMessages((prev) => [
      ...prev,
      { role: "user", text: q },
      {
        role: "assistant",
        text: "تم تحليل طلبك: يمكنك مراجعة الأرقام اللحظية من خلال «التقرير الشامل» أو إرسال ملخص اليوم مباشرة عبر «تقرير الواتساب التلقائي».",
      },
    ]);
  };

  return (
    <div className="p-6 w-full space-y-6">
      <Link href="/dashboard/ai" className="text-xs font-bold text-teal-700 hover:underline flex items-center gap-1">
        <ArrowRight className="w-4 h-4" /> العودة إلى المساعد الذكي
      </Link>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-teal-600" />
          المساعد الذكي للمركز الطبي (AI Copilot)
        </h1>

        <div className="bg-slate-50 rounded-2xl p-4 space-y-3 max-h-[380px] overflow-y-auto">
          {messages.map((m, idx) => (
            <div key={idx} className={m.role === "assistant" ? "p-3.5 rounded-xl text-xs leading-relaxed bg-white border border-teal-100 text-slate-800" : "p-3.5 rounded-xl text-xs leading-relaxed bg-teal-600 text-white mr-8"}>
              {m.text}
            </div>
          ))}
        </div>

        <form onSubmit={ask} className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="اكتب سؤالك الإداري أو الطبي هنا..."
            className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-xs"
          />
          <button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5">
            <Send className="w-4 h-4" /> إرسال
          </button>
        </form>
      </div>
    </div>
  );
}
