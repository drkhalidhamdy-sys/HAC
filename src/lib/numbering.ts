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
  let settingsRow:
    | {
        centerName?: string | null;
        logoUrl?: string | null;
        phone?: string | null;
        address?: string | null;
        taxNumber?: string | null;
        currency?: string | null;
        defaultTaxRate?: number | null;
        invoicePrefix?: string | null;
        receiptPrefix?: string | null;
        printTemplates?: unknown;
        updatedAt?: Date | string | null;
      }
    | undefined;

  try {
    [settingsRow] = await executor
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    if (!settingsRow) {
      [settingsRow] = await executor.select().from(centerSettings).limit(1);
    }
  } catch {
    settingsRow = undefined;
  }

  const cfg = extractUnifiedSettings(settingsRow).numbering;
  const bag =
    settingsRow?.printTemplates &&
    typeof settingsRow.printTemplates === 'object' &&
    !Array.isArray(settingsRow.printTemplates)
      ? (settingsRow.printTemplates as Record<string, unknown>)
      : {};
  const numberingExt =
    bag.numberingExt &&
    typeof bag.numberingExt === 'object' &&
    !Array.isArray(bag.numberingExt)
      ? (bag.numberingExt as Record<string, unknown>)
      : {};

  const rows = await executor
    .select({ code: patients.fileNumber })
    .from(patients);
  const existingCodes = rows.map((r) => String(r.code || '').trim()).filter(Boolean);

  // Inspect existing P- vs PT- codes to keep continuity with imported patient numbering
  let pCount = 0;
  let ptCount = 0;
  let maxPDigits = 0;
  for (const code of existingCodes) {
    const pMatch = /^P-(\d{1,8})$/i.exec(code);
    if (pMatch) {
      pCount += 1;
      if (pMatch[1].length > maxPDigits) maxPDigits = pMatch[1].length;
      continue;
    }
    if (/^PT-(\d{1,8})$/i.test(code)) {
      ptCount += 1;
    }
  }

  const explicitPrefix =
    typeof numberingExt.patientPrefix === 'string' && numberingExt.patientPrefix.trim()
      ? numberingExt.patientPrefix.trim()
      : null;

  let prefix = options?.prefixOverride?.trim() || cfg.patientPrefix || 'PT-';
  if (!options?.prefixOverride && pCount > 0 && pCount >= ptCount) {
    if (!explicitPrefix || explicitPrefix.toUpperCase() === 'PT-') {
      prefix = 'P-';
    }
  }

  const explicitPatientDigits = Number(numberingExt.patientNumberDigits);
  let digits = cfg.numberDigits;
  if (Number.isFinite(explicitPatientDigits) && explicitPatientDigits >= 3 && explicitPatientDigits <= 8) {
    digits = Math.floor(explicitPatientDigits);
  } else if (prefix.toUpperCase() === 'P-' && maxPDigits > 0) {
    // Match the natural digit width of existing P- codes (e.g. P-2280 -> 4 digits -> P-2281)
    digits = Math.max(3, Math.min(maxPDigits, 4));
  }

  return buildAllocator(
    existingCodes,
    prefix,
    cfg.nextPatientNumber,
    digits
  );
}

export async function generateNextPatientFileNumber(
  executor: DbSelectExecutor = db,
  options?: { prefixOverride?: string }
): Promise<string> {
  const allocate = await createPatientFileNumberAllocator(executor, options);
  return allocate();
}
