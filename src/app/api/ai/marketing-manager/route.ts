import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { requireApiAuth } from "@/lib/api-auth";
import { canAccessModule, canAccessSubModule } from "@/lib/permissions";
import { fetchMarketingManagerContext } from "@/lib/ai-context";
import {
  formatGeminiError,
  GEMINI_DEFAULT_MODEL,
  getGeminiClient,
} from "@/lib/gemini";

function hasMarketingManagerAccess(role: string, permissions: unknown): boolean {
  const upper = (role || "").toUpperCase();
  if (upper === "SUPER_ADMIN" || upper === "MANAGER") {
    return true;
  }
  return (
    canAccessSubModule(role, permissions, "ai", "marketing-manager") ||
    canAccessModule(role, permissions, "ai") ||
    canAccessModule(role, permissions, "crm")
  );
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ("errorResponse" in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasMarketingManagerAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية استخدام مدير التسويق الذكي" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const mode = String(body?.mode || "CAMPAIGN_PLAN").toUpperCase();
    const ctx = await fetchMarketingManagerContext();
    const ai = getGeminiClient();

    const specialtiesDigest = ctx.specialties
      .slice(0, 20)
      .map(
        (s) =>
          `- ${s.name}: ${s.doctorsCount} طبيب | ${s.servicesCount} خدمة | فواتير 90 يوم: ${s.invoices90d} | إيراد: ${s.revenue90d} ${ctx.currency}`
      )
      .join("\n");

    const sourcesDigest = ctx.leadSources
      .map((l) => `${l.source}: ${l.count} مريض`)
      .join(" | ");

    const offersDigest = ctx.activeOffers
      .slice(0, 10)
      .map(
        (o) =>
          `${o.name} (${o.specialtyName}): ${o.finalPrice} ${ctx.currency} بدلاً من ${o.originalPrice}`
      )
      .join(" | ");

    if (mode === "CAMPAIGN_PLAN") {
      const goal =
        typeof body?.goal === "string" && body.goal.trim()
          ? body.goal.trim().slice(0, 100)
          : "زيادة حجوزات العيادات";
      const specialtyName =
        typeof body?.specialtyName === "string" && body.specialtyName.trim()
          ? body.specialtyName.trim().slice(0, 100)
          : "جميع التخصصات";
      const platform =
        typeof body?.platform === "string" && body.platform.trim()
          ? body.platform.trim().slice(0, 100)
          : "فيسبوك وإنستجرام وواتساب";
      const budget = Math.max(0, Number(body?.budget || 0));
      const targetAudience =
        typeof body?.targetAudience === "string" ? body.targetAudience.trim().slice(0, 200) : "";
      const offerDetails =
        typeof body?.offerDetails === "string" ? body.offerDetails.trim().slice(0, 400) : "";

      const prompt = `
أنت «مدير التسويق الذكي» لمركز طبي متكامل. صمّم خطة وحملة تسويقية احترافية جاهزة للتنفيذ الفوري ومناسبة لآداب التسويق الطبي (دون مبالغات غير طبية).

بيانات المركز الفعلية:
- اسم المركز: ${ctx.centerName}
- الهاتف: ${ctx.phone || "غير مسجل"} | العنوان: ${ctx.address || "غير مسجل"}
- إجمالي المرضى: ${ctx.totalPatients} (مرضى جدد آخر 30 يوم: ${ctx.newPatients30d})
- مصادر وصول المرضى الحالية: ${sourcesDigest || "غير مسجلة"}
- أداء التخصصات (آخر 90 يوم):
${specialtiesDigest || "لا توجد تخصصات مسجلة"}
- العروض والباقات النشطة: ${offersDigest || "لا توجد عروض مسجلة"}

متطلبات الحملة المطلوبة:
- الهدف الرئيسي: ${goal}
- التخصص / الخدمة المستهدفة: ${specialtyName}
- القنوات والمنصات: ${platform}
- الميزانية المقترحة: ${budget > 0 ? `${budget} ${ctx.currency}` : "محتوى عضوي + إعلان ممول مرن"}
- الجمهور المستهدف: ${targetAudience || "المرضى والأسر في النطاق الجغرافي للمركز"}
- تفاصيل عرض أو ميزة تنافسية: ${offerDetails || "جودة الرعاية الطبية وسرعة الحجز"}

قدّم مخرجات عملية جاهزة للنسخ والنشر باللغة العربية الفصحى السلسة والمناسبة للجمهور المصري/العربي:
1. عنوان الحملة وملخص الاستراتيجية ووصف الجمهور المثالي.
2. 3 نماذج إعلانات/منشورات احترافية جاهزة للنشر مع عناوين جذابة ودعوة واضحة للحجز (CTA) وهاشتاجات.
3. رسالة واتساب احترافية قصيرة جاهزة للإرسال لمرضى المركز.
4. جدول محتوى عملي لمدة 7 أيام (اليوم، نوع المحتوى، الموضوع، الهدف).
5. توزيع الميزانية ومؤشرات الأداء المتوقعة (KPIs).
      `.trim();

      const response = await ai.models.generateContent({
        model: GEMINI_DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "أنت مدير تسويق طبي محترف متخصص في تسويق المراكز الطبية والعيادات. اكتب محتوى جذاباً ومقنعاً وملتزماً بأخلاقيات التسويق الطبي باللغة العربية.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              campaignTitle: { type: Type.STRING },
              strategySummary: { type: Type.STRING },
              targetPersona: { type: Type.STRING },
              adCopies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    platform: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    body: { type: Type.STRING },
                    cta: { type: Type.STRING },
                    hashtags: { type: Type.STRING },
                  },
                },
              },
              whatsappMessage: { type: Type.STRING },
              contentCalendar: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    day: { type: Type.STRING },
                    format: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    goal: { type: Type.STRING },
                  },
                },
              },
              budgetAndKpis: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    channel: { type: Type.STRING },
                    sharePercent: { type: Type.NUMBER },
                    expectedOutcome: { type: Type.STRING },
                  },
                },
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
          { error: "يرجى كتابة سؤالك لمدير التسويق الذكي" },
          { status: 400 }
        );
      }

      const conversationText = history
        .map((m: { role?: string; text?: string }) =>
          `${m.role === "user" ? "المستخدم" : "مدير التسويق"}: ${String(m.text || "").slice(0, 600)}`
        )
        .join("\n");

      const prompt = `
بيانات المركز الفعلية (${ctx.centerName}):
- المرضى: ${ctx.totalPatients} (جدد آخر 30 يوم: ${ctx.newPatients30d})
- مصادر المرضى: ${sourcesDigest || "غير مسجلة"}
- أداء التخصصات (90 يوم):
${specialtiesDigest || "لا توجد تخصصات"}
- العروض النشطة: ${offersDigest || "لا توجد"}

${conversationText ? `المحادثة السابقة:\n${conversationText}\n` : ""}
سؤال الإدارة الحالي:
${question}
      `.trim();

      const response = await ai.models.generateContent({
        model: GEMINI_DEFAULT_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "أنت مدير التسويق الذكي للمركز الطبي. قدم خططاً عملية وأفكاراً قابلة للتنفيذ الفوري باللغة العربية اعتماداً على بيانات المركز الحقيقية المرفقة.",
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
    console.error("POST /api/ai/marketing-manager error:", error);
    const formatted = formatGeminiError(error);
    return NextResponse.json({ error: formatted.message }, { status: formatted.status });
  }
}
