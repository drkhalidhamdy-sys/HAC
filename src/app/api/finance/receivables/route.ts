import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  invoices,
  paymentMethods,
  payments,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canViewSafeBalance, hasPermission } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import { lockDoctorInvoiceEarnings } from '@/lib/doctor-earnings';
import { settleInvoiceServiceSuppliesToStoreSafe } from '@/lib/service-supplies';
import { generateNextReceiptNumber } from '@/lib/numbering';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'receivables', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض المديونيات المستحقة' },
      { status: 403 }
    );
  }

  try {
    const [allInvoices, safeRows, methodRows] = await Promise.all([
      db.query.invoices.findMany({
        with: { patient: true, doctor: true, specialty: true },
        orderBy: [desc(invoices.createdAt)],
      }),
      db
        .select()
        .from(safes)
        .where(and(eq(safes.isActive, true), eq(safes.isLinkedToAccounts, true)))
        .orderBy(safes.name),
      db.select().from(paymentMethods).where(eq(paymentMethods.isActive, true)),
    ]);

    const receivables = allInvoices
      .filter((inv) => {
        if (inv.status === 'CANCELLED' || inv.status === 'REFUNDED') return false;
        const total = Number(inv.totalAmount ?? 0);
        const paid = Number(inv.paidAmount ?? 0);
        return total - paid > 0.009;
      })
      .map((inv) => {
        const total = Number(inv.totalAmount ?? 0);
        const paid = Number(inv.paidAmount ?? 0);
        const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          patientId: inv.patientId,
          patientName: inv.patient?.fullName || 'مريض',
          patientPhone: inv.patient?.phone || '',
          patientFileNumber: inv.patient?.fileNumber || '',
          doctorName: inv.doctor?.fullName || '',
          specialtyName: inv.specialty?.name || '',
          totalAmount: total,
          paidAmount: paid,
          remaining,
          status: inv.status,
          createdAt: inv.createdAt,
        };
      });

    const allowSafeBalance = canViewSafeBalance(
      auth.dbUser.role,
      auth.dbUser.permissions
    );

    return NextResponse.json({
      receivables,
      safes: allowSafeBalance
        ? safeRows
        : safeRows.map((s) => ({ ...s, currentBalance: null })),
      paymentMethods: methodRows,
      canViewSafeBalance: allowSafeBalance,
    });
  } catch (error) {
    console.error('GET /api/finance/receivables error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل المديونيات المستحقة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const allowed =
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'receivables', 'create') ||
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'receivables', 'edit');
  if (!allowed) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تحصيل المديونيات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const invoiceId = String(body?.invoiceId ?? '').trim();
    const safeId = String(body?.safeId ?? '').trim();
    const amount = Math.round(Number(body?.amount ?? 0) * 100) / 100;
    const requestedMethodId = body?.paymentMethodId
      ? String(body.paymentMethodId).trim()
      : '';

    if (!invoiceId || !safeId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'يرجى تحديد الفاتورة والخزينة ومبلغ تحصيل صحيح' },
        { status: 400 }
      );
    }

    const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    if (!inv) {
      return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
    }
    if (inv.status === 'CANCELLED' || inv.status === 'REFUNDED') {
      return NextResponse.json(
        { error: 'لا يمكن التحصيل على فاتورة ملغاة أو مرتجعة' },
        { status: 400 }
      );
    }

    const remaining = Math.max(
      0,
      Math.round((Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0)) * 100) / 100
    );
    if (remaining <= 0) {
      return NextResponse.json({ error: 'هذه الفاتورة مسددة بالكامل بالفعل' }, { status: 400 });
    }
    if (amount > remaining + 0.01) {
      return NextResponse.json(
        { error: `المبلغ يتجاوز المتبقي المستحق (${remaining.toFixed(2)} EGP)` },
        { status: 400 }
      );
    }

    const [targetSafe] = await db.select().from(safes).where(eq(safes.id, safeId));
    if (!targetSafe || !targetSafe.isActive) {
      return NextResponse.json({ error: 'الخزينة المحددة غير متاحة' }, { status: 404 });
    }
    if (!targetSafe.isLinkedToAccounts) {
      return NextResponse.json(
        { error: 'لا يمكن تحصيل فاتورة في خزينة غير مرتبطة بالحسابات' },
        { status: 400 }
      );
    }

    let methodId = requestedMethodId;
    if (!methodId) {
      const [firstMethod] = await db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.isActive, true))
        .limit(1);
      if (firstMethod) {
        methodId = firstMethod.id;
      } else {
        const [createdMethod] = await db
          .insert(paymentMethods)
          .values({ name: 'نقداً', isActive: true })
          .returning();
        methodId = createdMethod.id;
      }
    }

    const applied = Math.min(amount, remaining);
    const newPaid = Math.round((Number(inv.paidAmount ?? 0) + applied) * 100) / 100;
    const nextStatus = newPaid + 0.01 >= Number(inv.totalAmount ?? 0) ? 'PAID' : 'PARTIAL';
    const result = await db.transaction(async (tx) => {
      const receiptNumber = await generateNextReceiptNumber(tx);
      const [payment] = await tx
        .insert(payments)
        .values({
          receiptNumber,
          invoiceId: inv.id,
          safeId: targetSafe.id,
          paymentMethodId: methodId,
          amount: applied,
        })
        .returning();

      const [updatedInv] = await tx
        .update(invoices)
        .set({ paidAmount: newPaid, status: nextStatus })
        .where(eq(invoices.id, inv.id))
        .returning();

      const before = Number(targetSafe.currentBalance ?? 0);
      const after = Math.round((before + applied) * 100) / 100;

      await tx
        .update(safes)
        .set({ currentBalance: after })
        .where(eq(safes.id, targetSafe.id));

      await tx.insert(safeTransactions).values({
        safeId: targetSafe.id,
        userId: auth.dbUser.id,
        type: 'INCOME',
        amount: applied,
        balanceBefore: before,
        balanceAfter: after,
        referenceId: inv.invoiceNumber,
        notes: `تحصيل مديونية فاتورة ${inv.invoiceNumber} (${receiptNumber})`,
      });

      if (updatedInv.status === 'PAID') {
        await lockDoctorInvoiceEarnings(tx, updatedInv.id);
        await settleInvoiceServiceSuppliesToStoreSafe(tx, {
          invoiceId: updatedInv.id,
          actorId: auth.dbUser.id,
          preferredSourceSafeId: targetSafe.id,
        });
      }

      return { payment, updatedInv };
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'COLLECT_RECEIVABLE',
      entity: 'Invoice',
      entityId: inv.id,
      newData: {
        invoiceNumber: inv.invoiceNumber,
        safeId: targetSafe.id,
        amount: applied,
        receiptNumber: result.payment.receiptNumber,
        nextStatus,
      },
    });

    revalidatePath('/dashboard/invoices/receivables');
    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/invoices/revenue-expenses');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/inventory/safe');
    revalidatePath('/dashboard/specialties/supplies');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/finance/statements');

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    console.error('POST /api/finance/receivables error:', error);
    return NextResponse.json(
      { error: 'تعذر تحصيل الدفعة من المديونية' },
      { status: 500 }
    );
  }
}
