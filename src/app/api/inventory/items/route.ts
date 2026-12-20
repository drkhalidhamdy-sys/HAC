import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { inventoryItems, inventoryMovements } from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'items', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === '1';

    const rows = await db
      .select()
      .from(inventoryItems)
      .orderBy(desc(inventoryItems.createdAt));

    const filtered = includeInactive ? rows : rows.filter((r) => r.isActive);
    return NextResponse.json({ items: filtered });
  } catch (error) {
    console.error('GET /api/inventory/items error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب أصناف المخزن' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'items', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body?.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ error: 'اسم الصنف مطلوب' }, { status: 400 });
    }

    const skuInput = String(body?.sku ?? '').trim();
    const sku =
      skuInput ||
      `MED-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const category = String(body?.category ?? 'مستلزمات استهلاكية').trim() || 'مستلزمات استهلاكية';
    const barcode = body?.barcode ? String(body.barcode).trim() : null;
    const unit = String(body?.unit ?? 'علبة').trim() || 'علبة';
    const minStockAlert = Math.max(0, Math.round(Number(body?.minStockAlert ?? 5) || 0));
    const mainStockQty = Math.max(0, Number(body?.mainStockQty ?? 0) || 0);
    const unitCost = Math.max(0, Number(body?.unitCost ?? 0) || 0);
    const expiryDate = body?.expiryDate ? new Date(String(body.expiryDate)) : null;
    const validExpiry = expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate : null;
    const notes = body?.notes ? String(body.notes).trim() : null;

    const item = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(inventoryItems)
        .values({
          name,
          sku,
          category,
          barcode,
          unit,
          minStockAlert,
          mainStockQty,
          unitCost,
          expiryDate: validExpiry,
          notes,
          isActive: true,
        })
        .returning();

      if (mainStockQty > 0) {
        await tx.insert(inventoryMovements).values({
          itemId: created.id,
          itemName: created.name,
          movementType: 'OPENING',
          quantityDelta: mainStockQty,
          balanceBefore: 0,
          balanceAfter: mainStockQty,
          unitCost,
          referenceType: 'ITEM_CREATE',
          referenceId: created.id,
          notes: 'رصيد افتتاحي عند إنشاء الصنف',
          createdById: auth.dbUser!.id,
        });
      }

      return created;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: item.id,
      newData: item,
    });

    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/inventory/items');
    return NextResponse.json({ item }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/inventory/items error:', error);
    const msg =
      error instanceof Error && error.message.toLowerCase().includes('unique')
        ? 'كود الصنف (SKU) مستخدم مسبقاً، يرجى اختيار كود مختلف'
        : 'تعذر حفظ الصنف الجديد';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'items', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الصنف مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 });
    }

    // Optional manual stock adjustment mode
    if (body?.adjustDelta !== undefined && Number(body.adjustDelta) !== 0) {
      const delta = Number(body.adjustDelta);
      const nextBalance = Number((existing.mainStockQty + delta).toFixed(2));
      if (nextBalance < 0) {
        return NextResponse.json(
          { error: 'الكمية المراد صرفها أكبر من الرصيد المتاح حالياً' },
          { status: 400 }
        );
      }

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(inventoryItems)
          .set({ mainStockQty: nextBalance, updatedAt: new Date() })
          .where(eq(inventoryItems.id, id))
          .returning();

        await tx.insert(inventoryMovements).values({
          itemId: existing.id,
          itemName: existing.name,
          movementType: delta > 0 ? 'MANUAL_IN' : 'MANUAL_OUT',
          quantityDelta: delta,
          balanceBefore: existing.mainStockQty,
          balanceAfter: nextBalance,
          unitCost: existing.unitCost,
          referenceType: 'MANUAL_ADJUST',
          referenceId: existing.id,
          notes: body?.adjustNotes ? String(body.adjustNotes).trim() : 'تعديل رصيد يدوي',
          createdById: auth.dbUser!.id,
        });

        return row;
      });

      await logAudit({
        userId: auth.dbUser!.id,
        action: 'ADJUST_INVENTORY_STOCK',
        entity: 'InventoryItem',
        entityId: id,
        oldData: { mainStockQty: existing.mainStockQty },
        newData: { mainStockQty: updated.mainStockQty, delta },
      });

      return NextResponse.json({ item: updated });
    }

    const name = body?.name !== undefined ? String(body.name).trim() : existing.name;
    if (!name) {
      return NextResponse.json({ error: 'اسم الصنف لا يمكن أن يكون فارغاً' }, { status: 400 });
    }

    const expiryDate =
      body?.expiryDate === null || body?.expiryDate === ''
        ? null
        : body?.expiryDate
          ? new Date(String(body.expiryDate))
          : existing.expiryDate;
    const validExpiry =
      expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate : null;

    const [updated] = await db
      .update(inventoryItems)
      .set({
        name,
        sku: body?.sku !== undefined ? String(body.sku).trim() || existing.sku : existing.sku,
        category:
          body?.category !== undefined
            ? String(body.category).trim() || existing.category
            : existing.category,
        barcode:
          body?.barcode !== undefined
            ? String(body.barcode).trim() || null
            : existing.barcode,
        unit: body?.unit !== undefined ? String(body.unit).trim() || existing.unit : existing.unit,
        minStockAlert:
          body?.minStockAlert !== undefined
            ? Math.max(0, Math.round(Number(body.minStockAlert) || 0))
            : existing.minStockAlert,
        unitCost:
          body?.unitCost !== undefined
            ? Math.max(0, Number(body.unitCost) || 0)
            : existing.unitCost,
        expiryDate: validExpiry,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/inventory/items');
    return NextResponse.json({ item: updated });
  } catch (error) {
    console.error('PATCH /api/inventory/items error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات الصنف' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireInventoryAuth(req, 'items', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرّف الصنف مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 });
    }

    // Soft-archive to preserve movement/custody FK integrity
    const [archived] = await db
      .update(inventoryItems)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(inventoryItems.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'ARCHIVE_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: id,
      oldData: existing,
      newData: archived,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/inventory/items error:', error);
    return NextResponse.json({ error: 'تعذر أرشفة الصنف' }, { status: 500 });
  }
}
