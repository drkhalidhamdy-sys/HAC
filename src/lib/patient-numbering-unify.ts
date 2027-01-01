import { asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, patients } from '@/db/schema.ts';
import { formatSequentialNumber } from '@/lib/center-settings';

export interface PatientNumberingUnifyResult {
  updatedCount: number;
  settingsUpdated: boolean;
  targetPrefix: string;
  firstNewCode: string | null;
  lastNewCode: string | null;
  nextCode: string | null;
  updates: Array<{ id: string; oldFileNumber: string; newFileNumber: string }>;
}

const ADVISORY_LOCK_KEY = 8842101;

/**
 * Unifies mixed patient file numbers (e.g. imported `P-2280` alongside new `PT-00001..00009`)
 * into a single continuous `P-` sequence and persists `patientPrefix: 'P-'` in `center_settings`.
 *
 * Safe & idempotent: uses a PostgreSQL transaction advisory lock so concurrent requests never clash,
 * and is a fast read-only no-op when all patients already share the unified prefix.
 */
export async function unifyPatientFileNumbers(options?: {
  onlyWhenMixed?: boolean;
}): Promise<PatientNumberingUnifyResult> {
  const onlyWhenMixed = options?.onlyWhenMixed ?? true;

  // Quick pre-check outside lock to avoid taking locks on every page load once already unified
  const preRows = await db
    .select({ fileNumber: patients.fileNumber })
    .from(patients);

  let prePCount = 0;
  let preNonPCount = 0;
  let prePtCount = 0;
  for (const r of preRows) {
    const code = String(r.fileNumber || '').trim();
    if (/^P-\d{1,8}$/i.test(code)) {
      prePCount += 1;
    } else if (/^PT-\d{1,8}$/i.test(code)) {
      prePtCount += 1;
      preNonPCount += 1;
    } else if (code) {
      preNonPCount += 1;
    }
  }

  // Only unify into P- when imported P- records exist
  if (prePCount === 0) {
    return {
      updatedCount: 0,
      settingsUpdated: false,
      targetPrefix: 'PT-',
      firstNewCode: null,
      lastNewCode: null,
      nextCode: null,
      updates: [],
    };
  }

  if (onlyWhenMixed && prePtCount === 0) {
    // Still verify settings prefix is synced to P- once if needed
    const [cfgRow] = await db
      .select({ id: centerSettings.id, printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    const bag =
      cfgRow?.printTemplates &&
      typeof cfgRow.printTemplates === 'object' &&
      !Array.isArray(cfgRow.printTemplates)
        ? (cfgRow.printTemplates as Record<string, unknown>)
        : {};
    const numExt =
      bag.numberingExt &&
      typeof bag.numberingExt === 'object' &&
      !Array.isArray(bag.numberingExt)
        ? (bag.numberingExt as Record<string, unknown>)
        : {};
    if (String(numExt.patientPrefix || '').trim().toUpperCase() === 'P-') {
      return {
        updatedCount: 0,
        settingsUpdated: false,
        targetPrefix: 'P-',
        firstNewCode: null,
        lastNewCode: null,
        nextCode: null,
        updates: [],
      };
    }
  }

  if (!onlyWhenMixed && preNonPCount === 0) {
    // Sync settings if needed even when no patient rows need renumbering
  }

  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`);

    const allPatients = await tx
      .select({
        id: patients.id,
        fileNumber: patients.fileNumber,
        createdAt: patients.createdAt,
      })
      .from(patients)
      .orderBy(asc(patients.createdAt), asc(patients.fileNumber));

    const used = new Set<string>();
    let maxPNum = 0;
    let pCount = 0;
    let maxPDigits = 0;
    const toRenumber: Array<{ id: string; oldFileNumber: string }> = [];

    for (const row of allPatients) {
      const code = String(row.fileNumber || '').trim();
      if (code) used.add(code.toUpperCase());

      const pMatch = /^P-(\d{1,8})$/i.exec(code);
      if (pMatch) {
        pCount += 1;
        const n = Number.parseInt(pMatch[1], 10);
        if (Number.isFinite(n) && n > maxPNum) maxPNum = n;
        if (pMatch[1].length > maxPDigits) maxPDigits = pMatch[1].length;
      } else if (onlyWhenMixed ? /^PT-\d{1,8}$/i.test(code) : true) {
        toRenumber.push({ id: row.id, oldFileNumber: code });
      }
    }

    if (pCount === 0) {
      return {
        updatedCount: 0,
        settingsUpdated: false,
        targetPrefix: 'PT-',
        firstNewCode: null,
        lastNewCode: null,
        nextCode: null,
        updates: [],
      };
    }

    const targetPrefix = 'P-';
    const targetDigits = Math.max(3, Math.min(maxPDigits || 4, 4));
    let nextSeq = maxPNum + 1;
    const updates: Array<{ id: string; oldFileNumber: string; newFileNumber: string }> = [];

    for (const item of toRenumber) {
      let candidate = formatSequentialNumber(targetPrefix, nextSeq, targetDigits);
      while (used.has(candidate.toUpperCase())) {
        nextSeq += 1;
        candidate = formatSequentialNumber(targetPrefix, nextSeq, targetDigits);
      }
      used.add(candidate.toUpperCase());
      nextSeq += 1;

      await tx
        .update(patients)
        .set({ fileNumber: candidate })
        .where(eq(patients.id, item.id));

      updates.push({
        id: item.id,
        oldFileNumber: item.oldFileNumber,
        newFileNumber: candidate,
      });
    }

    // Persist unified prefix & next counter into center_settings.printTemplates.numberingExt
    let settingsUpdated = false;
    let [settingsRow] = await tx
      .select({ id: centerSettings.id, printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    if (!settingsRow) {
      [settingsRow] = await tx
        .select({ id: centerSettings.id, printTemplates: centerSettings.printTemplates })
        .from(centerSettings)
        .limit(1);
    }

    if (settingsRow) {
      const existingBag =
        settingsRow.printTemplates &&
        typeof settingsRow.printTemplates === 'object' &&
        !Array.isArray(settingsRow.printTemplates)
          ? (settingsRow.printTemplates as Record<string, unknown>)
          : {};
      const existingNumberingExt =
        existingBag.numberingExt &&
        typeof existingBag.numberingExt === 'object' &&
        !Array.isArray(existingBag.numberingExt)
          ? (existingBag.numberingExt as Record<string, unknown>)
          : {};

      const currentPrefix = String(existingNumberingExt.patientPrefix || '').trim().toUpperCase();
      const currentNext = Number(existingNumberingExt.nextPatientNumber || 0);
      const currentPDigits = Number(existingNumberingExt.patientNumberDigits || 0);

      if (
        currentPrefix !== 'P-' ||
        currentNext < nextSeq ||
        currentPDigits !== targetDigits
      ) {
        const nextBag = {
          ...existingBag,
          numberingExt: {
            ...existingNumberingExt,
            patientPrefix: targetPrefix,
            nextPatientNumber: Math.max(nextSeq, currentNext),
            patientNumberDigits: targetDigits,
          },
        };
        await tx
          .update(centerSettings)
          .set({ printTemplates: nextBag, updatedAt: new Date() })
          .where(eq(centerSettings.id, settingsRow.id));
        settingsUpdated = true;
      }
    }

    const nextCode = formatSequentialNumber(targetPrefix, nextSeq, targetDigits);
    return {
      updatedCount: updates.length,
      settingsUpdated,
      targetPrefix,
      firstNewCode: updates[0]?.newFileNumber ?? null,
      lastNewCode: updates[updates.length - 1]?.newFileNumber ?? null,
      nextCode,
      updates,
    };
  });
}
