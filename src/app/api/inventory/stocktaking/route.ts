import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { inventoryItems, inventoryMovements } from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'stocktaking', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [items, recentAdjustments] = await Promise.all([
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.isActive, true))
        .orderBy(inventoryItems.name),
      db
        .select()
        .from(inventoryMovements)
        .where(eq(inventoryMovements.movementType, 'STOCKTAKE_ADJUST'))
        .orderBy(desc(inventoryMovements.createdAt))
        .limit(40),
    ]);

    return NextResponse.json({ items, recentAdjustments });
  } catch (error) {
    console.error('GET /api/inventory/stocktaking error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات الجرد والنواقص' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'stocktaking', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const rawCounts = Array.isArray(body?.counts) ? body.counts : [];
    const notes = body?.notes ? String(body.notes).trim() : 'تسوية جرد فعلي';

    if (rawCounts.length === 0) {
      return NextResponse.json(
        { error: 'لا توجد تعديلات جرد لحفظها' },
        { status: 400 }
      );
    }

    const applied = await db.transaction(async (tx) => {
      const adjustments: {
        itemId: string;
        itemName: string;
        before: number;
        after: number;
        delta: number;
      }[] = [];

      for (const entry of rawCounts) {
        const itemId = String(entry?.itemId ?? '').trim();
        const actualQty = Number(entry?.actualQty);
        if (!itemId || !Number.isFinite(actualQty) || actualQty < 0) continue;

        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.id, itemId));
        if (!item) continue;

        const delta = Number((actualQty - item.mainStockQty).toFixed(2));
        if (delta === 0) continue;

        await tx
          .update(inventoryItems)
          .set({ mainStockQty: actualQty, updatedAt: new Date() })
          .where(eq(inventoryItems.id, item.id));

        await tx.insert(inventoryMovements).values({
          itemId: item.id,
          itemName: item.name,
          movementType: 'STOCKTAKE_ADJUST',
          quantityDelta: delta,
          balanceBefore: item.mainStockQty,
          balanceAfter: actualQty,
          unitCost: item.unitCost,
          referenceType: 'STOCKTAKE',
          referenceId: `ST-${Date.now().toString().slice(-6)}`,
          notes: entry?.notes ? String(entry.notes).trim() : notes,
          createdById: auth.dbUser!.id,
        });

        adjustments.push({
          itemId: item.id,
          itemName: item.name,
          before: item.mainStockQty,
          after: actualQty,
          delta,
        });
      }

      return adjustments;
    });

    if (applied.length > 0) {
      await logAudit({
        userId: auth.dbUser!.id,
        action: 'INVENTORY_STOCKTAKE_ADJUST',
        entity: 'InventoryItem',
        entityId: applied.length === 1 ? applied[0].itemId : `BATCH-${Date.now()}`,
        newData: { adjustedCount: applied.length, adjustments: applied },
      });
    }

    return NextResponse.json({
      success: true,
      adjustedCount: applied.length,
      adjustments: applied,
    });
  } catch (error) {
    console.error('POST /api/inventory/stocktaking error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ تسوية الجرد الفعلي' },
      { status: 500 }
    );
  }
}
