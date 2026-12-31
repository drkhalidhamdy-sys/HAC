import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { canAccessModule, canAccessSubModule } from "@/lib/permissions";
import {
  fetchCenterIntelligenceContext,
  formatCenterIntelligenceDigest,
} from "@/lib/ai-context";
import {
  formatGeminiError,
  GEMINI_INTERACTIONS_MODEL,
  getGeminiClient,
} from "@/lib/gemini";

const ALLOWED_FOCUS_AREAS = new Set([
  "ALL",
  "FINANCE",
  "OPERATIONS",
  "MARKETING",
  "INVENTORY_HR",
]);

function hasCopilotAccess(role: string, permissions: unknown): boolean {
  const upper = (role || "").toUpperCase();
  if (upper === "SUPER_ADMIN" || upper === "MANAGER") return true;
  return (
    canAccessSubModule(role, permissions, "ai", "copilot") ||
    canAccessModule(role, permissions, "ai")
  );
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasCopilotAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية استخدام المساعد الذكي للمركز" },
      { status: 403 }
    );
  }

  try {
    const ctx = await fetchCenterIntelligenceContext();
    return NextResponse.json({
      success: true,
      context: {
        centerName: ctx.centerName,
        currency: ctx.currency,
        currentMonth: ctx.currentMonth,
        generatedAt: ctx.generatedAt,
        monthCollected: ctx.financial.thisMonth.collected,
        monthExpenses: ctx.financial.thisMonth.expenses,
        monthNetProfit: ctx.financial.thisMonth.netProfit,
        monthProfitMarginPct: ctx.financial.thisMonth.profitMarginPct,
        totalSafeBalance: ctx.financial.totalSafeBalance,
        allTimeReceivables: ctx.financial.allTimeReceivables,
        totalPatients: ctx.operations.totalPatients,
        newPatientsThisMonth: ctx.operations.newPatientsThisMonth,
        appointmentsTodayTotal: ctx.operations.appointmentsTodayTotal,
        appointments30dTotal: ctx.operations.appointments30dTotal,
        lowStockAlerts:
          ctx.resources.lowStockCount + ctx.resources.outOfStockCount,
        openEquipmentTickets: ctx.resources.openEquipmentTickets,
      },
    });
  } catch (error) {
    console.error("GET /api/ai/copilot error:", error);
    return NextResponse.json(
      { error: "تعذر تحميل ملخص بيانات المركز" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasCopilotAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية استخدام المساعد الذكي للمركز" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const question =
      typeof body?.question === "string" ? body.question.trim().slice(0, 2000) : "";
    const rawFocus = String(body?.focusArea || "ALL").toUpperCase();
    const focusArea = ALLOWED_FOCUS_AREAS.has(rawFocus) ? rawFocus : "ALL";
    const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];

    if (!question) {
      return NextResponse.json(
        { error: "يرجى كتابة سؤالك للمساعد الذكي" },
        { status: 400 }
      );
    }

    const ctx = await fetchCenterIntelligenceContext();
    const digest = formatCenterIntelligenceDigest(ctx, focusArea);
    const ai = getGeminiClient();

    const conversationText = history
      .filter(
        (m: unknown): m is { role?: string; text?: string } =>
          Boolean(m && typeof m === "object")
      )
      .map((m: { role?: string; text?: string }) => {
        const speaker = m.role === "user" ? "الإدارة" : "المساعد الذكي";
        return `${speaker}: ${String(m.text || "").slice(0, 800)}`;
      })
      .join("\n");

    const prompt = [
      `بيانات المركز الفعلية اللحظية من قاعدة البيانات:`,
      digest,
      conversationText ? `\nسجل المحادثة السابقة:\n${conversationText}` : "",
      `\nسؤال المستخدم الحالي (${auth.dbUser.fullName || "الإدارة"}):`,
      question,
    ]
      .filter(Boolean)
      .join("\n");

    const interaction = await ai.interactions.create({
      model: GEMINI_INTERACTIONS_MODEL,
      input: prompt,
      system_instruction:
        "أنت «المساعد الذكي التنفيذي» لإدارة المركز الطبي. اعتمد حصرياً على الأرقام والبيانات الفعلية المرفقة من قاعدة البيانات عند الإجابة، ولا تخترع أي أرقام غير موجودة. إذا كان الرقم صفراً أو غير مسجل فاذكر ذلك بوضوح مع توصية عملية. اكتب باللغة العربية الواضحة والمنظمة بنقاط مختصرة وقابلة للتنفيذ الفوري (مع ذكر الأرقام والعملة بوضوح).",
      generation_config: {
        thinking_level: "low",
      },
      store: false,
    });

    const reply = (interaction.output_text ?? "").trim();
    if (!reply) {
      return NextResponse.json(
        { error: "لم يُرجع المساعد الذكي إجابة. يرجى إعادة المحاولة." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      reply,
      generatedAt: ctx.generatedAt,
    });
  } catch (error) {
    console.error("POST /api/ai/copilot error:", error);
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
