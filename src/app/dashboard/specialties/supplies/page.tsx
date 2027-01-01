import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { safes, services, specialties } from '@/db/schema.ts';
import {
  DEFAULT_SERVICE_SUPPLIES_CONFIG,
  listRecentServiceSupplyTransfers,
  loadServiceSuppliesConfig,
  resolveSupplySourceSafe,
} from '@/lib/service-supplies';
import SuppliesLinkClient from './SuppliesLinkClient';

export const dynamic = 'force-dynamic';

export default async function SuppliesLinkPage() {
  let serviceRows: Array<{
    id: string;
    name: string;
    price: number;
    isActive: boolean;
    specialty: string;
  }> = [];
  let initialConfig = DEFAULT_SERVICE_SUPPLIES_CONFIG;
  let initialStoreSafe = {
    id: '',
    name: 'خزينة المخزن',
    currentBalance: 0,
  };
  let initialTransfers: Array<{
    id: string;
    amount: number;
    referenceId: string;
    notes: string;
    createdAt: string;
  }> = [];
  let initialSourceSafes: Array<{ id: string; name: string; type: string }> = [];
  let initialEffectiveSourceSafe: { id: string; name: string; type: string } | null = null;

  try {
    const [svcRows, cfg, storeActivity, allSafesRows] = await Promise.all([
      db
        .select({
          id: services.id,
          name: services.name,
          price: services.price,
          isActive: services.isActive,
          specialtyName: specialties.name,
        })
        .from(services)
        .leftJoin(specialties, eq(services.specialtyId, specialties.id))
        .orderBy(asc(services.name)),
      loadServiceSuppliesConfig(db),
      listRecentServiceSupplyTransfers(15),
      db
        .select({
          id: safes.id,
          name: safes.name,
          type: safes.type,
          isActive: safes.isActive,
        })
        .from(safes)
        .orderBy(asc(safes.createdAt), asc(safes.name)),
    ]);

    const effectiveSource = await resolveSupplySourceSafe(db, cfg.sourceSafeId);

    serviceRows = svcRows.map((s) => ({
      id: s.id,
      name: s.name,
      price: Number(s.price ?? 0),
      isActive: Boolean(s.isActive),
      specialty: s.specialtyName || 'عام',
    }));
    initialConfig = cfg;
    initialStoreSafe = storeActivity.storeSafe;
    initialTransfers = storeActivity.transfers;
    initialSourceSafes = allSafesRows
      .filter((s) => s.isActive && s.type !== 'STORE')
      .map((s) => ({ id: s.id, name: s.name, type: s.type }));
    initialEffectiveSourceSafe = effectiveSource
      ? { id: effectiveSource.id, name: effectiveSource.name, type: effectiveSource.type }
      : null;
  } catch (error) {
    console.error('SuppliesLinkPage query error:', error);
  }

  return (
    <SuppliesLinkClient
      initialServices={serviceRows}
      initialConfig={initialConfig}
      initialStoreSafe={initialStoreSafe}
      initialTransfers={initialTransfers}
      initialSourceSafes={initialSourceSafes}
      initialEffectiveSourceSafe={initialEffectiveSourceSafe}
    />
  );
}
