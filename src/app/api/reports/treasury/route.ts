import { NextResponse } from 'next/server';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  expenseCategories,
  expenses,
  liquidityAccounts,
  liquidityAccountSafes,
  safeClosings,
  safes,
  safeTransactions,
  users,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';
import { getSafeTxMeta, getSafeTypeLabel } from '@/lib/safes';

export const dynamic = 'force-dynamic';

type ReportMode = 'all' | 'safe' | 'account';

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function classifyTx(tx: {
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
}) {
  const meta = getSafeTxMeta(tx.type);
  const absAmount = Math.abs(Number(tx.amount || 0));
  // Guard against edge-case custom types by checking balance direction if type isn't standard
  const isInflow =
    tx.type in
    {
      INCOME: 1,
      EXTERNAL_DEPOSIT: 1,
      OPENING_BALANCE: 1,
      TRANSFER_IN: 1,
      EXPENSE: 1,
      REFUND: 1,
      TRANSFER_OUT: 1,
    }
      ? meta.isInflow
      : Number(tx.balanceAfter || 0) >= Number(tx.balanceBefore || 0);

  return {
    label: meta.label,
    isInflow,
    amount: round2(absAmount),
  };
}

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'treasury', ['invoices', 'finance']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const rawMode = (searchParams.get('mode') || 'all').toLowerCase();
    const mode: ReportMode =
      rawMode === 'safe' || rawMode === 'account' ? rawMode : 'all';
    const selectedId = (searchParams.get('id') || '').trim() || null;
    const txFilter = (searchParams.get('txType') || 'ALL').toUpperCase();

    const { fromParam, toParam, fromDate, toDate, isInRange } =
      parseDateRange(searchParams);
    const hasFrom = Boolean(fromDate && !Number.isNaN(fromDate.getTime()));
    const hasTo = Boolean(toDate && !Number.isNaN(toDate.getTime()));
    const hasRange = hasFrom || hasTo;

    const [
      settingsRows,
      allSafesRows,
      allAccountsRows,
      allAccountSafeLinks,
      allCategoriesRows,
    ] = await Promise.all([
      db.select().from(centerSettings).limit(1),
      db.select().from(safes).orderBy(asc(safes.createdAt), asc(safes.name)),
      db
        .select()
        .from(liquidityAccounts)
        .orderBy(asc(liquidityAccounts.createdAt), asc(liquidityAccounts.name)),
      db.select().from(liquidityAccountSafes),
      db.select().from(expenseCategories),
    ]);

    const centerName = settingsRows[0]?.centerName || 'المركز الطبي';
    const safeMap = new Map(allSafesRows.map((s) => [s.id, s]));
    const categoryMap = new Map(allCategoriesRows.map((c) => [c.id, c.name]));

    const linksByAccount = new Map<string, string[]>();
    for (const link of allAccountSafeLinks) {
      if (!safeMap.has(link.safeId)) continue;
      const list = linksByAccount.get(link.accountId) || [];
      if (!list.includes(link.safeId)) {
        list.push(link.safeId);
        linksByAccount.set(link.accountId, list);
      }
    }

    const accountsList = allAccountsRows.map((acc) => {
      const safeIds = linksByAccount.get(acc.id) || [];
      const totalBalance = round2(
        safeIds.reduce((sum, sid) => sum + Number(safeMap.get(sid)?.currentBalance || 0), 0)
      );
      return {
        id: acc.id,
        name: acc.name,
        description: acc.description || null,
        isActive: Boolean(acc.isActive),
        safeIds,
        totalBalance,
      };
    });

    const safesList = allSafesRows.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      typeLabel: getSafeTypeLabel(s.type),
      currentBalance: round2(Number(s.currentBalance || 0)),
      isLinkedToAccounts: Boolean(s.isLinkedToAccounts),
      isActive: Boolean(s.isActive),
      notes: s.notes || null,
    }));

    // Determine target safes in scope
    let effectiveMode: ReportMode = mode;
    let effectiveId: string | null = selectedId;
    let targetLabel = 'جميع الخزائن بالمركز';
    let targetSubtitle = `${safesList.length} خزينة مسجلة (${safesList.filter((s) => s.isActive).length} نشطة)`;
    let targetSafeIds: string[] = allSafesRows.map((s) => s.id);

    if (mode === 'safe') {
      const foundSafe =
        (selectedId ? safeMap.get(selectedId) : null) || allSafesRows[0] || null;
      if (foundSafe) {
        effectiveId = foundSafe.id;
        targetSafeIds = [foundSafe.id];
        targetLabel = foundSafe.name;
        targetSubtitle = `${getSafeTypeLabel(foundSafe.type)} · ${
          foundSafe.isActive ? 'نشطة' : 'غير نشطة'
        }${foundSafe.isLinkedToAccounts ? ' · مرتبطة بالحسابات' : ' · غير مرتبطة بالحسابات'}`;
      } else {
        effectiveMode = 'all';
        effectiveId = null;
        targetSafeIds = [];
      }
    } else if (mode === 'account') {
      const foundAccount =
        (selectedId ? accountsList.find((a) => a.id === selectedId) : null) ||
        accountsList[0] ||
        null;
      if (foundAccount) {
        effectiveId = foundAccount.id;
        targetSafeIds = foundAccount.safeIds;
        targetLabel = foundAccount.name;
        targetSubtitle =
          foundAccount.description ||
          `حساب سيولة يضم ${foundAccount.safeIds.length} خزائن مرتبطة`;
      } else {
        effectiveMode = 'all';
        effectiveId = null;
      }
    }

    // Fetch transactions, expenses, and closings for target safes
    let rawTxs: {
      id: string;
      safeId: string;
      type: string;
      amount: number;
      balanceBefore: number;
      balanceAfter: number;
      referenceId: string | null;
      notes: string | null;
      isRegistered: boolean;
      createdAt: Date;
      userName: string | null;
    }[] = [];

    let rawExpenses: {
      id: string;
      safeId: string | null;
      categoryId: string;
      amount: number;
      expenseDate: Date;
    }[] = [];

    let rawClosings: {
      id: string;
      safeId: string;
      closingDate: Date;
      expectedBalance: number;
      actualBalance: number;
      difference: number;
      isClosed: boolean;
      closedByName: string | null;
    }[] = [];

    if (targetSafeIds.length > 0) {
      [rawTxs, rawExpenses, rawClosings] = await Promise.all([
        db
          .select({
            id: safeTransactions.id,
            safeId: safeTransactions.safeId,
            type: safeTransactions.type,
            amount: safeTransactions.amount,
            balanceBefore: safeTransactions.balanceBefore,
            balanceAfter: safeTransactions.balanceAfter,
            referenceId: safeTransactions.referenceId,
            notes: safeTransactions.notes,
            isRegistered: safeTransactions.isRegistered,
            createdAt: safeTransactions.createdAt,
            userName: sql<string | null>`coalesce(nullif(trim(${users.systemSignature}), ''), ${users.fullName})`,
          })
          .from(safeTransactions)
          .leftJoin(users, eq(safeTransactions.userId, users.id))
          .where(inArray(safeTransactions.safeId, targetSafeIds))
          .orderBy(asc(safeTransactions.createdAt), asc(safeTransactions.id)),

        db
          .select({
            id: expenses.id,
            safeId: expenses.safeId,
            categoryId: expenses.categoryId,
            amount: expenses.amount,
            expenseDate: expenses.expenseDate,
          })
          .from(expenses)
          .where(inArray(expenses.safeId, targetSafeIds)),

        db
          .select({
            id: safeClosings.id,
            safeId: safeClosings.safeId,
            closingDate: safeClosings.closingDate,
            expectedBalance: safeClosings.expectedBalance,
            actualBalance: safeClosings.actualBalance,
            difference: safeClosings.difference,
            isClosed: safeClosings.isClosed,
            closedByName: sql<string | null>`coalesce(nullif(trim(${users.systemSignature}), ''), ${users.fullName})`,
          })
          .from(safeClosings)
          .leftJoin(users, eq(safeClosings.closedById, users.id))
          .where(inArray(safeClosings.safeId, targetSafeIds))
          .orderBy(desc(safeClosings.closingDate)),
      ]);
    }

    // Group transactions per safe chronologically to compute accurate opening & closing balances
    const txsBySafe = new Map<string, typeof rawTxs>();
    for (const tx of rawTxs) {
      const list = txsBySafe.get(tx.safeId) || [];
      list.push(tx);
      txsBySafe.set(tx.safeId, list);
    }

    const includedSafes = targetSafeIds
      .map((sid) => safeMap.get(sid))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .map((s) => {
        const sTxs = txsBySafe.get(s.id) || [];
        let openingBalance = 0;

        if (sTxs.length === 0) {
          openingBalance = Number(s.currentBalance || 0);
        } else if (!hasFrom || !fromDate) {
          openingBalance = Number(sTxs[0].balanceBefore || 0);
        } else {
          let lastBefore: (typeof sTxs)[number] | null = null;
          let firstOnOrAfter: (typeof sTxs)[number] | null = null;
          for (const tx of sTxs) {
            const txDate = new Date(tx.createdAt);
            if (txDate < fromDate) {
              lastBefore = tx;
            } else {
              firstOnOrAfter = tx;
              break;
            }
          }
          if (lastBefore) {
            openingBalance = Number(lastBefore.balanceAfter || 0);
          } else if (firstOnOrAfter) {
            openingBalance = Number(firstOnOrAfter.balanceBefore || 0);
          } else {
            openingBalance = Number(s.currentBalance || 0);
          }
        }

        const periodSafeTxs = hasRange
          ? sTxs.filter((tx) => isInRange(tx.createdAt))
          : sTxs;

        let totalInflow = 0;
        let totalOutflow = 0;
        for (const tx of periodSafeTxs) {
          const info = classifyTx(tx);
          if (info.isInflow) totalInflow += info.amount;
          else totalOutflow += info.amount;
        }

        const netMovement = round2(totalInflow - totalOutflow);
        const closingBalance =
          periodSafeTxs.length > 0
            ? round2(Number(periodSafeTxs[periodSafeTxs.length - 1].balanceAfter || 0))
            : hasTo
              ? round2(openingBalance)
              : round2(Number(s.currentBalance || 0));

        return {
          id: s.id,
          name: s.name,
          type: s.type,
          typeLabel: getSafeTypeLabel(s.type),
          isActive: Boolean(s.isActive),
          isLinkedToAccounts: Boolean(s.isLinkedToAccounts),
          openingBalance: round2(openingBalance),
          totalInflow: round2(totalInflow),
          totalOutflow: round2(totalOutflow),
          netMovement,
          closingBalance,
          currentBalance: round2(Number(s.currentBalance || 0)),
          transactionsCount: periodSafeTxs.length,
        };
      });

    const totalOpeningBalance = round2(
      includedSafes.reduce((sum, s) => sum + s.openingBalance, 0)
    );
    const totalClosingBalance = round2(
      includedSafes.reduce((sum, s) => sum + s.closingBalance, 0)
    );
    const totalCurrentLiveBalance = round2(
      includedSafes.reduce((sum, s) => sum + s.currentBalance, 0)
    );

    // Build chronological combined ledger for the selected range
    const periodRawTxs = hasRange
      ? rawTxs.filter((tx) => isInRange(tx.createdAt))
      : rawTxs;

    let runningCombined = totalOpeningBalance;
    let totalInflow = 0;
    let inflowCount = 0;
    let totalOutflow = 0;
    let outflowCount = 0;

    const byTypeMap = new Map<
      string,
      { type: string; label: string; isInflow: boolean; count: number; total: number }
    >();

    const chronologicalTransactions = periodRawTxs.map((tx) => {
      const info = classifyTx(tx);
      if (info.isInflow) {
        totalInflow += info.amount;
        inflowCount += 1;
        runningCombined = round2(runningCombined + info.amount);
      } else {
        totalOutflow += info.amount;
        outflowCount += 1;
        runningCombined = round2(runningCombined - info.amount);
      }

      const typeEntry = byTypeMap.get(tx.type) || {
        type: tx.type,
        label: info.label,
        isInflow: info.isInflow,
        count: 0,
        total: 0,
      };
      typeEntry.count += 1;
      typeEntry.total = round2(typeEntry.total + info.amount);
      byTypeMap.set(tx.type, typeEntry);

      const safeInfo = safeMap.get(tx.safeId);
      return {
        id: tx.id,
        safeId: tx.safeId,
        safeName: safeInfo?.name || 'خزنة',
        safeType: safeInfo?.type || 'CASH',
        safeTypeLabel: getSafeTypeLabel(safeInfo?.type),
        type: tx.type,
        typeLabel: info.label,
        isInflow: info.isInflow,
        amount: info.amount,
        balanceBefore: round2(Number(tx.balanceBefore || 0)),
        balanceAfter: round2(Number(tx.balanceAfter || 0)),
        combinedRunningBalance:
          effectiveMode === 'safe'
            ? round2(Number(tx.balanceAfter || 0))
            : runningCombined,
        referenceId: tx.referenceId || null,
        notes: tx.notes || null,
        userName: tx.userName || 'النظام',
        isRegistered: Boolean(tx.isRegistered),
        createdAt:
          tx.createdAt instanceof Date
            ? tx.createdAt.toISOString()
            : String(tx.createdAt),
      };
    });

    // Apply optional transaction type filter on returned ledger rows (summary keeps full period totals, plus filteredTotals)
    const filteredTransactions = chronologicalTransactions
      .filter((tx) => {
        if (txFilter === 'ALL') return true;
        if (txFilter === 'IN') return tx.isInflow;
        if (txFilter === 'OUT') return !tx.isInflow;
        if (txFilter === 'TRANSFER') {
          return tx.type === 'TRANSFER_IN' || tx.type === 'TRANSFER_OUT';
        }
        if (txFilter === 'DEPOSITS') {
          return (
            tx.type === 'INCOME' ||
            tx.type === 'EXTERNAL_DEPOSIT' ||
            tx.type === 'OPENING_BALANCE'
          );
        }
        return tx.type === txFilter;
      })
      .reverse(); // newest first for readability

    // Expenses by category in period
    const periodExpenses = hasRange
      ? rawExpenses.filter((e) => isInRange(e.expenseDate))
      : rawExpenses;

    const expCatMap = new Map<string, { categoryName: string; count: number; total: number }>();
    for (const exp of periodExpenses) {
      const catName = categoryMap.get(exp.categoryId) || 'مصروفات عامة';
      const entry = expCatMap.get(catName) || { categoryName: catName, count: 0, total: 0 };
      entry.count += 1;
      entry.total = round2(entry.total + Number(exp.amount || 0));
      expCatMap.set(catName, entry);
    }
    const expensesByCategory = Array.from(expCatMap.values()).sort(
      (a, b) => b.total - a.total
    );

    // Closings in period
    const periodClosings = (
      hasRange ? rawClosings.filter((c) => isInRange(c.closingDate)) : rawClosings
    ).map((c) => ({
      id: c.id,
      safeId: c.safeId,
      safeName: safeMap.get(c.safeId)?.name || 'خزنة',
      closingDate:
        c.closingDate instanceof Date
          ? c.closingDate.toISOString()
          : String(c.closingDate),
      expectedBalance: round2(Number(c.expectedBalance || 0)),
      actualBalance: round2(Number(c.actualBalance || 0)),
      difference: round2(Number(c.difference || 0)),
      isClosed: Boolean(c.isClosed),
      closedByName: c.closedByName || '—',
    }));

    const totalClosingsDiff = round2(
      periodClosings.reduce((sum, c) => sum + c.difference, 0)
    );

    return NextResponse.json({
      centerName,
      mode: effectiveMode,
      selectedId: effectiveId,
      targetLabel,
      targetSubtitle,
      from: fromParam,
      to: toParam,
      safesList,
      accountsList,
      summary: {
        openingBalance: totalOpeningBalance,
        totalInflow: round2(totalInflow),
        inflowCount,
        totalOutflow: round2(totalOutflow),
        outflowCount,
        netMovement: round2(totalInflow - totalOutflow),
        closingBalance: totalClosingBalance,
        currentLiveBalance: totalCurrentLiveBalance,
        transactionsCount: chronologicalTransactions.length,
        closingsCount: periodClosings.length,
        totalClosingsDiff,
      },
      includedSafes,
      byType: Array.from(byTypeMap.values()).sort((a, b) => b.total - a.total),
      expensesByCategory,
      transactions: filteredTransactions,
      closings: periodClosings,
    });
  } catch (error) {
    console.error('GET /api/reports/treasury error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل تقرير الخزينة / الحساب' },
      { status: 500 }
    );
  }
}
