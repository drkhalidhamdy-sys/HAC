'use server';

import { prisma, logAudit } from '@/lib/security';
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

  const item = await (prisma as any).inventoryItem.create({
    data: {
      name: data.name.trim(),
      sku: data.sku?.trim() || `SKU-${Date.now().toString().slice(-5)}`,
      unit: data.unit || 'قطعة',
      minStock: Number(data.minStock) || 5,
      currentStock: Number(data.currentStock) || 0,
      unitCost: Number(data.unitCost) || 0,
      isActive: true,
    },
  });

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
  return item;
}