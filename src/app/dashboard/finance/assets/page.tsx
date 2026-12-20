import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { fixedAssets } from '@/db/schema.ts';
import FixedAssetsClient from './FixedAssetsClient';

export const dynamic = 'force-dynamic';

export default async function FinanceAssetsPage() {
  const rows = await db
    .select()
    .from(fixedAssets)
    .orderBy(desc(fixedAssets.purchaseDate), desc(fixedAssets.createdAt));

  return (
    <FixedAssetsClient
      initialItems={rows.map((r) => ({
        id: r.id,
        assetCode: r.assetCode || '',
        name: r.name,
        category: r.category,
        location: r.location || '',
        purchaseDate: r.purchaseDate ? r.purchaseDate.toISOString().slice(0, 10) : '',
        purchaseCost: Number(r.purchaseCost || 0),
        salvageValue: Number(r.salvageValue || 0),
        usefulLifeYears: Number(r.usefulLifeYears || 5),
        depreciationMethod: r.depreciationMethod,
        status: r.status,
        serialNumber: r.serialNumber || '',
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))}
    />
  );
}
