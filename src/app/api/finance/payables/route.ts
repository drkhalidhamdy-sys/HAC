import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { inventoryInvoices, safes, safeTransactions } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'payables', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض مستحقات الموردين' },
      { status: 403 }
    );
  }

  try {
    const [invRows, safeRows] = await Promise.all([
      db
        .select()
        .from(inventoryInvoices)
        .orderBy(desc(inventoryInvoices.invoiceDate)),
      db.select().from(safes).where(eq(safes.isActive, true)).orderBy(safes.name),
    ]);

    const todayStartMs = new Date().setHours(0, 0, 0, 0);
    const dayMs = 24 * 60 * 60 * 1000;

    const purchaseInvoices = invRows
      .filter((i) => i.type === 'PURCHASE' && i.status === 'POSTED')
      .map((i) => {
        const total = Number(i.totalAmount ?? 0);
        const paid = Number(i.paidAmount ?? 0);
        const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
        const dueMs = i.dueDate ? new Date(i.dueDate).getTime() : null;
        const isOverdue =
          remaining > 0.009 &&
          dueMs !== null &&
          !Number.isNaN(dueMs) &&
          dueMs < todayStartMs;
        const overdueDays =
          isOverdue && dueMs !== null
            ? Math.max(1, Math.floor((todayStartMs - dueMs) / dayMs))
            : 0;
        return {
          id: i.id,
          invoiceNumber: i.invoiceNumber,
          supplierId: i.supplierId,
          supplierName: i.supplierName,
          invoiceDate: i.invoiceDate,
          dueDate: i.dueDate,
          isOverdue,
          overdueDays,
          paymentStatus: i.paymentStatus,
          totalAmount: total,
          paidAmount: paid,
          remaining,
          notes: i.notes,
        };
      });

    const unpaidInvoices = purchaseInvoices.filter((i) => i.remaining > 0.009);

    const supplierMap = new Map<
      string,
      { supplierName: string; totalBilled: number; totalPaid: number; remaining: number; invoiceCount: number }
    >();
    for (const inv of purchaseInvoices) {
      const key = inv.supplierName;
      const entry = supplierMap.get(key) ?? {
        supplierName: inv.supplierName,
        totalBilled: 0,
        totalPaid: 0,
        remaining: 0,
        invoiceCount: 0,
      };
      entry.totalBilled += inv.totalAmount;
      entry.totalPaid += inv.paidAmount;
      entry.remaining += inv.remaining;
      entry.invoiceCount += 1;
      supplierMap.set(key, entry);
    }

    const suppliers = Array.from(supplierMap.values()).sort(
      (a, b) => b.remaining - a.remaining
    );

    const sortedSafes = [...safeRows].sort((a, b) => {
      const aStore = a.type === 'STORE' ? 0 : 1;
      const bStore = b.type === 'STORE' ? 0 : 1;
      return aStore - bStore;
    });

    return NextResponse.json({
      payables: unpaidInvoices,
      allPurchaseInvoices: purchaseInvoices,
      suppliers,
      safes: sortedSafes,
    });
  } catch (error) {
    console.error('GET /api/finance/payables error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل مستحقات الموردين' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const allowed =
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'payables', 'create') ||
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'payables', 'edit');
  if (!allowed) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية سداد مستحقات الموردين' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const invoiceId = String(body?.invoiceId ?? '').trim();
    const safeId = String(body?.safeId ?? '').trim();
    const amount = Math.round(Number(body?.amount ?? 0) * 100) / 100;
    const notes = body?.notes ? String(body.notes).trim() : '';

    if (!invoiceId || !safeId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'يرجى تحديد فاتورة المورد والخزينة ومبلغ السداد' },
        { status: 400 }
      );
    }

    const [inv] = await db
      .select()
      .from(inventoryInvoices)
      .where(eq(inventoryInvoices.id, invoiceId));
    if (!inv || inv.status !== 'POSTED') {
      return NextResponse.json({ error: 'فاتورة المورد غير موجودة' }, { status: 404 });
    }

    const remaining = Math.max(
      0,
      Math.round((Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0)) * 100) / 100
    );
    if (remaining <= 0) {
      return NextResponse.json({ error: 'فاتورة المورد مسددة بالكامل بالفعل' }, { status: 400 });
    }
    if (amount > remaining + 0.01) {
      return NextResponse.json(
        { error: `مبلغ السداد يتجاوز المتبقي للمورد (${remaining.toFixed(2)} EGP)` },
        { status: 400 }
      );
    }

    const [targetSafe] = await db.select().from(safes).where(eq(safes.id, safeId));
    if (!targetSafe || !targetSafe.isActive) {
      return NextResponse.json({ error: 'الخزينة غير متاحة' }, { status: 404 });
    }

    const applied = Math.min(amount, remaining);
    const before = Number(targetSafe.currentBalance ?? 0);
    if (before < applied) {
      return NextResponse.json(
        { error: `رصيد الخزينة (${before.toFixed(2)} EGP) غير كافٍ لسداد المبلغ` },
        { status: 400 }
      );
    }

    const newPaid = Math.round((Number(inv.paidAmount ?? 0) + applied) * 100) / 100;
    const nextPaymentStatus =
      newPaid + 0.01 >= Number(inv.totalAmount ?? 0) ? 'PAID' : 'PARTIAL';

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(inventoryInvoices)
        .set({ paidAmount: newPaid, paymentStatus: nextPaymentStatus })
        .where(eq(inventoryInvoices.id, inv.id))
        .returning();

      const after = Math.round((before - applied) * 100) / 100;
      await tx
        .update(safes)
        .set({ currentBalance: after })
        .where(eq(safes.id, targetSafe.id));

      await tx.insert(safeTransactions).values({
        safeId: targetSafe.id,
        userId: auth.dbUser.id,
        type: 'EXPENSE',
        amount: applied,
        balanceBefore: before,
        balanceAfter: after,
        referenceId: inv.invoiceNumber,
        notes: `سداد مستحقات مورد: ${inv.supplierName} - فاتورة ${inv.invoiceNumber}${notes ? ` (${notes})` : ''}`,
      });

      return row;
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'PAY_SUPPLIER_INVOICE',
      entity: 'InventoryInvoice',
      entityId: inv.id,
      newData: {
        invoiceNumber: inv.invoiceNumber,
        supplierName: inv.supplierName,
        safeId: targetSafe.id,
        amount: applied,
        nextPaymentStatus,
      },
    });

    revalidatePath('/dashboard/invoices/payables');
    revalidatePath('/dashboard/inventory/invoices');
    revalidatePath('/dashboard/inventory/reports');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/treasury');

    return NextResponse.json({ success: true, invoice: updated }, { status: 201 });
  } catch (error) {
    console.error('POST /api/finance/payables error:', error);
    return NextResponse.json(
      { error: 'تعذر تسجيل دفعة المورد' },
      { status: 500 }
    );
  }
}
