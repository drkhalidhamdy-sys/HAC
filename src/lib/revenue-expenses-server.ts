import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctors,
  expenseCategories,
  expenses,
  invoices,
  patients,
  paymentMethods,
  payments,
  refunds,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { resolveEffectivePermissions } from '@/lib/permissions';

export type LedgerEntryKind = 'REVENUE' | 'EXPENSE' | 'REFUND';

export interface RevenueExpenseEntry {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO
  timeLabel: string; // HH:mm
  kind: LedgerEntryKind;
  sourceLabel: string; // تحصيل فاتورة | إيراد خزنة | سند مصروف | مصروف خزنة | مرتجع فاتورة
  referenceNo: string;
  categoryOrMethod: string;
  partyName: string;
  description: string;
  safeId: string | null;
  safeName: string;
  safeLinkedToAccounts: boolean;
  revenueAmount: number;
  expenseAmount: number;
  refundAmount: number;
  netImpact: number;
  isRetroactive?: boolean;
  recordedAt?: string;
  retroactiveRequestId?: string | null;
}

export interface RevenueExpenseSafeOption {
  id: string;
  name: string;
  type: string;
  isLinkedToAccounts: boolean;
}

export interface RevenueExpensePayload {
  entries: RevenueExpenseEntry[];
  safes: RevenueExpenseSafeOption[];
  categoriesAndMethods: string[];
  generatedAt: string;
}

function round2(n: number): number {
  const safe = Number(n || 0);
  if (!Number.isFinite(safe)) return 0;
  return Math.round(safe * 100) / 100;
}

function toYmd(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimeLabel(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function checkRevenueExpensesViewPermission(dbUser: {
  role: string;
  permissions?: unknown;
}): boolean {
  if (dbUser.role === 'SUPER_ADMIN') {
    return true;
  }
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(
    eff.subModules['invoices:revenue-expenses']?.view ||
      eff.subModules['finance:statements']?.view ||
      eff.critical.viewFinancialTotals
  );
}

export async function loadRevenueExpensesData(): Promise<RevenueExpensePayload> {
  const [
    safeRows,
    paymentRows,
    refundRows,
    expenseRows,
    safeTxRows,
  ] = await Promise.all([
    db.select().from(safes).orderBy(asc(safes.name)),
    db
      .select({
        id: payments.id,
        receiptNumber: payments.receiptNumber,
        amount: payments.amount,
        paidAt: payments.paidAt,
        safeId: payments.safeId,
        paymentMethodName: paymentMethods.name,
        invoiceNumber: invoices.invoiceNumber,
        invoiceNotes: invoices.notes,
        invoiceDate: invoices.invoiceDate,
        invoiceCreatedAt: invoices.createdAt,
        invoiceIsRetroactive: invoices.isRetroactive,
        invoiceRetroactiveRequestId: invoices.retroactiveRequestId,
        patientName: patients.fullName,
        doctorName: doctors.fullName,
      })
      .from(payments)
      .leftJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.id))
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(doctors, eq(invoices.doctorId, doctors.id))
      .orderBy(desc(payments.paidAt)),
    db
      .select({
        id: refunds.id,
        amount: refunds.amount,
        reason: refunds.reason,
        createdAt: refunds.createdAt,
        safeId: refunds.safeId,
        invoiceNumber: invoices.invoiceNumber,
        patientName: patients.fullName,
      })
      .from(refunds)
      .leftJoin(invoices, eq(refunds.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .orderBy(desc(refunds.createdAt)),
    db
      .select({
        id: expenses.id,
        voucherNo: expenses.voucherNo,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        createdAt: expenses.createdAt,
        isRetroactive: expenses.isRetroactive,
        retroactiveRequestId: expenses.retroactiveRequestId,
        safeId: expenses.safeId,
        categoryName: expenseCategories.name,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .orderBy(desc(expenses.expenseDate)),
    db
      .select({
        id: safeTransactions.id,
        safeId: safeTransactions.safeId,
        type: safeTransactions.type,
        amount: safeTransactions.amount,
        referenceId: safeTransactions.referenceId,
        notes: safeTransactions.notes,
        createdAt: safeTransactions.createdAt,
      })
      .from(safeTransactions)
      .orderBy(desc(safeTransactions.createdAt)),
  ]);

  const safeMap = new Map(
    safeRows.map((s) => [
      s.id,
      {
        id: s.id,
        name: s.name,
        type: s.type,
        isLinkedToAccounts: Boolean(s.isLinkedToAccounts),
      },
    ])
  );

  const entries: RevenueExpenseEntry[] = [];
  const categorySet = new Set<string>();

  // 1. Invoice Payment Collections -> REVENUE
  for (const p of paymentRows) {
    const safe = p.safeId ? safeMap.get(p.safeId) : undefined;
    const amt = round2(Math.abs(Number(p.amount || 0)));
    if (amt <= 0) continue;
    const methodName = (p.paymentMethodName || 'نقداً').trim();
    const catLabel = `تحصيل - ${methodName}`;
    categorySet.add(catLabel);

    const partyParts = [p.patientName, p.doctorName ? `(${p.doctorName})` : '']
      .filter(Boolean)
      .join(' ');

    const invDateYmd = toYmd(p.invoiceDate);
    const invCreatedYmd = toYmd(p.invoiceCreatedAt);
    const isRetroInvoice =
      Boolean(p.invoiceIsRetroactive) ||
      (Boolean(invDateYmd) && Boolean(invCreatedYmd) && invDateYmd < invCreatedYmd);
    const effectiveDt =
      isRetroInvoice && p.invoiceDate ? p.invoiceDate : p.paidAt;
    const recordedDt = p.invoiceCreatedAt || p.paidAt;

    entries.push({
      id: `pay:${p.id}`,
      date: toYmd(effectiveDt),
      timestamp: effectiveDt ? effectiveDt.toISOString() : '',
      timeLabel: toTimeLabel(effectiveDt),
      kind: 'REVENUE',
      sourceLabel: 'تحصيل فاتورة',
      referenceNo: p.receiptNumber || p.invoiceNumber || '-',
      categoryOrMethod: catLabel,
      partyName: partyParts || 'مريض',
      description: p.invoiceNumber
        ? `سداد فاتورة رقم ${p.invoiceNumber}${p.invoiceNotes ? ` — ${p.invoiceNotes}` : ''}`
        : p.invoiceNotes || 'تحصيل فاتورة طبية',
      safeId: p.safeId || null,
      safeName: safe?.name || 'غير محدد',
      safeLinkedToAccounts: safe ? safe.isLinkedToAccounts : true,
      revenueAmount: amt,
      expenseAmount: 0,
      refundAmount: 0,
      netImpact: amt,
      isRetroactive: isRetroInvoice,
      recordedAt: recordedDt ? recordedDt.toISOString() : undefined,
      retroactiveRequestId: p.invoiceRetroactiveRequestId || null,
    });
  }

  // 2. Invoice Refunds -> REFUND
  for (const r of refundRows) {
    const safe = r.safeId ? safeMap.get(r.safeId) : undefined;
    const amt = round2(Math.abs(Number(r.amount || 0)));
    if (amt <= 0) continue;
    const catLabel = 'مرتجعات فواتير';
    categorySet.add(catLabel);

    entries.push({
      id: `ref:${r.id}`,
      date: toYmd(r.createdAt),
      timestamp: r.createdAt ? r.createdAt.toISOString() : '',
      timeLabel: toTimeLabel(r.createdAt),
      kind: 'REFUND',
      sourceLabel: 'مرتجع فاتورة',
      referenceNo: r.invoiceNumber || '-',
      categoryOrMethod: catLabel,
      partyName: r.patientName || 'مريض',
      description: r.reason || 'استرداد مبلغ فاتورة',
      safeId: r.safeId || null,
      safeName: safe?.name || 'غير محدد',
      safeLinkedToAccounts: safe ? safe.isLinkedToAccounts : true,
      revenueAmount: 0,
      expenseAmount: 0,
      refundAmount: amt,
      netImpact: -amt,
    });
  }

  // 3. Operating Expenses -> EXPENSE
  for (const ex of expenseRows) {
    const safe = ex.safeId ? safeMap.get(ex.safeId) : undefined;
    const amt = round2(Math.abs(Number(ex.amount || 0)));
    if (amt <= 0) continue;
    const catLabel = (ex.categoryName || 'مصروفات أخرى').trim();
    categorySet.add(catLabel);

    const expDateYmd = toYmd(ex.expenseDate);
    const expCreatedYmd = toYmd(ex.createdAt);
    const isRetroExpense =
      Boolean(ex.isRetroactive) ||
      (Boolean(expDateYmd) && Boolean(expCreatedYmd) && expDateYmd < expCreatedYmd);

    entries.push({
      id: `exp:${ex.id}`,
      date: expDateYmd,
      timestamp: ex.expenseDate ? ex.expenseDate.toISOString() : '',
      timeLabel: toTimeLabel(ex.expenseDate),
      kind: 'EXPENSE',
      sourceLabel: 'سند مصروف',
      referenceNo: ex.voucherNo || '-',
      categoryOrMethod: catLabel,
      partyName: catLabel,
      description: ex.description || `سند صرف — ${catLabel}`,
      safeId: ex.safeId || null,
      safeName: safe?.name || 'بدون خزنة محددة',
      safeLinkedToAccounts: safe ? safe.isLinkedToAccounts : true,
      revenueAmount: 0,
      expenseAmount: amt,
      refundAmount: 0,
      netImpact: -amt,
      isRetroactive: isRetroExpense,
      recordedAt: ex.createdAt ? ex.createdAt.toISOString() : undefined,
      retroactiveRequestId: ex.retroactiveRequestId || null,
    });
  }

  // 4. Standalone Safe Inflows / Outflows (avoiding double-counting invoice payments & expense vouchers)
  for (const tx of safeTxRows) {
    const safe = tx.safeId ? safeMap.get(tx.safeId) : undefined;
    const notes = (tx.notes || '').trim();
    const amt = round2(Math.abs(Number(tx.amount || 0)));
    if (amt <= 0) continue;

    if (tx.type === 'INCOME') {
      const isDuplicateReceipt =
        notes.startsWith('تحصيل فاتورة') ||
        notes.startsWith('تحصيل متبقي') ||
        notes.startsWith('[إلغاء مصروف');
      if (isDuplicateReceipt) continue;

      const catLabel = 'إيرادات خزنة متنوعة';
      categorySet.add(catLabel);

      entries.push({
        id: `stx-in:${tx.id}`,
        date: toYmd(tx.createdAt),
        timestamp: tx.createdAt ? tx.createdAt.toISOString() : '',
        timeLabel: toTimeLabel(tx.createdAt),
        kind: 'REVENUE',
        sourceLabel: 'إيراد خزنة',
        referenceNo: tx.referenceId || '-',
        categoryOrMethod: catLabel,
        partyName: safe?.name || 'خزنة',
        description: notes || 'إيداع إيراد مباشر بالخزنة',
        safeId: tx.safeId || null,
        safeName: safe?.name || 'غير محدد',
        safeLinkedToAccounts: safe ? safe.isLinkedToAccounts : true,
        revenueAmount: amt,
        expenseAmount: 0,
        refundAmount: 0,
        netImpact: amt,
      });
    } else if (tx.type === 'EXPENSE') {
      const isDuplicateVoucher = notes.startsWith('[مصروف:');
      if (isDuplicateVoucher) continue;

      const isDoctorPayout =
        notes.includes('طبيب') || notes.includes('مستحقات د.') || notes.includes('د/');
      const catLabel = isDoctorPayout ? 'مستحقات أطباء' : 'مصروفات خزنة مباشرة';
      categorySet.add(catLabel);

      entries.push({
        id: `stx-out:${tx.id}`,
        date: toYmd(tx.createdAt),
        timestamp: tx.createdAt ? tx.createdAt.toISOString() : '',
        timeLabel: toTimeLabel(tx.createdAt),
        kind: 'EXPENSE',
        sourceLabel: isDoctorPayout ? 'صرف مستحقات طبيب' : 'مصروف خزنة',
        referenceNo: tx.referenceId || '-',
        categoryOrMethod: catLabel,
        partyName: isDoctorPayout ? 'صرف طبيب' : safe?.name || 'خزنة',
        description: notes || 'صرف مباشر من الخزنة',
        safeId: tx.safeId || null,
        safeName: safe?.name || 'غير محدد',
        safeLinkedToAccounts: safe ? safe.isLinkedToAccounts : true,
        revenueAmount: 0,
        expenseAmount: amt,
        refundAmount: 0,
        netImpact: -amt,
      });
    }
  }

  // Sort newest first by timestamp / date
  entries.sort((a, b) => {
    const tA = a.timestamp || a.date;
    const tB = b.timestamp || b.date;
    return tB.localeCompare(tA);
  });

  return {
    entries,
    safes: Array.from(safeMap.values()),
    categoriesAndMethods: Array.from(categorySet).sort((a, b) =>
      a.localeCompare(b, 'ar')
    ),
    generatedAt: new Date().toISOString(),
  };
}
