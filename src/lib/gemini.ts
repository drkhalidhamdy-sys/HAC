import { GoogleGenAI } from "@google/genai";

export const GEMINI_DEFAULT_MODEL = "gemini-4-hydrogen";
export const GEMINI_INTERACTIONS_MODEL = "gemini-helium";

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function formatGeminiError(error: unknown): {
  status: number;
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error || "");

  if (raw.includes("GEMINI_API_KEY_MISSING")) {
    return {
      status: 503,
      message:
        "مفتاح خدمة الذكاء الاصطناعي (GEMINI_API_KEY) غير مهيأ حالياً في إعدادات الخادم (Settings > Secrets).",
    };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      status: 403,
      message:
        "تعذر التحقق من مفتاح الذكاء الاصطناعي. يرجى مراجعة المفتاح في إعدادات الخادم (Settings > Secrets).",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "تم تجاوز حد الاستخدام المؤقت لخدمة الذكاء الاصطناعي. يرجى المحاولة بعد قليل أو مراجعة الباقة في Settings > Secrets.",
    };
  }
  return {
    status: 502,
    message: "تعذر إتمام التحليل عبر المساعد الذكي حالياً. يرجى المحاولة مرة أخرى.",
  };
}
