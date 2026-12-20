import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, invoices, patients, payments } from '@/db/schema.ts';
import {
  DEFAULT_NUMBERING_TAX,
  extractUnifiedSettings,
  formatSequentialNumber,
  type NumberingTaxConfig,
} from '@/lib/center-settings';

type DbSelectExecutor = Pick<typeof db, 'select'>;

export async function getCenterNumberingConfig(
  executor: DbSelectExecutor = db
): Promise<NumberingTaxConfig> {
  try {
    let [row] = await executor
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    if (!row) {
      [row] = await executor.select().from(centerSettings).limit(1);
    }

    return extractUnifiedSettings(row).numbering;
  } catch {
    return DEFAULT_NUMBERING_TAX;
  }
}

function extractSequentialSuffix(code: string, prefix: string): number {
  const trimmed = code.trim();
  if (!trimmed.toUpperCase().startsWith(prefix.toUpperCase())) return 0;
  const remainder = trimmed.slice(prefix.length);
  // Only count pure sequential numbers (up to 8 digits), ignoring timestamps/random suffixes
  if (!/^\d{1,8}$/.test(remainder)) return 0;
  const parsed = Number.parseInt(remainder, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function buildAllocator(
  existingValues: Array<string | null | undefined>,
  prefix: string,
  minStart: number,
  digits: number
): () => string {
  const used = new Set<string>();
  let maxSeq = 0;

  for (const raw of existingValues) {
    const val = String(raw || '').trim();
    if (!val) continue;
    used.add(val.toUpperCase());
    const seq = extractSequentialSuffix(val, prefix);
    if (seq > maxSeq) maxSeq = seq;
  }

  let nextSeq = Math.max(maxSeq + 1, Math.max(1, Math.floor(minStart || 1)));

  return () => {
    let candidate = formatSequentialNumber(prefix, nextSeq, digits);
    while (used.has(candidate.toUpperCase())) {
      nextSeq += 1;
      candidate = formatSequentialNumber(prefix, nextSeq, digits);
    }
    used.add(candidate.toUpperCase());
    nextSeq += 1;
    return candidate;
  };
}

export async function createInvoiceNumberAllocator(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<() => string> {
  const cfg = await getCenterNumberingConfig(executor);
  const prefix = options?.prefixOverride?.trim() || cfg.invoicePrefix || 'INV-';
  const rows = await executor
    .select({ code: invoices.invoiceNumber })
    .from(invoices);

  return buildAllocator(
    rows.map((r) => r.code),
    prefix,
    cfg.nextInvoiceNumber,
    cfg.numberDigits
  );
}

export async function generateNextInvoiceNumber(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<string> {
  const allocate = await createInvoiceNumberAllocator(executor, options);
  return allocate();
}

export async function createReceiptNumberAllocator(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<() => string> {
  const cfg = await getCenterNumberingConfig(executor);
  const prefix = options?.prefixOverride?.trim() || cfg.receiptPrefix || 'REC-';
  const rows = await executor
    .select({ code: payments.receiptNumber })
    .from(payments);

  return buildAllocator(
    rows.map((r) => r.code),
    prefix,
    cfg.nextReceiptNumber,
    cfg.numberDigits
  );
}

export async function generateNextReceiptNumber(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<string> {
  const allocate = await createReceiptNumberAllocator(executor, options);
  return allocate();
}

export async function createPatientFileNumberAllocator(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<() => string> {
  const cfg = await getCenterNumberingConfig(executor);
  const prefix = options?.prefixOverride?.trim() || cfg.patientPrefix || 'PT-';
  const rows = await executor
    .select({ code: patients.fileNumber })
    .from(patients);

  return buildAllocator(
    rows.map((r) => r.code),
    prefix,
    cfg.nextPatientNumber,
    cfg.numberDigits
  );
}

export async function generateNextPatientFileNumber(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<string> {
  const allocate = await createPatientFileNumberAllocator(executor, options);
  return allocate();
}
