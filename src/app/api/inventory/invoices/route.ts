import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  inventoryInvoices,
  inventoryItems,
  inventoryMovements,
  inventorySuppliers,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { InventoryInvoiceLine } from '@/lib/inventory-types';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'invoices', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [invoices, suppliers, items, safeRows] = await Promise.all([
      db.select().from(inventoryInvoices).orderBy(desc(inventoryInvoices.invoiceDate)),
      db.select().from(inventorySuppliers).where(eq(inventorySuppliers.isActive, true)),
      db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
      db
        .select()
        .from(safes)
        .where(eq(safes.isActive, true))
        .orderBy(asc(safes.createdAt), asc(safes.name)),
    ]);

    const sortedSafes = [...safeRows].sort((a, b) => {
      const aStore = a.type === 'STORE' ? 0 : 1;
      const bStore = b.type === 'STORE' ? 0 : 1;
      return aStore - bStore;
    });

    return NextResponse.json({ invoices, suppliers, items, safes: sortedSafes });
  } catch (error) {
    console.error('GET /api/inventory/invoices error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب فواتير المخزن' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'invoices', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const type: 'PURCHASE' | 'RETURN' = body?.type === 'RETURN' ? 'RETURN' : 'PURCHASE';
    const rawLines = Array.isArray(body?.items) ? body.items : [];
    const safeId = body?.safeId ? String(body.safeId).trim() : '';

    if (rawLines.length === 0) {
      return NextResponse.json(
        { error: 'يرجى إضافة صنف واحد على الأقل في الفاتورة' },
        { status: 400 }
      );
    }

    let supplierId: string | null = body?.supplierId ? String(body.supplierId).trim() : null;
    let supplierName = String(body?.supplierName ?? '').trim();

    if (supplierId) {
      const [sup] = await db
        .select()
        .from(inventorySuppliers)
        .where(eq(inventorySuppliers.id, supplierId));
      if (sup) {
        supplierName = sup.name;
      } else {
        supplierId = null;
      }
    }
    if (!supplierName) {
      supplierName = 'مورد نقدي مباشر';
    }

    const invoiceDate = body?.invoiceDate ? new Date(String(body.invoiceDate)) : new Date();
    const validDate = !Number.isNaN(invoiceDate.getTime()) ? invoiceDate : new Date();
    const rawDueDate = body?.dueDate ? new Date(String(body.dueDate)) : null;
    const validDueDate =
      rawDueDate && !Number.isNaN(rawDueDate.getTime()) ? rawDueDate : null;
    const notes = body?.notes ? String(body.notes).trim() : null;
    const prefix = type === 'RETURN' ? 'RET' : 'PUR';
    const invoiceNumber =
      String(body?.invoiceNumber ?? '').trim() ||
      `${prefix}-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

    const createdInvoice = await db.transaction(async (tx) => {
      const lines: InventoryInvoiceLine[] = [];
      let totalAmount = 0;

      for (const line of rawLines) {
        const itemId = String(line?.itemId ?? '').trim();
        const qty = Number(line?.qty ?? 0);
        const unitCost = Math.max(0, Number(line?.unitCost ?? 0));

        if (!itemId || !Number.isFinite(qty) || qty <= 0) {
          throw new Error('تأكد من اختيار الصنف وإدخال كمية صحيحة أكبر من صفر');
        }

        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.id, itemId));

        if (!item) {
          throw new Error('أحد الأصناف المختارة غير موجود بالمخزن');
        }

        const delta = type === 'RETURN' ? -qty : qty;
        const nextQty = Number((item.mainStockQty + delta).toFixed(2));
        if (nextQty < 0) {
          throw new Error(
            `الرصيد الحالي للصنف (${item.name}) هو ${item.mainStockQty} فقط ولا يكفي لعمل مرتجع بكمية ${qty}`
          );
        }

        const lineTotal = Number((qty * unitCost).toFixed(2));
        totalAmount = Number((totalAmount + lineTotal).toFixed(2));

        lines.push({
          itemId: item.id,
          itemName: item.name,
          sku: item.sku,
          unit: item.unit,
          qty,
          unitCost,
          totalCost: lineTotal,
        });

        await tx
          .update(inventoryItems)
          .set({
            mainStockQty: nextQty,
            unitCost: type === 'PURCHASE' && unitCost > 0 ? unitCost : item.unitCost,
            updatedAt: new Date(),
          })
          .where(eq(inventoryItems.id, item.id));

        await tx.insert(inventoryMovements).values({
          itemId: item.id,
          itemName: item.name,
          movementType: type === 'RETURN' ? 'RETURN_OUT' : 'PURCHASE_IN',
          quantityDelta: delta,
          balanceBefore: item.mainStockQty,
          balanceAfter: nextQty,
          unitCost,
          referenceType: type === 'RETURN' ? 'INVENTORY_RETURN' : 'INVENTORY_PURCHASE',
          referenceId: invoiceNumber,
          notes: `${type === 'RETURN' ? 'مرتجع مشتريات' : 'فاتورة مشتريات'} رقم ${invoiceNumber} - ${supplierName}`,
          createdById: auth.dbUser!.id,
        });
      }

      const rawPaid =
        body?.paidAmount !== undefined ? Number(body.paidAmount) : totalAmount;
      const paidAmount = Math.min(totalAmount, Math.max(0, Number.isFinite(rawPaid) ? rawPaid : 0));
      const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
        paidAmount >= totalAmount
          ? 'PAID'
          : paidAmount > 0
            ? 'PARTIAL'
            : 'UNPAID';

      const [inv] = await tx
        .insert(inventoryInvoices)
        .values({
          invoiceNumber,
          type,
          supplierId,
          supplierName,
          invoiceDate: validDate,
          dueDate: validDueDate,
          status: 'POSTED',
          paymentStatus,
          totalAmount,
          paidAmount,
          itemsJson: lines,
          notes,
          createdById: auth.dbUser!.id,
        })
        .returning();

      if (paidAmount > 0 && safeId) {
        const [targetSafe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, safeId));
        if (!targetSafe || !targetSafe.isActive) {
          throw new Error('الخزينة المختارة غير موجودة أو غير نشطة');
        }
        const before = Number(targetSafe.currentBalance ?? 0);
        const after =
          type === 'RETURN'
            ? Number((before + paidAmount).toFixed(2))
            : Number((before - paidAmount).toFixed(2));

        await tx
          .update(safes)
          .set({ currentBalance: after })
          .where(eq(safes.id, targetSafe.id));

        await tx.insert(safeTransactions).values({
          safeId: targetSafe.id,
          userId: auth.dbUser!.id,
          type: type === 'RETURN' ? 'INCOME' : 'EXPENSE',
          amount: paidAmount,
          balanceBefore: before,
          balanceAfter: after,
          referenceId: invoiceNumber,
          notes:
            type === 'RETURN'
              ? `[مرتجع مخزن] استرداد مرتجع مشتريات ${invoiceNumber} - ${supplierName}`
              : `[مشتريات مخزن] سداد فاتورة مشتريات ${invoiceNumber} - ${supplierName}`,
        });
      }

      return inv;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: type === 'RETURN' ? 'CREATE_INVENTORY_RETURN' : 'CREATE_INVENTORY_PURCHASE',
      entity: 'InventoryInvoice',
      entityId: createdInvoice.id,
      newData: createdInvoice,
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/invoices/payables');
    revalidatePath('/dashboard/inventory/reports');

    return NextResponse.json({ invoice: createdInvoice }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/inventory/invoices error:', error);
    const msg = error instanceof Error ? error.message : 'تعذر تسجيل الفاتورة';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'invoices', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const safeId = body?.safeId ? String(body.safeId).trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرّف الفاتورة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventoryInvoices)
      .where(eq(inventoryInvoices.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
    }

    const paidAmount = Math.min(
      existing.totalAmount,
      Math.max(0, Number(body?.paidAmount ?? existing.paidAmount) || 0)
    );
    const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
      paidAmount >= existing.totalAmount
        ? 'PAID'
        : paidAmount > 0
          ? 'PARTIAL'
          : 'UNPAID';

    const deltaPaid = Number((paidAmount - Number(existing.paidAmount ?? 0)).toFixed(2));

    const nextDueDate =
      body?.dueDate !== undefined
        ? body.dueDate
          ? (() => {
              const d = new Date(String(body.dueDate));
              return !Number.isNaN(d.getTime()) ? d : existing.dueDate;
            })()
          : null
        : existing.dueDate;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(inventoryInvoices)
        .set({
          paidAmount,
          paymentStatus,
          dueDate: nextDueDate,
          notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        })
        .where(eq(inventoryInvoices.id, id))
        .returning();

      if (deltaPaid > 0 && safeId && existing.type === 'PURCHASE') {
        const [targetSafe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, safeId));
        if (!targetSafe || !targetSafe.isActive) {
          throw new Error('الخزينة المختارة غير موجودة أو غير نشطة');
        }
        const before = Number(targetSafe.currentBalance ?? 0);
        const after = Number((before - deltaPaid).toFixed(2));
        await tx
          .update(safes)
          .set({ currentBalance: after })
          .where(eq(safes.id, targetSafe.id));

        await tx.insert(safeTransactions).values({
          safeId: targetSafe.id,
          userId: auth.dbUser!.id,
          type: 'EXPENSE',
          amount: deltaPaid,
          balanceBefore: before,
          balanceAfter: after,
          referenceId: existing.invoiceNumber,
          notes: `[مشتريات مخزن] سداد دفعة فاتورة ${existing.invoiceNumber} - ${existing.supplierName}`,
        });
      }

      return row;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_INVENTORY_INVOICE_PAYMENT',
      entity: 'InventoryInvoice',
      entityId: id,
      oldData: { paidAmount: existing.paidAmount, paymentStatus: existing.paymentStatus },
      newData: { paidAmount: updated.paidAmount, paymentStatus: updated.paymentStatus, safeId: safeId || null },
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/invoices/payables');
    revalidatePath('/dashboard/inventory/reports');

    return NextResponse.json({ invoice: updated });
  } catch (error: unknown) {
    console.error('PATCH /api/inventory/invoices error:', error);
    const msg = error instanceof Error ? error.message : 'تعذر تحديث حالة السداد';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
