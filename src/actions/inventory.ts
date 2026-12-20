'use server';

import { db } from '@/db/index.ts';
import { inventoryItems } from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function createInventoryItem(data: {
  name: string;
  sku?: string;
  unit: string;
  minStock: number;
  currentStock: number;
  unitCost: number;
  userId: string;
}) {
  if (!data.name.trim()) throw new Error('اسم الصنف مطلوب.');

  try {
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: data.name.trim(),
        sku: data.sku?.trim() || `SKU-${Date.now().toString().slice(-5)}`,
        unit: data.unit || 'قطعة',
        minStockAlert: Number(data.minStock) || 5,
        mainStockQty: Number(data.currentStock) || 0,
        unitCost: Number(data.unitCost) || 0,
        isActive: true,
      })
      .returning();

    if (data.userId) {
      await logAudit({
        userId: data.userId,
        action: 'CREATE_INVENTORY_ITEM',
        entity: 'InventoryItem',
        entityId: item.id,
        newData: item,
      });
    }

    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/inventory/items');
    return item;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إضافة صنف المخزون.', { cause: error });
  }
}