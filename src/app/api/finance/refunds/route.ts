import { NextResponse } from "next/server";
import { prisma } from "@/lib/security";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { invoiceId, reason, accountingDate } = body;

    if (!invoiceId || !reason?.trim()) {
      return NextResponse.json({ error: "رقم الفاتورة وسبب المرتجع إلزاميان" }, { status: 400 });
    }

    const invoice = await (prisma as any).invoice.findUnique({
      where: { id: invoiceId },
      include: { payments: true },
    });

    if (!invoice) {
      return NextResponse.json({ error: "الفاتورة غير موجودة" }, { status: 404 });
    }
    if (invoice.status === "REFUNDED" || invoice.status === "CANCELLED") {
      return NextResponse.json({ error: "هذه الفاتورة مرتجعة أو ملغاة بالفعل" }, { status: 400 });
    }

    const admin = await (prisma as any).user.findFirst({
      where: { role: { in: ["SUPER_ADMIN", "MANAGER"] } },
    });

    await prisma.$transaction(async (tx: any) => {
      // خصم كل دفعة من خزينتها الأصلية
      for (const pay of invoice.payments || []) {
        const amt = Number(pay.amount || 0);
        if (amt <= 0) continue;

        const safe = await tx.safe.findUnique({ where: { id: pay.safeId } });
        const before = Number(safe?.currentBalance ?? 0);
        const after = before - amt;

        await tx.safe.update({
          where: { id: pay.safeId },
          data: { currentBalance: after },
        });

        if (admin) {
          await tx.refund.create({
            data: {
              invoiceId: invoice.id,
              paymentId: pay.id,
              safeId: pay.safeId,
              approvedBy: admin.id,
              amount: amt,
              reason: reason.trim(),
              createdAt: accountingDate ? new Date(accountingDate) : new Date(),
            },
          });

          await tx.safeTransaction.create({
            data: {
              safeId: pay.safeId,
              userId: admin.id,
              type: "REFUND",
              amount: amt,
              balanceBefore: before,
              balanceAfter: after,
              referenceId: invoice.invoiceNumber,
              notes: `مرتجع فاتورة: ${reason.trim()}`,
            },
          });
        }
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "REFUNDED", paidAmount: 0 },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "خطأ في الخادم" }, { status: 500 });
  }
}
