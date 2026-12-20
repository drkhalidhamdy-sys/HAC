import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  expenseCategories,
  expenses,
  fixedAssets,
  inventoryDoctorDisbursements,
  inventoryInvoices,
  inventoryItems,
  inventoryMovements,
  invoices,
  paymentMethods,
  payments,
  refunds,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import FinancialStatementsClient from './FinancialStatementsClient';

export const dynamic = 'force-dynamic';

export default async function FinanceStatementsPage() {
  const [
    safeRows,
    invoiceRows,
    expenseRows,
    refundRows,
    paymentRows,
    safeTxRows,
    assetRows,
    ledgerRows,
    inventoryItemRows,
    inventoryInvoiceRows,
    disbursementRows,
    inventoryMovementRows,
  ] = await Promise.all([
    db.select().from(safes).orderBy(asc(safes.createdAt), desc(safes.currentBalance)),
    db
      .select({
        id: invoices.id,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
        createdAt: invoices.createdAt,
      })
      .from(invoices),
    db
      .select({
        id: expenses.id,
        categoryName: expenseCategories.name,
        safeId: expenses.safeId,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id)),
    db
      .select({
        id: refunds.id,
        safeId: refunds.safeId,
        amount: refunds.amount,
        reason: refunds.reason,
        createdAt: refunds.createdAt,
      })
      .from(refunds),
    db
      .select({
        id: payments.id,
        safeId: payments.safeId,
        paymentMethodName: paymentMethods.name,
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .leftJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.id)),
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
      .from(safeTransactions),
    db.select().from(fixedAssets),
    db
      .select({
        id: doctorLedgers.id,
        type: doctorLedgers.type,
        amount: doctorLedgers.amount,
        createdAt: doctorLedgers.createdAt,
      })
      .from(doctorLedgers),
    db
      .select({
        id: inventoryItems.id,
        mainStockQty: inventoryItems.mainStockQty,
        unitCost: inventoryItems.unitCost,
        isActive: inventoryItems.isActive,
      })
      .from(inventoryItems),
    db
      .select({
        id: inventoryInvoices.id,
        type: inventoryInvoices.type,
        status: inventoryInvoices.status,
        totalAmount: inventoryInvoices.totalAmount,
        paidAmount: inventoryInvoices.paidAmount,
        invoiceDate: inventoryInvoices.invoiceDate,
      })
      .from(inventoryInvoices),
    db
      .select({
        id: inventoryDoctorDisbursements.id,
        voucherNumber: inventoryDoctorDisbursements.voucherNumber,
        totalCost: inventoryDoctorDisbursements.totalCost,
        doctorShareAmount: inventoryDoctorDisbursements.doctorShareAmount,
        storeShareAmount: inventoryDoctorDisbursements.storeShareAmount,
        itemsJson: inventoryDoctorDisbursements.itemsJson,
        status: inventoryDoctorDisbursements.status,
        disbursedDate: inventoryDoctorDisbursements.disbursedDate,
      })
      .from(inventoryDoctorDisbursements),
    db
      .select({
        id: inventoryMovements.id,
        movementType: inventoryMovements.movementType,
        quantityDelta: inventoryMovements.quantityDelta,
        unitCost: inventoryMovements.unitCost,
        createdAt: inventoryMovements.createdAt,
      })
      .from(inventoryMovements),
  ]);

  const toDateStr = (d: Date | string | null | undefined) => {
    if (!d) return '';
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const inventoryStockValue = Math.round(
    inventoryItemRows
      .filter((it) => it.isActive !== false)
      .reduce(
        (acc, it) =>
          acc + Math.max(0, Number(it.mainStockQty || 0)) * Math.max(0, Number(it.unitCost || 0)),
        0
      ) * 100
  ) / 100;

  const supplierPayablesTotal = Math.round(
    inventoryInvoiceRows
      .filter((inv) => inv.type === 'PURCHASE' && inv.status === 'POSTED')
      .reduce(
        (acc, inv) =>
          acc + Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0)),
        0
      ) * 100
  ) / 100;

  const normalizedDisbursements = disbursementRows
    .filter((d) => d.status === 'POSTED')
    .map((d) => {
      const lines = Array.isArray(d.itemsJson)
        ? (d.itemsJson as { baseTotalCost?: number; totalCost?: number }[])
        : [];
      const computedBase = lines.reduce((sum, l) => {
        const val =
          typeof l?.baseTotalCost === 'number' && Number.isFinite(l.baseTotalCost)
            ? l.baseTotalCost
            : Number(l?.totalCost || 0);
        return sum + val;
      }, 0);
      const totalBilling = Number(d.totalCost || 0);
      const baseCost =
        lines.length > 0 ? Math.round(computedBase * 100) / 100 : totalBilling;
      return {
        id: d.id,
        voucherNumber: d.voucherNumber,
        totalBilling,
        baseCost,
        doctorShareAmount: Number(d.doctorShareAmount || 0),
        clinicShareAmount: Number(d.storeShareAmount || 0),
        date: toDateStr(d.disbursedDate),
      };
    });

  return (
    <FinancialStatementsClient
      safes={safeRows.map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        currentBalance: Number(s.currentBalance || 0),
        isLinkedToAccounts: Boolean(s.isLinkedToAccounts),
        isActive: Boolean(s.isActive),
      }))}
      invoices={invoiceRows.map((i) => ({
        id: i.id,
        totalAmount: Number(i.totalAmount || 0),
        paidAmount: Number(i.paidAmount || 0),
        status: i.status,
        date: toDateStr(i.createdAt),
      }))}
      expenses={expenseRows.map((e) => ({
        id: e.id,
        categoryName: e.categoryName || 'أخرى',
        safeId: e.safeId || null,
        amount: Number(e.amount || 0),
        description: e.description || '',
        date: toDateStr(e.expenseDate),
      }))}
      refunds={refundRows.map((r) => ({
        id: r.id,
        safeId: r.safeId,
        amount: Number(r.amount || 0),
        reason: r.reason || '',
        date: toDateStr(r.createdAt),
      }))}
      payments={paymentRows.map((p) => ({
        id: p.id,
        safeId: p.safeId,
        paymentMethodName: p.paymentMethodName || 'نقداً',
        amount: Number(p.amount || 0),
        date: toDateStr(p.paidAt),
      }))}
      safeTransactions={safeTxRows.map((t) => ({
        id: t.id,
        safeId: t.safeId,
        type: t.type,
        amount: Number(t.amount || 0),
        referenceId: t.referenceId || null,
        notes: t.notes || '',
        date: toDateStr(t.createdAt),
      }))}
      fixedAssets={assetRows.map((a) => ({
        id: a.id,
        name: a.name,
        purchaseCost: Number(a.purchaseCost || 0),
        salvageValue: Number(a.salvageValue || 0),
        usefulLifeYears: Number(a.usefulLifeYears || 5),
        purchaseDate: toDateStr(a.purchaseDate),
        status: a.status,
      }))}
      doctorLedgers={ledgerRows.map((l) => ({
        id: l.id,
        type: l.type,
        amount: Number(l.amount || 0),
        date: toDateStr(l.createdAt),
      }))}
      inventoryStockValue={inventoryStockValue}
      supplierPayablesTotal={supplierPayablesTotal}
      doctorDisbursements={normalizedDisbursements}
      inventoryMovements={inventoryMovementRows.map((m) => ({
        id: m.id,
        movementType: m.movementType,
        quantityDelta: Number(m.quantityDelta || 0),
        unitCost: Number(m.unitCost || 0),
        date: toDateStr(m.createdAt),
      }))}
    />
  );
}