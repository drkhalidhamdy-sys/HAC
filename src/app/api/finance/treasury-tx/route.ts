import { NextResponse } from "next/server";
import { prisma } from "@/lib/security";

export async function POST(req: Request) {
  try {
    const { safeId, type, amount, notes } = await req.json();
    const val = Number(amount);

    if (!safeId || !(val > 0) || !notes?.trim()) {
      return NextResponse.json({ error: "البيانات غير مكتملة" }, { status: 400 });
    }

    const user = await (prisma as any).user.findFirst();

    await prisma.$transaction(async (tx: any) => {
      const safe = await tx.safe.findUnique({ where: { id: safeId } });
      if (!safe) throw new Error("الخزينة غير موجودة");

      const before = Number(safe.currentBalance ?? 0);
      const after = type === "INCOME" ? before + val : before - val;

      await tx.safe.update({
        where: { id: safeId },
        data: { currentBalance: after },
      });

      if (user) {
        await tx.safeTransaction.create({
          data: {
            safeId,
            userId: user.id,
            type: type === "INCOME" ? "INCOME" : "EXPENSE",
            amount: val,
            balanceBefore: before,
            balanceAfter: after,
            notes: notes.trim(),
          },
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "خطأ في الخادم" }, { status: 500 });
  }
}
