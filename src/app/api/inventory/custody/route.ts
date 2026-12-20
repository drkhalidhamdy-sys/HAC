import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  clinicRooms,
  departments,
  inventoryCustody,
  inventoryItems,
  inventoryMovements,
  users,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'custody', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [records, items, rooms, depts, staff] = await Promise.all([
      db.select().from(inventoryCustody).orderBy(desc(inventoryCustody.issuedAt)),
      db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
      db.select().from(clinicRooms),
      db.select().from(departments),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          role: users.role,
          isActive: users.isActive,
        })
        .from(users),
    ]);

    return NextResponse.json({
      records,
      items,
      clinics: rooms.map((r) => r.name),
      departments: depts.map((d) => d.name),
      employees: staff.filter((u) => u.isActive).map((u) => u.fullName),
    });
  } catch (error) {
    console.error('GET /api/inventory/custody error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب سجلات العهدة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'custody', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const itemId = String(body?.itemId ?? '').trim();
    const quantity = Number(body?.quantity ?? 0);
    const recipientType: 'CLINIC' | 'EMPLOYEE' =
      body?.recipientType === 'EMPLOYEE' ? 'EMPLOYEE' : 'CLINIC';
    const recipientName = String(body?.recipientName ?? '').trim();
    const departmentName = body?.departmentName
      ? String(body.departmentName).trim()
      : null;
    const notes = body?.notes ? String(body.notes).trim() : null;

    if (!itemId || !Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json(
        { error: 'يرجى اختيار الصنف وتحديد كمية صحيحة أكبر من صفر' },
        { status: 400 }
      );
    }
    if (!recipientName) {
      return NextResponse.json(
        { error: 'يرجى تحديد اسم العيادة أو الموظف المستلم للعهدة' },
        { status: 400 }
      );
    }

    const created = await db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.id, itemId));

      if (!item) {
        throw new Error('الصنف غير موجود بالمخزن');
      }

      if (item.mainStockQty < quantity) {
        throw new Error(
          `الرصيد المتاح من (${item.name}) هو ${item.mainStockQty} ${item.unit} فقط ولا يكفي لصرف ${quantity}`
        );
      }

      const nextQty = Number((item.mainStockQty - quantity).toFixed(2));

      await tx
        .update(inventoryItems)
        .set({ mainStockQty: nextQty, updatedAt: new Date() })
        .where(eq(inventoryItems.id, item.id));

      const [custodyRow] = await tx
        .insert(inventoryCustody)
        .values({
          itemId: item.id,
          itemName: item.name,
          quantity,
          unit: item.unit,
          recipientType,
          recipientName,
          departmentName,
          status: 'ACTIVE',
          issuedById: auth.dbUser!.id,
          notes,
        })
        .returning();

      await tx.insert(inventoryMovements).values({
        itemId: item.id,
        itemName: item.name,
        movementType: 'CUSTODY_OUT',
        quantityDelta: -quantity,
        balanceBefore: item.mainStockQty,
        balanceAfter: nextQty,
        unitCost: item.unitCost,
        referenceType: 'CUSTODY',
        referenceId: custodyRow.id,
        notes: `صرف عهدة إلى ${recipientType === 'CLINIC' ? 'عيادة' : 'موظف'}: ${recipientName}`,
        createdById: auth.dbUser!.id,
      });

      return custodyRow;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'ISSUE_INVENTORY_CUSTODY',
      entity: 'InventoryCustody',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ record: created }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/inventory/custody error:', error);
    const msg = error instanceof Error ? error.message : 'تعذر تسجيل صرف العهدة';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'custody', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const action = String(body?.action ?? '').trim(); // RETURN | CONSUME

    if (!id || !['RETURN', 'CONSUME'].includes(action)) {
      return NextResponse.json(
        { error: 'بيانات تحديث العهدة غير صحيحة' },
        { status: 400 }
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(inventoryCustody)
        .where(eq(inventoryCustody.id, id));
      if (!existing) {
        throw new Error('سجل العهدة غير موجود');
      }
      if (existing.status !== 'ACTIVE') {
        throw new Error('تم إغلاق سجل العهدة هذا مسبقاً');
      }

      const nextStatus = action === 'RETURN' ? 'RETURNED' : 'CONSUMED';

      const [row] = await tx
        .update(inventoryCustody)
        .set({
          status: nextStatus,
          returnedAt: new Date(),
          notes: body?.notes
            ? `${existing.notes ? existing.notes + ' | ' : ''}${String(body.notes).trim()}`
            : existing.notes,
        })
        .where(eq(inventoryCustody.id, id))
        .returning();

      // Returning custody restores the quantity back to main stock
      if (action === 'RETURN') {
        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.id, existing.itemId));
        if (item) {
          const nextQty = Number((item.mainStockQty + existing.quantity).toFixed(2));
          await tx
            .update(inventoryItems)
            .set({ mainStockQty: nextQty, updatedAt: new Date() })
            .where(eq(inventoryItems.id, item.id));

          await tx.insert(inventoryMovements).values({
            itemId: item.id,
            itemName: item.name,
            movementType: 'CUSTODY_RETURN',
            quantityDelta: existing.quantity,
            balanceBefore: item.mainStockQty,
            balanceAfter: nextQty,
            unitCost: item.unitCost,
            referenceType: 'CUSTODY_RETURN',
            referenceId: existing.id,
            notes: `استرداد عهدة من ${existing.recipientName}`,
            createdById: auth.dbUser!.id,
          });
        }
      }

      return row;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: action === 'RETURN' ? 'RETURN_INVENTORY_CUSTODY' : 'CONSUME_INVENTORY_CUSTODY',
      entity: 'InventoryCustody',
      entityId: id,
      newData: updated,
    });

    return NextResponse.json({ record: updated });
  } catch (error: unknown) {
    console.error('PATCH /api/inventory/custody error:', error);
    const msg = error instanceof Error ? error.message : 'تعذر تحديث حالة العهدة';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
