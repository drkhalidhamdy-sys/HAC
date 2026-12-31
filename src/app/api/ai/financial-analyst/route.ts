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

function hasFinancialAnalystAccess(role: string, permissions: unknown): boolean {
  const upper = (role || "").toUpperCase();
  if (upper === "SUPER_ADMIN" || upper === "MANAGER" || upper === "ACCOUNTANT") {
    return true;
  }
  return (
    canAccessSubModule(role, permissions, "ai", "financial-analyst") ||
    canAccessModule(role, permissions, "ai") ||
    canAccessModule(role, permissions, "finance")
  );
}

const AUDIT_SCHEMA = {
  type: "object",
  properties: {
    healthScore: {
      type: "number",
      description: "درجة الصحة المالية للمركز من 0 إلى 100",
    },
    healthLabel: {
      type: "string",
      description: "تقييم مختصر مثل: ممتاز، جيد جداً، مستقر، يحتاج متابعة، حرج",
    },
    executiveSummary: {
      type: "string",
      description: "ملخص تنفيذي واضح لحالة المركز المالية بالأرقام الفعلية",
    },
    strengths: {
      type: "array",
      items: { type: "string" },
      description: "نقاط القوة المالية والتشغيلية المدعومة بالأرقام",
    },
    risksAndLeaks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          severity: { type: "string", description: "HIGH أو MEDIUM أو LOW" },
          detail: { type: "string" },
          estimatedImpact: { type: "string" },
        },
        required: ["title", "severity", "detail", "estimatedImpact"],
      },
      description: "المخاطر المالية وبنود الاستنزاف أو المديونيات المتراكمة",
    },
    actionPlan: {
      type: "array",
      items: {
        type: "object",
        properties: {
          priority: {
            type: "string",
            description: "URGENT أو SHORT_TERM أو STRATEGIC",
          },
          title: { type: "string" },
          steps: { type: "string" },
          expectedGain: { type: "string" },
        },
        required: ["priority", "title", "steps", "expectedGain"],
      },
      description: "خطة عمل عملية لرفع الربحية وخفض المصروفات وتحسين التحصيل",
    },
    nextMonthForecast: {
      type: "object",
      properties: {
        expectedRevenue: { type: "number" },
        expectedExpenses: { type: "number" },
        expectedNetProfit: { type: "number" },
        rationale: { type: "string" },
      },
      required: [
        "expectedRevenue",
        "expectedExpenses",
        "expectedNetProfit",
        "rationale",
      ],
    },
  },
  required: [
    "healthScore",
    "healthLabel",
    "executiveSummary",
    "strengths",
    "risksAndLeaks",
    "actionPlan",
    "nextMonthForecast",
  ],
};

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasFinancialAnalystAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية عرض المحلل المالي الذكي" },
      { status: 403 }
    );
  }

  try {
    const ctx = await fetchCenterIntelligenceContext();
    return NextResponse.json({
      success: true,
      data: {
        centerName: ctx.centerName,
        currency: ctx.currency,
        currentMonth: ctx.currentMonth,
        generatedAt: ctx.generatedAt,
        financial: ctx.financial,
        specialtyPerformance90d: ctx.operations.specialtyPerformance90d,
        topDoctors90d: ctx.operations.topDoctors90d,
        noShowOrCancelRate30dPct: ctx.operations.noShowOrCancelRate30dPct,
        appointments30dTotal: ctx.operations.appointments30dTotal,
      },
    });
  } catch (error) {
    console.error("GET /api/ai/financial-analyst error:", error);
    return NextResponse.json(
      { error: "تعذر تحميل البيانات المالية للمركز" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasFinancialAnalystAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية تشغيل المحلل المالي الذكي" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const mode = String(body?.mode || "FULL_AUDIT").toUpperCase();
    const period = String(body?.period || "90D").toUpperCase();

    const ctx = await fetchCenterIntelligenceContext();
    const digest = formatCenterIntelligenceDigest(ctx, "FINANCE");
    const ai = getGeminiClient();

    if (mode === "FULL_AUDIT") {
      const periodLabel =
        period === "THIS_MONTH"
          ? `الشهر الحالي (${ctx.currentMonth})`
          : period === "30D"
            ? "آخر 30 يوماً"
            : "آخر 90 يوماً والاتجاه الشهري لآخر 6 أشهر";

      const prompt = `
قم بإجراء تحليل وتدقيق مالي شامل لبيانات المركز الطبي مع التركيز على فترة: ${periodLabel}.

البيانات المالية والتشغيلية الفعلية:
${digest}

المطلوب بدقة:
1. تقييم الصحة المالية (healthScore من 0 إلى 100) مع تصنيف عربي دقيق.
2. ملخص تنفيذي يذكر الأرقام الفعلية (الإيرادات، المصروفات، صافي الربح، هامش الربح، السيولة، المديونيات).
3. أبرز نقاط القوة (التخصصات أو الأطباء الأعلى ربحية أو تحسن التحصيل).
4. المخاطر وبنود الاستنزاف (أعلى بنود المصروفات، المديونيات غير المحصّلة، نسبة إلغاء المواعيد، التخصصات ضعيفة الإيراد).
5. خطة عمل عملية من 3 إلى 5 توصيات مرتبة بالأولوية لرفع صافي الربح وتقليل التكاليف.
6. توقع مالي واقعي للشهر القادم (الإيراد المتوقع، المصروفات المتوقعة، صافي الربح المتوقع، وسبب التوقع) بناءً على الاتجاه الفعلي.
      `.trim();

      const interaction = await ai.interactions.create({
        model: GEMINI_INTERACTIONS_MODEL,
        input: prompt,
        system_instruction:
          "أنت مدير مالي (CFO) ومحلل مالي خبير في إدارة المراكز الطبية والعيادات التخصصية. اعتمد على الأرقام الفعلية المرفقة فقط دون اختلاق أرقام، وقدم مخرجات عربية دقيقة واحترافية وعملية.",
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: AUDIT_SCHEMA,
        },
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const rawJson = (interaction.output_text ?? "{}").trim();
      const analysis = JSON.parse(rawJson);

      return NextResponse.json({
        success: true,
        mode,
        period,
        analysis,
        generatedAt: ctx.generatedAt,
      });
    }

    if (mode === "CUSTOM_QUESTION") {
      const question =
        typeof body?.question === "string"
          ? body.question.trim().slice(0, 1500)
          : "";
      if (!question) {
        return NextResponse.json(
          { error: "يرجى كتابة سؤالك المالي أولاً" },
          { status: 400 }
        );
      }

      const prompt = `
البيانات المالية والتشغيلية الفعلية للمركز:
${digest}

سؤال الإدارة المالي:
${question}
      `.trim();

      const interaction = await ai.interactions.create({
        model: GEMINI_INTERACTIONS_MODEL,
        input: prompt,
        system_instruction:
          "أنت المحلل المالي الذكي للمركز الطبي. أجب عن السؤال المالي بالاعتماد الدقيق على الأرقام الفعلية المرفقة من قاعدة البيانات، مع تقديم أرقام ونسب واضحة وتوصيات عملية باللغة العربية.",
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      return NextResponse.json({
        success: true,
        mode,
        reply: (interaction.output_text ?? "").trim(),
        generatedAt: ctx.generatedAt,
      });
    }

    return NextResponse.json(
      { error: "وضع التحليل غير مدعوم" },
      { status: 400 }
    );
  } catch (error) {
    console.error("POST /api/ai/financial-analyst error:", error);
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
