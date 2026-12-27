import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  inventoryExternalSales,
  inventoryItems,
  inventoryMovements,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { checkDateLockStatus } from '@/lib/period-lock';
import { logAudit } from '@/lib/security';
import {
  EXTERNAL_SALE_PAYMENT_METHODS,
  type ExternalSaleLine,
} from '@/lib/inventory-types';

function round2(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

function generateExternalSaleInvoiceNo(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `EXT-SALE-${y}${m}${d}-${rand}`;
}

function paymentMethodLabel(method: string): string {
  return (
    EXTERNAL_SALE_PAYMENT_METHODS.find((m) => m.id === method)?.label ||
    method ||
    'نقدي'
  );
}

function revalidateExternalSalePaths() {
  revalidatePath('/dashboard/inventory/external-sales');
  revalidatePath('/dashboard/inventory/items');
  revalidatePath('/dashboard/inventory/safe');
  revalidatePath('/dashboard/inventory/reports');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard/safes');
}

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function resolveTargetSafeInTx(tx: DbTx, requestedSafeId: string | null) {
  if (requestedSafeId) {
    const [found] = await tx
      .select()
      .from(safes)
      .where(eq(safes.id, requestedSafeId))
      .limit(1);
    if (!found) {
      throw new Error('الخزينة المختارة للتحصيل غير موجودة');
    }
    if (!found.isActive) {
      throw new Error('الخزينة المختارة مغلقة حالياً ولا يمكن التحصيل إليها');
    }
    return found;
  }

  // Default to active STORE safe (خزينة المخزن)
  const storeSafeRows = await tx
    .select()
    .from(safes)
    .where(eq(safes.type, 'STORE'))
    .orderBy(asc(safes.createdAt));

  let storeSafe = storeSafeRows.find((s) => s.isActive) || storeSafeRows[0] || null;
  if (!storeSafe) {
    const [created] = await tx
      .insert(safes)
      .values({
        name: 'خزينة المخزن',
        type: 'STORE',
        currentBalance: 0,
        isLinkedToAccounts: true,
        isActive: true,
        notes: 'خزينة مستقلة لحسابات ومشتريات وتوريدات المخزن',
      })
      .returning();
    storeSafe = created;
  } else if (!storeSafe.isActive) {
    throw new Error('خزينة المخزن مغلقة حالياً ولا يمكن التحصيل إليها');
  }
  return storeSafe;
}

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'external-sales', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [salesRows, itemRows, safeRows] = await Promise.all([
      db
        .select()
        .from(inventoryExternalSales)
        .orderBy(desc(inventoryExternalSales.saleDate), desc(inventoryExternalSales.createdAt)),
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.isActive, true))
        .orderBy(inventoryItems.name),
      db
        .select()
        .from(safes)
        .orderBy(asc(safes.createdAt), asc(safes.name)),
    ]);

    const safeMap = new Map(safeRows.map((s) => [s.id, s.name]));
    const storeSafe =
      safeRows.find((s) => s.type === 'STORE' && s.isActive) ||
      safeRows.find((s) => s.type === 'STORE') ||
      null;

    // Sort active safes with Store Safe first so it's always the default choice
    const activeSafes = safeRows
      .filter((s) => s.isActive)
      .sort((a, b) => {
        if (a.type === 'STORE' && b.type !== 'STORE') return -1;
        if (a.type !== 'STORE' && b.type === 'STORE') return 1;
        return a.name.localeCompare(b.name, 'ar');
      });

    return NextResponse.json({
      sales: salesRows.map((row) => ({
        ...row,
        targetSafeName: row.targetSafeId ? safeMap.get(row.targetSafeId) || null : null,
      })),
      items: itemRows,
      storeSafe: storeSafe
        ? {
            id: storeSafe.id,
            name: storeSafe.name,
            type: storeSafe.type,
            currentBalance: Number(storeSafe.currentBalance ?? 0),
          }
        : null,
      safes: activeSafes.map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        currentBalance: Number(s.currentBalance ?? 0),
      })),
    });
  } catch (error) {
    console.error('GET /api/inventory/external-sales error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب فواتير البيع الخارجي' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'external-sales', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const customerName = String(body?.customerName ?? '').trim().slice(0, 200);
    const customerPhone = body?.customerPhone
      ? String(body.customerPhone).trim().slice(0, 40)
      : null;
    const customerAddress = body?.customerAddress
      ? String(body.customerAddress).trim().slice(0, 300)
      : null;
    const notes = body?.notes ? String(body.notes).trim().slice(0, 1000) : null;
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const targetSafeIdInput =
      typeof body?.targetSafeId === 'string' && body.targetSafeId.trim()
        ? body.targetSafeId.trim()
        : null;

    if (!customerName) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الجهة أو العميل الخارجي' },
        { status: 400 }
      );
    }

    if (rawItems.length === 0 || rawItems.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إضافة صنف واحد على الأقل (الحد الأقصى 200 صنف في الفاتورة)' },
        { status: 400 }
      );
    }

    const allowedMethods = new Set(['CASH', 'TRANSFER', 'CARD', 'DEFERRED']);
    const paymentMethod = allowedMethods.has(String(body?.paymentMethod || '').toUpperCase())
      ? String(body.paymentMethod).toUpperCase()
      : 'CASH';

    let saleDate = new Date();
    if (body?.saleDate) {
      const parsed = new Date(String(body.saleDate));
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: 'تاريخ فاتورة البيع الخارجي غير صالح' },
          { status: 400 }
        );
      }
      saleDate = parsed;
    }

    const parsedDiscount = round2(Number(body?.discount ?? 0));
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      return NextResponse.json(
        { error: 'قيمة الخصم يجب أن تكون صفراً أو أكبر' },
        { status: 400 }
      );
    }

    const rawPaidInput =
      body?.paidAmount !== undefined && body?.paidAmount !== ''
        ? Number(body.paidAmount)
        : null;

    if (rawPaidInput !== null && (!Number.isFinite(rawPaidInput) || rawPaidInput < 0)) {
      return NextResponse.json(
        { error: 'المبلغ المدفوع غير صالح' },
        { status: 400 }
      );
    }

    if (paymentMethod !== 'DEFERRED' && (rawPaidInput === null || rawPaidInput > 0)) {
      const lockCheck = await checkDateLockStatus({
        targetDate: saleDate,
        safeId: targetSafeIdInput,
      });
      if (lockCheck.isLocked) {
        return NextResponse.json(
          {
            error: lockCheck.lockReason,
            code: 'PERIOD_LOCKED',
            lockedUntilDate: lockCheck.lockedUntilDate,
          },
          { status: 423 }
        );
      }
    }

    const result = await db.transaction(async (tx) => {
      const normalizedLines: ExternalSaleLine[] = [];
      const requestedByItem = new Map<string, number>();
      const itemCache = new Map<string, typeof inventoryItems.$inferSelect>();

      for (const line of rawItems) {
        const itemId = String(line?.itemId ?? '').trim();
        const qty = Number(line?.qty ?? 0);
        if (!itemId || !Number.isFinite(qty) || qty <= 0) {
          throw new Error('يوجد صنف بكمية غير صالحة — يجب أن تكون الكمية أكبر من صفر');
        }

        let item = itemCache.get(itemId);
        if (!item) {
          const [found] = await tx
            .select()
            .from(inventoryItems)
            .where(eq(inventoryItems.id, itemId));
          if (!found) {
            throw new Error('أحد الأصناف المختارة غير موجود بالمخزن');
          }
          item = found;
          itemCache.set(itemId, found);
        }

        const customUnitPrice =
          line?.unitPrice !== undefined && line?.unitPrice !== ''
            ? Number(line.unitPrice)
            : Number(item.unitCost ?? 0);
        if (!Number.isFinite(customUnitPrice) || customUnitPrice < 0) {
          throw new Error(`سعر البيع للصنف (${item.name}) غير صالح`);
        }

        const totalRequested = round2((requestedByItem.get(itemId) || 0) + qty);
        if (item.mainStockQty < totalRequested) {
          throw new Error(
            `الرصيد المتاح من (${item.name}) هو ${item.mainStockQty} ${item.unit} فقط ولا يكفي لبيع ${totalRequested}`
          );
        }
        requestedByItem.set(itemId, totalRequested);

        const baseUnitCost = round2(Number(item.unitCost ?? 0));
        const baseTotalCost = round2(qty * baseUnitCost);
        const unitPrice = round2(customUnitPrice);
        const totalPrice = round2(qty * unitPrice);

        normalizedLines.push({
          itemId: item.id,
          itemName: item.name,
          sku: item.sku,
          unit: item.unit,
          qty: round2(qty),
          baseUnitCost,
          baseTotalCost,
          unitPrice,
          totalPrice,
        });
      }

      const subtotal = round2(
        normalizedLines.reduce((sum, l) => sum + l.totalPrice, 0)
      );
      const totalCost = round2(
        normalizedLines.reduce((sum, l) => sum + l.baseTotalCost, 0)
      );

      if (parsedDiscount > subtotal) {
        throw new Error('قيمة الخصم لا يمكن أن تتجاوز إجمالي الفاتورة');
      }

      const totalAmount = round2(subtotal - parsedDiscount);
      const paidAmount =
        paymentMethod === 'DEFERRED'
          ? 0
          : rawPaidInput === null
            ? totalAmount
            : round2(rawPaidInput);

      if (paidAmount > totalAmount) {
        throw new Error('المبلغ المدفوع لا يمكن أن يتجاوز صافي قيمة الفاتورة');
      }

      const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
        totalAmount <= 0 || paidAmount >= totalAmount
          ? 'PAID'
          : paidAmount > 0
            ? 'PARTIAL'
            : 'UNPAID';

      const invoiceNumber = generateExternalSaleInvoiceNo();

      let targetSafe: typeof safes.$inferSelect | null = null;
      if (paidAmount > 0) {
        targetSafe = await resolveTargetSafeInTx(tx, targetSafeIdInput);
      } else if (targetSafeIdInput) {
        const [found] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, targetSafeIdInput))
          .limit(1);
        targetSafe = found || null;
      }

      const [created] = await tx
        .insert(inventoryExternalSales)
        .values({
          invoiceNumber,
          customerName,
          customerPhone,
          customerAddress,
          saleDate,
          itemsJson: normalizedLines,
          subtotal,
          discount: parsedDiscount,
          totalAmount,
          totalCost,
          paidAmount,
          paymentStatus,
          paymentMethod,
          targetSafeId: targetSafe?.id ?? null,
          status: 'POSTED',
          notes,
          createdById: auth.dbUser!.id,
        })
        .returning();

      // Deduct stock and log inventory movements
      const runningBalance = new Map<string, number>();
      for (const [itemId, item] of itemCache.entries()) {
        runningBalance.set(itemId, item.mainStockQty);
      }

      for (const line of normalizedLines) {
        const before = runningBalance.get(line.itemId) ?? 0;
        const after = round2(before - line.qty);
        runningBalance.set(line.itemId, after);

        await tx
          .update(inventoryItems)
          .set({ mainStockQty: after, updatedAt: new Date() })
          .where(eq(inventoryItems.id, line.itemId));

        await tx.insert(inventoryMovements).values({
          itemId: line.itemId,
          itemName: line.itemName,
          movementType: 'EXTERNAL_SALE_OUT',
          quantityDelta: -line.qty,
          balanceBefore: before,
          balanceAfter: after,
          unitCost: line.baseUnitCost,
          referenceType: 'EXTERNAL_SALE',
          referenceId: created.id,
          notes: `فاتورة بيع خارجي (${invoiceNumber}) — ${customerName} — سعر البيع ${line.unitPrice.toFixed(2)} ج.م`,
          createdById: auth.dbUser!.id,
        });
      }

      // Deposit paid amount into Store Safe (or selected safe)
      if (paidAmount > 0 && targetSafe) {
        const safeBefore = round2(Number(targetSafe.currentBalance ?? 0));
        const safeAfter = round2(safeBefore + paidAmount);

        await tx
          .update(safes)
          .set({ currentBalance: safeAfter })
          .where(eq(safes.id, targetSafe.id));

        await tx.insert(safeTransactions).values({
          safeId: targetSafe.id,
          userId: auth.dbUser!.id,
          type: 'INCOME',
          amount: paidAmount,
          balanceBefore: safeBefore,
          balanceAfter: safeAfter,
          referenceId: invoiceNumber,
          notes: `تحصيل فاتورة بيع خارجي (${invoiceNumber}) — ${customerName} (${paymentMethodLabel(paymentMethod)})`,
        });
      }

      return {
        sale: {
          ...created,
          targetSafeName: targetSafe?.name ?? null,
        },
      };
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_INVENTORY_EXTERNAL_SALE',
      entity: 'InventoryExternalSale',
      entityId: result.sale.id,
      newData: result.sale,
    });

    revalidateExternalSalePaths();

    return NextResponse.json({ sale: result.sale }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/inventory/external-sales error:', error);
    const msg =
      error instanceof Error ? error.message : 'تعذر حفظ فاتورة البيع الخارجي';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'external-sales', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const action = String(body?.action ?? '').trim().toUpperCase();

    if (!id || (action !== 'CANCEL' && action !== 'COLLECT_PAYMENT')) {
      return NextResponse.json(
        { error: 'بيانات الإجراء على فاتورة البيع الخارجي غير صحيحة' },
        { status: 400 }
      );
    }

    if (action === 'COLLECT_PAYMENT') {
      const amountInput = round2(Number(body?.amount ?? 0));
      const targetSafeIdInput =
        typeof body?.targetSafeId === 'string' && body.targetSafeId.trim()
          ? body.targetSafeId.trim()
          : null;
      const paymentMethod = String(body?.paymentMethod || 'CASH').toUpperCase();

      if (!Number.isFinite(amountInput) || amountInput <= 0) {
        return NextResponse.json(
          { error: 'يرجى إدخال مبلغ تحصيل صحيح أكبر من صفر' },
          { status: 400 }
        );
      }

      let paymentDate = new Date();
      if (body?.paymentDate) {
        const parsed = new Date(String(body.paymentDate));
        if (!Number.isNaN(parsed.getTime())) {
          paymentDate = parsed;
        }
      }

      const lockCheck = await checkDateLockStatus({
        targetDate: paymentDate,
        safeId: targetSafeIdInput,
      });
      if (lockCheck.isLocked) {
        return NextResponse.json(
          {
            error: lockCheck.lockReason,
            code: 'PERIOD_LOCKED',
            lockedUntilDate: lockCheck.lockedUntilDate,
          },
          { status: 423 }
        );
      }

      const collected = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(inventoryExternalSales)
          .where(eq(inventoryExternalSales.id, id));
        if (!existing) {
          throw new Error('فاتورة البيع الخارجي غير موجودة');
        }
        if (existing.status !== 'POSTED') {
          throw new Error('لا يمكن تحصيل دفعة لفاتورة ملغاة');
        }

        const remaining = round2(
          Math.max(0, Number(existing.totalAmount || 0) - Number(existing.paidAmount || 0))
        );
        if (remaining <= 0) {
          throw new Error('تم تحصيل كامل قيمة هذه الفاتورة مسبقاً');
        }
        if (amountInput > remaining + 0.001) {
          throw new Error(
            `مبلغ التحصيل (${amountInput.toFixed(2)}) أكبر من المتبقي (${remaining.toFixed(2)})`
          );
        }

        const targetSafe = await resolveTargetSafeInTx(
          tx,
          targetSafeIdInput || existing.targetSafeId || null
        );

        const safeBefore = round2(Number(targetSafe.currentBalance ?? 0));
        const safeAfter = round2(safeBefore + amountInput);

        await tx
          .update(safes)
          .set({ currentBalance: safeAfter })
          .where(eq(safes.id, targetSafe.id));

        await tx.insert(safeTransactions).values({
          safeId: targetSafe.id,
          userId: auth.dbUser!.id,
          type: 'INCOME',
          amount: amountInput,
          balanceBefore: safeBefore,
          balanceAfter: safeAfter,
          referenceId: existing.invoiceNumber,
          notes: `تحصيل دفعة فاتورة بيع خارجي (${existing.invoiceNumber}) — ${existing.customerName} (${paymentMethodLabel(paymentMethod)})`,
        });

        const nextPaid = round2(Number(existing.paidAmount || 0) + amountInput);
        const nextPaymentStatus: 'PAID' | 'PARTIAL' =
          nextPaid >= Number(existing.totalAmount || 0) - 0.001 ? 'PAID' : 'PARTIAL';

        const [updatedRow] = await tx
          .update(inventoryExternalSales)
          .set({
            paidAmount: nextPaid,
            paymentStatus: nextPaymentStatus,
            targetSafeId: targetSafe.id,
          })
          .where(eq(inventoryExternalSales.id, id))
          .returning();

        return {
          ...updatedRow,
          targetSafeName: targetSafe.name,
        };
      });

      await logAudit({
        userId: auth.dbUser!.id,
        action: 'COLLECT_INVENTORY_EXTERNAL_SALE_PAYMENT',
        entity: 'InventoryExternalSale',
        entityId: id,
        newData: collected,
      });

      revalidateExternalSalePaths();

      return NextResponse.json({ sale: collected });
    }

    // CANCEL action
    const [cancelPreview] = await db
      .select()
      .from(inventoryExternalSales)
      .where(eq(inventoryExternalSales.id, id))
      .limit(1);

    if (!cancelPreview) {
      return NextResponse.json(
        { error: 'فاتورة البيع الخارجي غير موجودة' },
        { status: 404 }
      );
    }

    if (cancelPreview.status === 'POSTED' && Number(cancelPreview.paidAmount || 0) > 0) {
      const cancelLock = await checkDateLockStatus({
        targetDate: cancelPreview.saleDate,
        safeId: cancelPreview.targetSafeId,
      });
      if (cancelLock.isLocked) {
        return NextResponse.json(
          {
            error: 'لا يمكن إلغاء فاتورة بيع خارجي ضمن فترة محاسبية مقفلة.',
            code: 'PERIOD_LOCKED',
            lockedUntilDate: cancelLock.lockedUntilDate,
          },
          { status: 423 }
        );
      }
    }

    const cancelled = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(inventoryExternalSales)
        .where(eq(inventoryExternalSales.id, id));

      if (!existing) {
        throw new Error('فاتورة البيع الخارجي غير موجودة');
      }
      if (existing.status === 'CANCELLED') {
        throw new Error('تم إلغاء هذه الفاتورة مسبقاً');
      }

      const [updatedRow] = await tx
        .update(inventoryExternalSales)
        .set({ status: 'CANCELLED' })
        .where(eq(inventoryExternalSales.id, id))
        .returning();

      // Return sold stock to inventory
      const lines = Array.isArray(existing.itemsJson)
        ? (existing.itemsJson as ExternalSaleLine[])
        : [];

      for (const line of lines) {
        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.id, line.itemId));
        if (!item) continue;

        const before = item.mainStockQty;
        const after = round2(before + Number(line.qty || 0));

        await tx
          .update(inventoryItems)
          .set({ mainStockQty: after, updatedAt: new Date() })
          .where(eq(inventoryItems.id, item.id));

        await tx.insert(inventoryMovements).values({
          itemId: item.id,
          itemName: item.name,
          movementType: 'EXTERNAL_SALE_RETURN',
          quantityDelta: Number(line.qty || 0),
          balanceBefore: before,
          balanceAfter: after,
          unitCost: Number(line.baseUnitCost ?? item.unitCost ?? 0),
          referenceType: 'EXTERNAL_SALE_CANCEL',
          referenceId: existing.id,
          notes: `إلغاء فاتورة بيع خارجي (${existing.invoiceNumber}) — إرجاع الكمية للمخزن`,
          createdById: auth.dbUser!.id,
        });
      }

      // Reverse collected amount from safe if any was paid
      const paidToReverse = round2(Number(existing.paidAmount || 0));
      if (paidToReverse > 0 && existing.targetSafeId) {
        const [safe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, existing.targetSafeId))
          .limit(1);

        if (safe) {
          const before = round2(Number(safe.currentBalance ?? 0));
          const after = round2(before - paidToReverse);

          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, safe.id));

          await tx.insert(safeTransactions).values({
            safeId: safe.id,
            userId: auth.dbUser!.id,
            type: 'REFUND',
            amount: paidToReverse,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: `REV-${existing.invoiceNumber}`,
            notes: `عكس تحصيل لإلغاء فاتورة بيع خارجي (${existing.invoiceNumber}) — ${existing.customerName}`,
          });
        }
      }

      return updatedRow;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CANCEL_INVENTORY_EXTERNAL_SALE',
      entity: 'InventoryExternalSale',
      entityId: id,
      newData: cancelled,
    });

    revalidateExternalSalePaths();

    return NextResponse.json({ sale: cancelled });
  } catch (error: unknown) {
    console.error('PATCH /api/inventory/external-sales error:', error);
    const msg =
      error instanceof Error
        ? error.message
        : 'تعذر تنفيذ الإجراء على فاتورة البيع الخارجي';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
