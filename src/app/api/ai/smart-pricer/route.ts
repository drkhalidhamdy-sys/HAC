import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { requireApiAuth } from "@/lib/api-auth";
import { canAccessModule, canAccessSubModule } from "@/lib/permissions";
import { fetchSmartPricerContext } from "@/lib/ai-context";
import {
  formatGeminiError,
  GEMINI_DEFAULT_MODEL,
  getGeminiClient,
} from "@/lib/gemini";

function hasSmartPricerAccess(role: string, permissions: unknown): boolean {
  const upper = (role || "").toUpperCase();
  if (upper === "SUPER_ADMIN" || upper === "MANAGER" || upper === "ACCOUNTANT") {
    return true;
  }
  return (
    canAccessSubModule(role, permissions, "ai", "smart-pricer") ||
    canAccessModule(role, permissions, "ai")
  );
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasSmartPricerAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية استخدام المسعر الذكي" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const mode = String(body?.mode || "SINGLE_SERVICE").toUpperCase();
    const ctx = await fetchSmartPricerContext();
    const ai = getGeminiClient();

    if (mode === "SINGLE_SERVICE") {
      const serviceName =
        typeof body?.serviceName === "string" ? body.serviceName.trim().slice(0, 140) : "";
      const specialtyName =
        typeof body?.specialtyName === "string" ? body.specialtyName.trim().slice(0, 100) : "عام";
      const currentPrice = Math.max(0, Number(body?.currentPrice || 0));
      const suppliesCost = Math.max(0, Number(body?.suppliesCost || 0));
      const doctorSharePct = Math.min(95, Math.max(0, Number(body?.doctorSharePct || 0)));
      const overheadCost = Math.max(0, Number(body?.overheadCost || 0));
      const targetMarginPct = Math.min(85, Math.max(5, Number(body?.targetMarginPct || 30)));
      const marketTier =
        typeof body?.marketTier === "string" ? body.marketTier.trim().slice(0, 40) : "متوسط";
      const competitorRange =
        typeof body?.competitorRange === "string" ? body.competitorRange.trim().slice(0, 120) : "";
      const notes =
        typeof body?.notes === "string" ? body.notes.trim().slice(0, 500) : "";
      const demandCount90d = Math.max(0, Number(body?.demandCount90d || 0));

      if (!serviceName || serviceName.length < 2) {
        return NextResponse.json(
          { error: "يرجى إدخال اسم الخدمة أو الباقة المطلوب تسعيرها" },
          { status: 400 }
        );
      }

      const similarServices = ctx.services
        .filter((s) => s.specialtyName === specialtyName)
        .slice(0, 10)
        .map((s) => `${s.name}: ${s.price} ${ctx.currency} (طلب 90 يوم: ${s.demandCount90d})`)
        .join(" | ");

      const prompt = `
أنت «المسعر الذكي» — خبير تسعير الخدمات الطبية وإدارة ربحية المراكز والعيادات في السوق المصري والعربي.
بيانات المركز:
- اسم المركز: ${ctx.centerName}
- العملة: ${ctx.currency}
- متوسط المصروفات التشغيلية الشهرية للمركز: ${ctx.monthlyOverheadEstimate} ${ctx.currency}
- خدمات مشابهة في نفس التخصص (${specialtyName}): ${similarServices || "لا توجد خدمات مسجلة أخرى"}

بيانات الخدمة المطلوب تسعيرها:
- اسم الخدمة / الباقة: ${serviceName}
- التخصص: ${specialtyName}
- السعر الحالي بالمركز: ${currentPrice > 0 ? `${currentPrice} ${ctx.currency}` : "خدمة جديدة بدون سعر حالي"}
- تكلفة المستلزمات والخامات المباشرة للحالة: ${suppliesCost} ${ctx.currency}
- نسبة الطبيب من سعر الخدمة: ${doctorSharePct}%
- نصيب الحالة من المصروفات الإدارية والتشغيلية (Overhead): ${overheadCost} ${ctx.currency}
- هامش الربح الصافي المستهدف للمركز: ${targetMarginPct}%
- مستوى شريحة السوق المستهدفة: ${marketTier}
- عدد الحالات خلال آخر 90 يوماً: ${demandCount90d}
- نطاق أسعار المنافسين (إن وُجد): ${competitorRange || "غير محدد"}
- ملاحظات إضافية: ${notes || "لا توجد"}

المطلوب:
احسب نقطة التعادل بدقة (معادلة: (تكلفة المستلزمات + المصروفات التشغيلية) ÷ (1 - نسبة الطبيب/100))، ثم قدّم 3 مستويات تسعير مقترحة (تنافسي / أمثل مقترح / باقة مميزة VIP) بأرقام واقعية ومقربة لأقرب 10 أو 50 ${ctx.currency}، مع صافي ربح المركز ونسبة هامش الربح لكل مستوى، وتحذيرات مالية دقيقة وتوصيات عملية لزيادة الربحية.
التزم باللغة العربية المهنية الواضحة والمختصرة.
      `.trim();

      const response = await ai.models.generateContent({
        model: GEMINI_DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "أنت مستشار تسعير طبي محترف متخصص في تسعير العيادات والمراكز الطبية. قدم أرقاماً دقيقة ومتسقة رياضياً وتوصيات عملية باللغة العربية.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              breakEvenPrice: { type: Type.NUMBER },
              tiers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    label: { type: Type.STRING },
                    price: { type: Type.NUMBER },
                    doctorShareAmount: { type: Type.NUMBER },
                    centerNetProfit: { type: Type.NUMBER },
                    marginPercent: { type: Type.NUMBER },
                    rationale: { type: Type.STRING },
                  },
                },
              },
              warnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      return NextResponse.json({ success: true, mode, result: parsed });
    }

    if (mode === "PORTFOLIO_AUDIT") {
      const topByDemand = [...ctx.services]
        .sort((a, b) => b.demandCount90d - a.demandCount90d)
        .slice(0, 35);

      const servicesDigest = topByDemand
        .map(
          (s) =>
            `- ${s.name} (${s.specialtyName}): السعر ${s.price} ${ctx.currency} | نسبة طبيب ${s.avgDoctorCommissionPct}% | طلب 90 يوم: ${s.demandCount90d} | إيراد 90 يوم: ${s.revenue90d}`
        )
        .join("\n");

      const packagesDigest = ctx.packages
        .slice(0, 15)
        .map(
          (p) =>
            `- ${p.name} (${p.specialtyName}): السعر النهائي ${p.finalPrice} بدلاً من ${p.originalPrice} (${p.sessionsCount} جلسات)`
        )
        .join("\n");

      const prompt = `
قم بفحص شامل لقائمة أسعار المركز الطبي التالية واكتشف فرص تحسين الربحية وإعادة التسعير وتصميم باقات ذكية:
- اسم المركز: ${ctx.centerName} (${ctx.currency})
- متوسط المصروفات الشهرية: ${ctx.monthlyOverheadEstimate} ${ctx.currency}
- إجمالي الخدمات النشطة: ${ctx.services.length}

أبرز الخدمات الفعلية بالمركز:
${servicesDigest || "لا توجد خدمات مسجلة حالياً"}

الباقات والعروض الحالية:
${packagesDigest || "لا توجد باقات مسجلة حالياً"}

قدّم تقريراً عملياً موجزاً باللغة العربية يتضمن:
1. ملخص تنفيذي لتقييم هيكل الأسعار الحالي.
2. أبرز فرص تعديل الأسعار للخدمات عالية الطلب أو منخفضة التسعير (بحد أقصى 6 فرص من القائمة الفعلية).
3. أفكار باقات وعروض ترفع متوسط قيمة الفاتورة (3 إلى 4 أفكار).
4. خطة عمل مرقمة من 4 إلى 5 خطوات سريعة التنفيذ.
      `.trim();

      const response = await ai.models.generateContent({
        model: GEMINI_DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "أنت مدير تسعير وإيرادات لمراكز طبية. استخدم البيانات الحقيقية المرفقة فقط دون اختلاق أسماء خدمات غير موجودة في فرص تعديل السعر.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              underpricedOpportunities: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    serviceName: { type: Type.STRING },
                    currentPrice: { type: Type.NUMBER },
                    suggestedPrice: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                },
              },
              bundleIdeas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    bundleName: { type: Type.STRING },
                    includedServices: { type: Type.STRING },
                    suggestedPrice: { type: Type.NUMBER },
                    expectedBenefit: { type: Type.STRING },
                  },
                },
              },
              actionPlan: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      return NextResponse.json({ success: true, mode, result: parsed });
    }

    if (mode === "CHAT") {
      const question =
        typeof body?.question === "string" ? body.question.trim().slice(0, 1200) : "";
      const history = Array.isArray(body?.history) ? body.history.slice(-8) : [];

      if (!question) {
        return NextResponse.json(
          { error: "يرجى كتابة سؤالك للمسعر الذكي" },
          { status: 400 }
        );
      }

      const compactServices = ctx.services
        .slice(0, 30)
        .map((s) => `${s.name} (${s.specialtyName}): ${s.price} ${ctx.currency}, طبيب ${s.avgDoctorCommissionPct}%, طلب 90 يوم=${s.demandCount90d}`)
        .join("\n");

      const conversationText = history
        .map((m: { role?: string; text?: string }) =>
          `${m.role === "user" ? "المستخدم" : "المسعر الذكي"}: ${String(m.text || "").slice(0, 600)}`
        )
        .join("\n");

      const prompt = `
بيانات المركز (${ctx.centerName} - العملة ${ctx.currency} - مصروفات شهرية تقديرية ${ctx.monthlyOverheadEstimate}):
${compactServices || "لا توجد خدمات مسجلة بعد"}

${conversationText ? `المحادثة السابقة:\n${conversationText}\n` : ""}
سؤال المستخدم الحالي:
${question}
      `.trim();

      const response = await ai.models.generateContent({
        model: GEMINI_DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "أنت المسعر الذكي لمركز طبي. أجب باللغة العربية بشكل منظم وعملي مع أرقام واضحة ومعادلات مبسطة، واستند إلى بيانات المركز المرفقة.",
        },
      });

      return NextResponse.json({
        success: true,
        mode,
        reply: (response.text ?? "").trim(),
      });
    }

    return NextResponse.json({ error: "وضع التشغيل غير مدعوم" }, { status: 400 });
  } catch (error) {
    console.error("POST /api/ai/smart-pricer error:", error);
    const formatted = formatGeminiError(error);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
