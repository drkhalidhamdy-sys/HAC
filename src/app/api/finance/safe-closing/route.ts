import { NextResponse } from "next/server";
import { prisma } from "@/lib/security";

export async function POST(req: Request) {
  try {
    const { safeId, closingDate, actualBalance } = await req.json();

    if (!safeId || !closingDate || actualBalance === undefined || Number(actualBalance) < 0) {
      return NextResponse.json({ error: "بيانات الجرد اليومي غير صالحة" }, { status: 400 });
    }

    const safe = await (prisma as any).safe.findUnique({ where: { id: safeId } });
    if (!safe) {
      return NextResponse.json({ error: "الخزينة غير موجودة" }, { status: 404 });
    }

    const dayDate = new Date(closingDate + "T00:00:00.000Z");
    const existing = await (prisma as any).safeClosing.findFirst({
      where: { safeId, closingDate: dayDate },
    });
    if (existing) {
      return NextResponse.json({ error: "تم إقفال هذه الخزينة لهذا اليوم مسبقاً" }, { status: 409 });
    }

    const user = await (prisma as any).user.findFirst({
      where: { role: { in: ["SUPER_ADMIN", "ACCOUNTANT", "MANAGER"] } },
    });

    const expected = Number(safe.currentBalance ?? 0);
    const actual = Math.round(Number(actualBalance) * 100) / 100;
    const difference = Math.round((actual - expected) * 100) / 100;

    const closing = await (prisma as any).safeClosing.create({
      data: {
        safeId,
        closingDate: dayDate,
        expectedBalance: expected,
        actualBalance: actual,
        difference,
        isClosed: true,
        closedById: user?.id || "",
      },
    });

    return NextResponse.json({ success: true, closing });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "خطأ في الخادم" }, { status: 500 });
  }
}
