import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { invoices, payments, refunds, safes, safeTransactions } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { revokeInvoicePointsOnRefund } from '@/lib/hr-points-server';
import { reverseDoctorInvoiceEarnings } from '@/lib/doctor-earnings';
import { reverseInvoiceServiceSuppliesFromStoreSafe } from '@/lib/service-supplies';

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const { invoiceId, reason, accountingDate } = body;

    if (!invoiceId || !reason?.trim()) {
      return NextResponse.json({ error: 'رقم الفاتورة وسبب المرتجع إلزاميان' }, { status: 400 });
    }

    const invoice = await db.query.invoices.findFirst({
      where: eq(invoices.id, invoiceId),
      with: { payments: true },
    });

    if (!invoice) {
      return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
    }
    if (invoice.status === 'REFUNDED' || invoice.status === 'CANCELLED') {
      return NextResponse.json({ error: 'هذه الفاتورة مرتجعة أو ملغاة بالفعل' }, { status: 400 });
    }

    await db.transaction(async (tx) => {
      for (const pay of invoice.payments || []) {
        const amt = Number(pay.amount || 0);
        if (amt <= 0) continue;

        const [safe] = await tx.select().from(safes).where(eq(safes.id, pay.safeId));
        const before = Number(safe?.currentBalance ?? 0);
        const after = before - amt;

        await tx
          .update(safes)
          .set({ currentBalance: after })
          .where(eq(safes.id, pay.safeId));

        await tx.insert(refunds).values({
          invoiceId: invoice.id,
          paymentId: pay.id,
          safeId: pay.safeId,
          approvedBy: auth.dbUser.id,
          amount: amt,
          reason: reason.trim(),
          createdAt: accountingDate ? new Date(accountingDate) : new Date(),
        });

        await tx.insert(safeTransactions).values({
          safeId: pay.safeId,
          userId: auth.dbUser.id,
          type: 'REFUND',
          amount: amt,
          balanceBefore: before,
          balanceAfter: after,
          referenceId: invoice.invoiceNumber,
          notes: `مرتجع فاتورة: ${reason.trim()}`,
        });
      }

      await tx
        .update(invoices)
        .set({ status: 'REFUNDED', paidAmount: 0 })
        .where(eq(invoices.id, invoice.id));

      await reverseDoctorInvoiceEarnings(tx, invoice.id, reason.trim());
      await reverseInvoiceServiceSuppliesFromStoreSafe(tx, {
        invoiceId: invoice.id,
        actorId: auth.dbUser.id,
        reason: reason.trim(),
      });
    });

    await revokeInvoicePointsOnRefund({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      employeeId: invoice.createdById,
      approvedById: auth.dbUser.id,
      reason: reason.trim(),
    });

    revalidatePath('/dashboard/appointments/reception-log');
    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/inventory/safe');
    revalidatePath('/dashboard/specialties/supplies');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Refund error:', error);
    return NextResponse.json({ error: error.message || 'خطأ في الخادم' }, { status: 500 });
  }
}
