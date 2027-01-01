import { and, asc, desc, eq, like } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  invoiceItems,
  invoices,
  safes,
  safeTransactions,
  services,
} from '@/db/schema.ts';

export type ServiceSupplyAllocationMode =
  | 'DEDUCT_BEFORE_COMMISSION'
  | 'CENTER_ONLY'
  | 'DOCTOR_ONLY';

export interface ServiceSupplyItem {
  id: string;
  serviceId: string;
  serviceName: string;
  itemName: string;
  quantity: number;
  unitCost: number;
}

export interface ServiceSuppliesConfig {
  enabled: boolean;
  allocationMode: ServiceSupplyAllocationMode;
  sourceSafeId?: string | null;
  items: ServiceSupplyItem[];
}

export const DEFAULT_SERVICE_SUPPLIES_CONFIG: ServiceSuppliesConfig = {
  enabled: true,
  allocationMode: 'DEDUCT_BEFORE_COMMISSION',
  sourceSafeId: null,
  items: [],
};

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

const VALID_MODES = new Set<ServiceSupplyAllocationMode>([
  'DEDUCT_BEFORE_COMMISSION',
  'CENTER_ONLY',
  'DOCTOR_ONLY',
]);

export function sanitizeServiceSuppliesConfig(
  raw: unknown
): ServiceSuppliesConfig {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const rawMode = String(obj.allocationMode || '') as ServiceSupplyAllocationMode;
  const allocationMode: ServiceSupplyAllocationMode = VALID_MODES.has(rawMode)
    ? rawMode
    : 'DEDUCT_BEFORE_COMMISSION';

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ServiceSupplyItem[] = rawItems
    .filter((entry): entry is Record<string, unknown> =>
      Boolean(entry && typeof entry === 'object')
    )
    .map((entry) => ({
      id: String(entry.id || '').trim(),
      serviceId: String(entry.serviceId || '').trim(),
      serviceName: String(entry.serviceName || '').trim(),
      itemName: String(entry.itemName || '').trim(),
      quantity: Math.max(0.01, round2(Number(entry.quantity ?? 1) || 1)),
      unitCost: Math.max(0, round2(Number(entry.unitCost ?? 0) || 0)),
    }))
    .filter((entry) => Boolean(entry.id && entry.serviceId && entry.itemName));

  const rawSourceSafeId =
    typeof obj.sourceSafeId === 'string' && obj.sourceSafeId.trim()
      ? obj.sourceSafeId.trim()
      : null;

  return {
    enabled: obj.enabled === undefined ? true : Boolean(obj.enabled),
    allocationMode,
    sourceSafeId: rawSourceSafeId,
    items,
  };
}

export function buildUnitSupplyCostByServiceId(
  config: ServiceSuppliesConfig
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of config.items) {
    const lineCost = round2(item.quantity * item.unitCost);
    if (lineCost <= 0) continue;
    map.set(item.serviceId, round2((map.get(item.serviceId) || 0) + lineCost));
  }
  return map;
}

export async function loadServiceSuppliesConfig(
  executor: DbExecutor = db
): Promise<ServiceSuppliesConfig> {
  const [row] = await executor
    .select({
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const templates =
    row?.printTemplates && typeof row.printTemplates === 'object'
      ? (row.printTemplates as Record<string, unknown>)
      : {};

  return sanitizeServiceSuppliesConfig(templates.serviceSuppliesConfig);
}

export async function saveServiceSuppliesConfig(
  nextConfig: ServiceSuppliesConfig
): Promise<ServiceSuppliesConfig> {
  const clean = sanitizeServiceSuppliesConfig(nextConfig);
  const [existing] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const templates =
    existing?.printTemplates && typeof existing.printTemplates === 'object'
      ? ({ ...(existing.printTemplates as Record<string, unknown>) } as Record<
          string,
          unknown
        >)
      : {};

  const nextTemplates = {
    ...templates,
    serviceSuppliesConfig: clean,
  };

  if (existing) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextTemplates,
        updatedAt: new Date(),
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: 'المركز الطبي',
      printTemplates: nextTemplates,
    });
  }

  return clean;
}

export async function ensureActiveStoreSafe(
  executor: DbExecutor = db
): Promise<typeof safes.$inferSelect> {
  const storeSafeRows = await executor
    .select()
    .from(safes)
    .where(eq(safes.type, 'STORE'))
    .orderBy(asc(safes.createdAt));

  let storeSafe =
    storeSafeRows.find((s) => s.isActive) || storeSafeRows[0] || null;

  if (!storeSafe) {
    const [created] = await executor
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
  }

  return storeSafe;
}

function normalizeArabicSafeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

/**
 * Resolves the source safe from which service supply values are deducted.
 * Always defaults to the clinic's Main Cash Safe («الخزنة النقدية الرئيسية» / primary CASH safe),
 * regardless of which safe received the invoice payment.
 */
export async function resolveSupplySourceSafe(
  executor: DbExecutor = db,
  configuredSourceSafeId?: string | null
): Promise<typeof safes.$inferSelect | null> {
  const allSafes = await executor
    .select()
    .from(safes)
    .orderBy(asc(safes.createdAt), asc(safes.name));

  const eligibleSafes = allSafes.filter(
    (s) => s.isActive && s.type !== 'STORE'
  );
  if (eligibleSafes.length === 0) return null;

  // 1. Respect an explicitly configured active non-STORE source safe if set
  if (configuredSourceSafeId) {
    const explicit = eligibleSafes.find((s) => s.id === configuredSourceSafeId);
    if (explicit) return explicit;
  }

  // 2. Match «الخزنة النقدية الرئيسية» / «الخزينة النقدية الرئيسية» by name
  const exactMainCash = eligibleSafes.find((s) => {
    const n = normalizeArabicSafeName(s.name || '');
    return (
      (n.includes('نقدي') || n.includes('كاش')) && n.includes('رئيسي')
    );
  });
  if (exactMainCash) return exactMainCash;

  // 3. Match any active CASH safe with «رئيسي» in its name
  const mainNamedCash = eligibleSafes.find(
    (s) =>
      s.type === 'CASH' &&
      normalizeArabicSafeName(s.name || '').includes('رئيسي')
  );
  if (mainNamedCash) return mainNamedCash;

  // 4. First active CASH safe (oldest created = primary cash safe)
  const primaryCash = eligibleSafes.find((s) => s.type === 'CASH');
  if (primaryCash) return primaryCash;

  // 5. Fallback to any active non-OWNER safe, else any active non-STORE safe
  return (
    eligibleSafes.find((s) => s.type !== 'OWNER') || eligibleSafes[0] || null
  );
}

/**
 * Automatically transfers the configured financial value of service supplies
 * from the Main Cash Safe (الخزنة النقدية الرئيسية) into the Store Safe (خزينة المخزن)
 * WITHOUT deducting any items from inventory stock (since supplies were already
 * purchased/issued from the store beforehand).
 *
 * Idempotent per invoiceNumber via referenceId = `SRV-SUP-${invoiceNumber}`.
 */
export async function settleInvoiceServiceSuppliesToStoreSafe(
  executor: DbExecutor,
  params: {
    invoiceId: string;
    actorId: string;
    preferredSourceSafeId?: string | null;
  }
): Promise<{ settled: boolean; amount: number; referenceId?: string }> {
  const config = await loadServiceSuppliesConfig(executor);
  if (!config.enabled || config.items.length === 0) {
    return { settled: false, amount: 0 };
  }

  const [inv] = await executor
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      totalAmount: invoices.totalAmount,
      status: invoices.status,
    })
    .from(invoices)
    .where(eq(invoices.id, params.invoiceId))
    .limit(1);

  if (!inv || inv.status !== 'PAID') {
    return { settled: false, amount: 0 };
  }

  const referenceId = `SRV-SUP-${inv.invoiceNumber}`;

  // Idempotency guard: never settle the same invoice twice
  const [alreadySettled] = await executor
    .select({ id: safeTransactions.id, amount: safeTransactions.amount })
    .from(safeTransactions)
    .where(eq(safeTransactions.referenceId, referenceId))
    .limit(1);

  if (alreadySettled) {
    return {
      settled: false,
      amount: Number(alreadySettled.amount || 0),
      referenceId,
    };
  }

  const itemRows = await executor
    .select({
      serviceId: invoiceItems.serviceId,
      quantity: invoiceItems.quantity,
      serviceName: services.name,
    })
    .from(invoiceItems)
    .leftJoin(services, eq(invoiceItems.serviceId, services.id))
    .where(eq(invoiceItems.invoiceId, inv.id));

  if (itemRows.length === 0) {
    return { settled: false, amount: 0 };
  }

  const unitCostMap = buildUnitSupplyCostByServiceId(config);
  let totalSupplyValue = 0;
  const serviceSummaryParts: string[] = [];

  for (const row of itemRows) {
    const unitCost = unitCostMap.get(row.serviceId) || 0;
    if (unitCost <= 0) continue;
    const qty = Math.max(1, Number(row.quantity ?? 1));
    const lineSupplyCost = round2(unitCost * qty);
    totalSupplyValue = round2(totalSupplyValue + lineSupplyCost);
    serviceSummaryParts.push(
      `${row.serviceName || 'خدمة'} (${qty}×${unitCost} = ${lineSupplyCost})`
    );
  }

  const invoiceCap = Math.max(0, round2(Number(inv.totalAmount ?? 0)));
  const transferAmount = round2(Math.min(totalSupplyValue, invoiceCap));
  if (transferAmount <= 0) {
    return { settled: false, amount: 0 };
  }

  const storeSafe = await ensureActiveStoreSafe(executor);
  if (!storeSafe.isActive) {
    return { settled: false, amount: 0 };
  }

  // Always deduct service supplies from the Main Cash Safe (الخزنة النقدية الرئيسية)
  // or the explicitly configured supply source safe — never from the invoice payment safe (e.g. InstaPay/Visa).
  const sourceSafe = await resolveSupplySourceSafe(executor, config.sourceSafeId);

  if (!sourceSafe || sourceSafe.id === storeSafe.id) {
    return { settled: false, amount: 0 };
  }

  const summarySuffix =
    serviceSummaryParts.length > 0
      ? ` — ${serviceSummaryParts.join(' + ')}`
      : '';

  // Paired transfer: Clinic Safe -> Store Safe (NO inventory deduction)
  const sourceBefore = round2(Number(sourceSafe.currentBalance ?? 0));
  const sourceAfter = round2(sourceBefore - transferAmount);

  await executor
    .update(safes)
    .set({ currentBalance: sourceAfter })
    .where(eq(safes.id, sourceSafe.id));

  await executor.insert(safeTransactions).values({
    safeId: sourceSafe.id,
    userId: params.actorId,
    type: 'TRANSFER_OUT',
    amount: transferAmount,
    balanceBefore: sourceBefore,
    balanceAfter: sourceAfter,
    referenceId,
    notes: `إيداع مستلزمات خدمات فاتورة ${inv.invoiceNumber} إلى ${storeSafe.name} (مالي بدون خصم مخزني)${summarySuffix}`,
  });

  const storeBefore = round2(Number(storeSafe.currentBalance ?? 0));
  const storeAfter = round2(storeBefore + transferAmount);

  await executor
    .update(safes)
    .set({ currentBalance: storeAfter })
    .where(eq(safes.id, storeSafe.id));

  await executor.insert(safeTransactions).values({
    safeId: storeSafe.id,
    userId: params.actorId,
    type: 'TRANSFER_IN',
    amount: transferAmount,
    balanceBefore: storeBefore,
    balanceAfter: storeAfter,
    referenceId,
    notes: `إيداع قيمة مستلزمات خدمات فاتورة ${inv.invoiceNumber} من ${sourceSafe.name} (بدون خصم أصناف من المخزن)${summarySuffix}`,
  });

  return { settled: true, amount: transferAmount, referenceId };
}

/**
 * Reverses a previous Store Safe supply deposit if the invoice is CANCELLED or REFUNDED.
 * Idempotent via referenceId = `REV-SRV-SUP-${invoiceNumber}`.
 */
export async function reverseInvoiceServiceSuppliesFromStoreSafe(
  executor: DbExecutor,
  params: {
    invoiceId: string;
    actorId: string;
    reason?: string;
  }
): Promise<{ reversed: boolean; amount: number }> {
  const [inv] = await executor
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
    })
    .from(invoices)
    .where(eq(invoices.id, params.invoiceId))
    .limit(1);

  if (!inv) return { reversed: false, amount: 0 };

  const origRef = `SRV-SUP-${inv.invoiceNumber}`;
  const revRef = `REV-SRV-SUP-${inv.invoiceNumber}`;

  const [alreadyReversed] = await executor
    .select({ id: safeTransactions.id })
    .from(safeTransactions)
    .where(eq(safeTransactions.referenceId, revRef))
    .limit(1);

  if (alreadyReversed) {
    return { reversed: false, amount: 0 };
  }

  const origTxRows = await executor
    .select({
      safeId: safeTransactions.safeId,
      type: safeTransactions.type,
      amount: safeTransactions.amount,
    })
    .from(safeTransactions)
    .where(eq(safeTransactions.referenceId, origRef));

  const outTx = origTxRows.find((t) => t.type === 'TRANSFER_OUT');
  const inTx = origTxRows.find((t) => t.type === 'TRANSFER_IN');
  if (!outTx || !inTx) {
    return { reversed: false, amount: 0 };
  }

  const amount = round2(Number(inTx.amount ?? 0));
  if (amount <= 0) {
    return { reversed: false, amount: 0 };
  }

  const [storeSafe] = await executor
    .select()
    .from(safes)
    .where(eq(safes.id, inTx.safeId))
    .limit(1);
  const [clinicSafe] = await executor
    .select()
    .from(safes)
    .where(eq(safes.id, outTx.safeId))
    .limit(1);

  if (!storeSafe || !clinicSafe) {
    return { reversed: false, amount: 0 };
  }

  const reasonSuffix = params.reason?.trim() ? ` (${params.reason.trim()})` : '';

  const storeBefore = round2(Number(storeSafe.currentBalance ?? 0));
  const storeAfter = round2(storeBefore - amount);
  await executor
    .update(safes)
    .set({ currentBalance: storeAfter })
    .where(eq(safes.id, storeSafe.id));

  await executor.insert(safeTransactions).values({
    safeId: storeSafe.id,
    userId: params.actorId,
    type: 'TRANSFER_OUT',
    amount,
    balanceBefore: storeBefore,
    balanceAfter: storeAfter,
    referenceId: revRef,
    notes: `عكس إيداع مستلزمات فاتورة ${inv.invoiceNumber} — إرجاع إلى ${clinicSafe.name}${reasonSuffix}`,
  });

  const clinicBefore = round2(Number(clinicSafe.currentBalance ?? 0));
  const clinicAfter = round2(clinicBefore + amount);
  await executor
    .update(safes)
    .set({ currentBalance: clinicAfter })
    .where(eq(safes.id, clinicSafe.id));

  await executor.insert(safeTransactions).values({
    safeId: clinicSafe.id,
    userId: params.actorId,
    type: 'TRANSFER_IN',
    amount,
    balanceBefore: clinicBefore,
    balanceAfter: clinicAfter,
    referenceId: revRef,
    notes: `استرداد قيمة مستلزمات فاتورة ${inv.invoiceNumber} من ${storeSafe.name}${reasonSuffix}`,
  });

  return { reversed: true, amount };
}

export async function listRecentServiceSupplyTransfers(limit = 15) {
  const storeSafe = await ensureActiveStoreSafe(db);
  const rows = await db
    .select({
      id: safeTransactions.id,
      amount: safeTransactions.amount,
      referenceId: safeTransactions.referenceId,
      notes: safeTransactions.notes,
      createdAt: safeTransactions.createdAt,
    })
    .from(safeTransactions)
    .where(
      and(
        eq(safeTransactions.safeId, storeSafe.id),
        eq(safeTransactions.type, 'TRANSFER_IN'),
        like(safeTransactions.referenceId, 'SRV-SUP-%')
      )
    )
    .orderBy(desc(safeTransactions.createdAt))
    .limit(limit);

  return {
    storeSafe: {
      id: storeSafe.id,
      name: storeSafe.name,
      currentBalance: Number(storeSafe.currentBalance ?? 0),
    },
    transfers: rows.map((r) => ({
      id: r.id,
      amount: Number(r.amount ?? 0),
      referenceId: r.referenceId || '',
      notes: r.notes || '',
      createdAt: r.createdAt ? r.createdAt.toISOString() : '',
    })),
  };
}
