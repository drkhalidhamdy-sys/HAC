import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { expenses } from '@/db/schema.ts';
import { formatSequentialNumber } from '@/lib/center-settings';
import { getCenterNumberingConfig } from '@/lib/numbering';

type DbExecutor = Pick<typeof db, 'select' | 'update'>;

const LEGACY_TIMESTAMP_VOUCHER_RE = /^[A-Z0-9_-]*-\d{10,}(-\d+)?$/i;
const LEGACY_IMPORT_VOUCHER_RE = /^(EXP|PAY)-IMP-\d{4,}-\d+(-\d+)?$/i;

export function isLegacyLongVoucher(voucherNo: string | null | undefined): boolean {
  const v = String(voucherNo || '').trim();
  if (!v) return false;
  return LEGACY_TIMESTAMP_VOUCHER_RE.test(v) || LEGACY_IMPORT_VOUCHER_RE.test(v);
}

export async function getExpenseVoucherPrefix(
  executor: DbExecutor = db
): Promise<string> {
  const cfg = await getCenterNumberingConfig(executor);
  return cfg.expensePrefix || 'EXP-';
}

function extractShortSequence(voucherNo: string, prefix: string): number {
  const trimmed = voucherNo.trim();
  if (!trimmed.toUpperCase().startsWith(prefix.toUpperCase())) return 0;
  const remainder = trimmed.slice(prefix.length);
  // Ignore long timestamps (>= 9 digits) so sequential numbering stays compact
  if (!/^\d{1,8}$/.test(remainder)) return 0;
  const parsed = Number.parseInt(remainder, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function formatExpenseVoucherNo(
  prefix: string,
  seq: number,
  digits = 5
): string {
  return formatSequentialNumber(prefix, seq, digits);
}

export async function generateNextExpenseVoucherNo(
  executor: DbExecutor = db,
  prefixOverride?: string
): Promise<string> {
  const allocate = await createExpenseVoucherAllocator(executor, prefixOverride);
  return allocate();
}

export async function createExpenseVoucherAllocator(
  executor: DbExecutor = db,
  prefixOverride?: string
): Promise<() => string> {
  const cfg = await getCenterNumberingConfig(executor);
  const prefix = (prefixOverride?.trim() || cfg.expensePrefix) || 'EXP-';
  const digits = cfg.numberDigits || 5;
  const existingRows = await executor
    .select({ voucherNo: expenses.voucherNo })
    .from(expenses);

  const used = new Set<string>();
  let maxSeq = 0;

  for (const row of existingRows) {
    const v = String(row.voucherNo || '').trim();
    if (!v) continue;
    used.add(v.toUpperCase());
    const seq = extractShortSequence(v, prefix);
    if (seq > maxSeq) maxSeq = seq;
  }

  let nextSeq = Math.max(maxSeq + 1, Math.max(1, cfg.nextExpenseNumber || 1));

  return () => {
    let candidate = formatExpenseVoucherNo(prefix, nextSeq, digits);
    while (used.has(candidate.toUpperCase())) {
      nextSeq += 1;
      candidate = formatExpenseVoucherNo(prefix, nextSeq, digits);
    }
    used.add(candidate.toUpperCase());
    nextSeq += 1;
    return candidate;
  };
}

/**
 * Idempotently converts legacy long timestamp/import voucher numbers
 * (e.g. EXP-1797750870392-412, EXP-IMP-245982-1) into compact sequential
 * zero-padded voucher numbers (e.g. EXP-00001, EXP-00002, ...) ordered chronologically.
 */
export async function normalizeLegacyExpenseVouchers(): Promise<number> {
  try {
    const rows = await db
      .select({
        id: expenses.id,
        voucherNo: expenses.voucherNo,
        expenseDate: expenses.expenseDate,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .orderBy(asc(expenses.expenseDate), asc(expenses.createdAt));

    const legacyRows = rows.filter((r) => isLegacyLongVoucher(r.voucherNo));
    if (legacyRows.length === 0) return 0;

    const cfg = await getCenterNumberingConfig(db);
    const prefix = cfg.expensePrefix || 'EXP-';
    const digits = cfg.numberDigits || 5;
    const used = new Set<string>();
    let maxSeq = 0;

    for (const r of rows) {
      const v = String(r.voucherNo || '').trim();
      if (!v) continue;
      used.add(v.toUpperCase());
      if (!isLegacyLongVoucher(v)) {
        const seq = extractShortSequence(v, prefix);
        if (seq > maxSeq) maxSeq = seq;
      }
    }

    let nextSeq = Math.max(maxSeq + 1, Math.max(1, cfg.nextExpenseNumber || 1));
    let updatedCount = 0;

    await db.transaction(async (tx) => {
      for (const row of legacyRows) {
        let candidate = formatExpenseVoucherNo(prefix, nextSeq, digits);
        while (used.has(candidate.toUpperCase())) {
          nextSeq += 1;
          candidate = formatExpenseVoucherNo(prefix, nextSeq, digits);
        }
        used.add(candidate.toUpperCase());
        nextSeq += 1;

        await tx
          .update(expenses)
          .set({ voucherNo: candidate })
          .where(eq(expenses.id, row.id));
        updatedCount += 1;
      }
    });

    return updatedCount;
  } catch (error) {
    console.error('normalizeLegacyExpenseVouchers error:', error);
    return 0;
  }
}
