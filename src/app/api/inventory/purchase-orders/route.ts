import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  inventoryInvoices,
  inventoryItems,
  inventoryMovements,
  inventoryPurchaseOrders,
  inventorySuppliers,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { InventoryInvoiceLine, PurchaseOrderLine } from '@/lib/inventory-types';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'purchase-orders', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [orders, suppliers, items] = await Promise.all([
      db
        .select()
        .from(inventoryPurchaseOrders)
        .orderBy(desc(inventoryPurchaseOrders.createdAt)),
      db.select().from(inventorySuppliers).where(eq(inventorySuppliers.isActive, true)),
      db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
    ]);

    return NextResponse.json({ orders, suppliers, items });
  } catch (error) {
    console.error('GET /api/inventory/purchase-orders error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب طلبات الشراء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'purchase-orders', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: 'يرجى إضافة صنف واحد على الأقل لطلب الشراء' },
        { status: 400 }
      );
    }

    let supplierId: string | null = body?.supplierId ? String(body.supplierId).trim() : null;
    let supplierName: string | null = body?.supplierName
      ? String(body.supplierName).trim()
      : null;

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

    const lines: PurchaseOrderLine[] = [];
    let totalEstimated = 0;

    for (const row of rawItems) {
      const itemId = String(row?.itemId ?? '').trim();
      const requestedQty = Number(row?.requestedQty ?? 0);
      const estimatedUnitCost = Math.max(0, Number(row?.estimatedUnitCost ?? 0));

      if (!itemId || !Number.isFinite(requestedQty) || requestedQty <= 0) {
        return NextResponse.json(
          { error: 'يرجى اختيار الأصناف وإدخال كميات مطلوبة صحيحة' },
          { status: 400 }
        );
      }

      const [item] = await db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.id, itemId));
      if (!item) {
        return NextResponse.json(
          { error: 'أحد الأصناف المختارة غير موجود بالمخزن' },
          { status: 404 }
        );
      }

      const cost = estimatedUnitCost > 0 ? estimatedUnitCost : item.unitCost;
      const estimatedTotal = Number((requestedQty * cost).toFixed(2));
      totalEstimated = Number((totalEstimated + estimatedTotal).toFixed(2));

      lines.push({
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        requestedQty,
        estimatedUnitCost: cost,
        estimatedTotal,
      });
    }

    const priority: 'NORMAL' | 'URGENT' =
      body?.priority === 'URGENT' ? 'URGENT' : 'NORMAL';
    const expectedDate = body?.expectedDate ? new Date(String(body.expectedDate)) : null;
    const validExpected =
      expectedDate && !Number.isNaN(expectedDate.getTime()) ? expectedDate : null;
    const orderNumber = `PO-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;

    const [order] = await db
      .insert(inventoryPurchaseOrders)
      .values({
        orderNumber,
        supplierId,
        supplierName: supplierName || 'غير محدد بعد',
        status: 'PENDING',
        priority,
        expectedDate: validExpected,
        totalEstimated,
        itemsJson: lines,
        notes: body?.notes ? String(body.notes).trim() : null,
        requestedById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_PURCHASE_ORDER',
      entity: 'InventoryPurchaseOrder',
      entityId: order.id,
      newData: order,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('POST /api/inventory/purchase-orders error:', error);
    return NextResponse.json(
      { error: 'تعذر إنشاء طلب الشراء' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'purchase-orders', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const nextStatus = String(body?.status ?? '').trim();
    const validStatuses = ['PENDING', 'APPROVED', 'ORDERED', 'RECEIVED', 'REJECTED'];

    if (!id || !validStatuses.includes(nextStatus)) {
      return NextResponse.json(
        { error: 'بيانات تحديث طلب الشراء غير صحيحة' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(inventoryPurchaseOrders)
      .where(eq(inventoryPurchaseOrders.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'طلب الشراء غير موجود' }, { status: 404 });
    }

    if (existing.status === 'RECEIVED') {
      return NextResponse.json(
        { error: 'تم استلام هذا الطلب وإضافته للمخزن مسبقاً' },
        { status: 400 }
      );
    }

    const updatedOrder = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(inventoryPurchaseOrders)
        .set({
          status: nextStatus,
          approvedById:
            nextStatus === 'APPROVED' || nextStatus === 'RECEIVED'
              ? auth.dbUser!.id
              : existing.approvedById,
          notes:
            body?.notes !== undefined
              ? String(body.notes).trim() || existing.notes
              : existing.notes,
          updatedAt: new Date(),
        })
        .where(eq(inventoryPurchaseOrders.id, id))
        .returning();

      // Receiving a PO automatically adds stock, logs movements, and creates a linked purchase invoice
      if (nextStatus === 'RECEIVED') {
        const poLines = Array.isArray(existing.itemsJson)
          ? (existing.itemsJson as PurchaseOrderLine[])
          : [];
        const invoiceLines: InventoryInvoiceLine[] = [];
        let invoiceTotal = 0;
        const invoiceNumber = `PUR-${existing.orderNumber}`;

        for (const line of poLines) {
          const [item] = await tx
            .select()
            .from(inventoryItems)
            .where(eq(inventoryItems.id, line.itemId));
          if (!item) continue;

          const qty = Number(line.requestedQty || 0);
          const unitCost = Number(line.estimatedUnitCost || item.unitCost || 0);
          if (qty <= 0) continue;

          const nextQty = Number((item.mainStockQty + qty).toFixed(2));
          const totalCost = Number((qty * unitCost).toFixed(2));
          invoiceTotal = Number((invoiceTotal + totalCost).toFixed(2));

          invoiceLines.push({
            itemId: item.id,
            itemName: item.name,
            sku: item.sku,
            unit: item.unit,
            qty,
            unitCost,
            totalCost,
          });

          await tx
            .update(inventoryItems)
            .set({
              mainStockQty: nextQty,
              unitCost: unitCost > 0 ? unitCost : item.unitCost,
              updatedAt: new Date(),
            })
            .where(eq(inventoryItems.id, item.id));

          await tx.insert(inventoryMovements).values({
            itemId: item.id,
            itemName: item.name,
            movementType: 'PURCHASE_IN',
            quantityDelta: qty,
            balanceBefore: item.mainStockQty,
            balanceAfter: nextQty,
            unitCost,
            referenceType: 'PURCHASE_ORDER',
            referenceId: existing.orderNumber,
            notes: `استلام طلب شراء رقم ${existing.orderNumber}`,
            createdById: auth.dbUser!.id,
          });
        }

        if (invoiceLines.length > 0) {
          await tx.insert(inventoryInvoices).values({
            invoiceNumber,
            type: 'PURCHASE',
            supplierId: existing.supplierId,
            supplierName: existing.supplierName || 'مورد مباشر',
            invoiceDate: new Date(),
            status: 'POSTED',
            paymentStatus: 'UNPAID',
            totalAmount: invoiceTotal,
            paidAmount: 0,
            itemsJson: invoiceLines,
            notes: `تم توليدها تلقائياً من استلام طلب الشراء ${existing.orderNumber}`,
            createdById: auth.dbUser!.id,
          });
        }
      }

      return updated;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: `PURCHASE_ORDER_${nextStatus}`,
      entity: 'InventoryPurchaseOrder',
      entityId: id,
      oldData: { status: existing.status },
      newData: { status: updatedOrder.status },
    });

    return NextResponse.json({ order: updatedOrder });
  } catch (error) {
    console.error('PATCH /api/inventory/purchase-orders error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث حالة طلب الشراء' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireInventoryAuth(req, 'purchase-orders', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرّف الطلب مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventoryPurchaseOrders)
      .where(eq(inventoryPurchaseOrders.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 });
    }

    if (existing.status === 'RECEIVED') {
      return NextResponse.json(
        { error: 'لا يمكن حذف طلب شراء تم استلامه بالفعل بالمخزن' },
        { status: 400 }
      );
    }

    await db
      .delete(inventoryPurchaseOrders)
      .where(eq(inventoryPurchaseOrders.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_PURCHASE_ORDER',
      entity: 'InventoryPurchaseOrder',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/inventory/purchase-orders error:', error);
    return NextResponse.json({ error: 'تعذر حذف طلب الشراء' }, { status: 500 });
  }
}
