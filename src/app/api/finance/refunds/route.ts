import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { invoices, refunds, safes, safeTransactions } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canUserCreateRefundServer } from '@/lib/role-templates';
import { logAudit } from '@/lib/security';
import { revokeInvoicePointsOnRefund } from '@/lib/hr-points-server';
import { reverseDoctorInvoiceEarnings } from '@/lib/doctor-earnings';
import { reverseInvoiceServiceSuppliesFromStoreSafe } from '@/lib/service-supplies';

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const allowedToRefund = await canUserCreateRefundServer(
    auth.dbUser.role,
    auth.dbUser.permissions
  );
  if (!allowedToRefund) {
    await logAudit({
      userId: auth.dbUser.id,
      action: 'BLOCKED_UNAUTHORIZED_REFUND',
      entity: 'Invoice',
      entityId: 'unauthorized',
      newData: { role: auth.dbUser.role },
    }).catch(() => {});
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إرجاع الفواتير واعتماد المرتجعات المالية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { invoiceId, reason, accountingDate, safeId } = body;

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

    const trimmedReason = String(reason).trim();
    const refundTimestamp = accountingDate ? new Date(accountingDate) : new Date();
    const validRefundDate = Number.isNaN(refundTimestamp.getTime()) ? new Date() : refundTimestamp;

    let totalRefundedAmount = 0;

    await db.transaction(async (tx) => {
      const recordedPayments = (invoice.payments || []).filter(
        (pay) => Number(pay.amount || 0) > 0
      );

      if (recordedPayments.length > 0) {
        for (const pay of recordedPayments) {
          const amt = Number(pay.amount || 0);
          totalRefundedAmount += amt;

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
            reason: trimmedReason,
            createdAt: validRefundDate,
          });

          await tx.insert(safeTransactions).values({
            safeId: pay.safeId,
            userId: auth.dbUser.id,
            type: 'REFUND',
            amount: amt,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: invoice.invoiceNumber,
            notes: `مرتجع فاتورة: ${trimmedReason}`,
          });
        }
      } else if (Number(invoice.paidAmount || 0) > 0) {
        // Fallback for paid invoices without individual payment records
        const amt = Number(invoice.paidAmount || 0);
        let targetSafe = safeId
          ? (await tx.select().from(safes).where(eq(safes.id, String(safeId))).limit(1))[0]
          : undefined;
        if (!targetSafe) {
          targetSafe = (await tx.select().from(safes).where(eq(safes.isActive, true)).limit(1))[0];
        }

        if (targetSafe) {
          totalRefundedAmount += amt;
          const before = Number(targetSafe.currentBalance ?? 0);
          const after = before - amt;

          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, targetSafe.id));

          await tx.insert(refunds).values({
            invoiceId: invoice.id,
            paymentId: null,
            safeId: targetSafe.id,
            approvedBy: auth.dbUser.id,
            amount: amt,
            reason: trimmedReason,
            createdAt: validRefundDate,
          });

          await tx.insert(safeTransactions).values({
            safeId: targetSafe.id,
            userId: auth.dbUser.id,
            type: 'REFUND',
            amount: amt,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: invoice.invoiceNumber,
            notes: `مرتجع فاتورة: ${trimmedReason}`,
          });
        }
      }

      const refundNoteSegment = `مرتجع: ${trimmedReason}`;
      const existingNotes = (invoice.notes || '').trim();
      const mergedNotes = existingNotes
        ? existingNotes.includes(refundNoteSegment)
          ? existingNotes
          : `${existingNotes} | ${refundNoteSegment}`
        : refundNoteSegment;

      await tx
        .update(invoices)
        .set({ status: 'REFUNDED', paidAmount: 0, notes: mergedNotes })
        .where(eq(invoices.id, invoice.id));

      await reverseDoctorInvoiceEarnings(tx, invoice.id, trimmedReason, validRefundDate);
      await reverseInvoiceServiceSuppliesFromStoreSafe(tx, {
        invoiceId: invoice.id,
        actorId: auth.dbUser.id,
        reason: trimmedReason,
      });
    });

    await revokeInvoicePointsOnRefund({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      employeeId: invoice.createdById,
      approvedById: auth.dbUser.id,
      reason: trimmedReason,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'REFUND_INVOICE',
      entity: 'Invoice',
      entityId: invoice.id,
      oldData: {
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        paidAmount: invoice.paidAmount,
      },
      newData: {
        status: 'REFUNDED',
        paidAmount: 0,
        refundedAmount: totalRefundedAmount,
        reason: trimmedReason,
      },
    });

    revalidatePath('/dashboard/appointments/reception-log');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/invoices/receivables');
    revalidatePath('/dashboard/invoices/revenue-expenses');
    revalidatePath('/dashboard/invoices/daily-report');
    revalidatePath('/dashboard/patients/statement');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/inventory/safe');
    revalidatePath('/dashboard/specialties/supplies');
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/doctors/reports');
    revalidatePath('/dashboard/reports/doctors');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({ success: true, refundedAmount: totalRefundedAmount });
  } catch (error: any) {
    console.error('Refund error:', error);
    return NextResponse.json({ error: error.message || 'خطأ في الخادم' }, { status: 500 });
  }
}
