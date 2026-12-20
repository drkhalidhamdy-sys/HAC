import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  expenses,
  invoices,
  paymentMethods,
  payments,
  refunds,
  safes,
  specialties,
} from '@/db/schema.ts';
import FinancialAnalysisClient from './FinancialAnalysisClient';

export const dynamic = 'force-dynamic';

export default async function FinanceAnalysisPage() {
  const [
    invoiceRows,
    expenseRows,
    paymentRows,
    refundRows,
    specialtyRows,
    safeRows,
  ] = await Promise.all([
    db
      .select({
        id: invoices.id,
        specialtyName: specialties.name,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
        createdAt: invoices.createdAt,
      })
      .from(invoices)
      .leftJoin(specialties, eq(invoices.specialtyId, specialties.id)),
    db
      .select({
        id: expenses.id,
        categoryName: expenseCategories.name,
        amount: expenses.amount,
        expenseDate: expenses.expenseDate,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id)),
    db
      .select({
        id: payments.id,
        methodName: paymentMethods.name,
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .leftJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.id)),
    db.select().from(refunds),
    db
      .select({ name: specialties.name })
      .from(specialties)
      .orderBy(asc(specialties.name)),
    db.select().from(safes).where(eq(safes.isActive, true)),
  ]);

  const totalSafeLiquidity = safeRows
    .filter((s) => s.isLinkedToAccounts)
    .reduce((acc, s) => acc + Number(s.currentBalance || 0), 0);

  return (
    <FinancialAnalysisClient
      invoices={invoiceRows.map((i) => ({
        id: i.id,
        specialtyName: i.specialtyName || 'عام',
        totalAmount: Number(i.totalAmount || 0),
        paidAmount: Number(i.paidAmount || 0),
        status: i.status,
        date: i.createdAt ? i.createdAt.toISOString().slice(0, 10) : '',
      }))}
      expenses={expenseRows.map((e) => ({
        id: e.id,
        categoryName: e.categoryName || 'مصروفات عامة',
        amount: Number(e.amount || 0),
        date: e.expenseDate ? e.expenseDate.toISOString().slice(0, 10) : '',
      }))}
      payments={paymentRows.map((p) => ({
        id: p.id,
        methodName: p.methodName || 'نقدي',
        amount: Number(p.amount || 0),
        date: p.paidAt ? p.paidAt.toISOString().slice(0, 10) : '',
      }))}
      refunds={refundRows.map((r) => ({
        id: r.id,
        amount: Number(r.amount || 0),
        date: r.createdAt ? r.createdAt.toISOString().slice(0, 10) : '',
      }))}
      specialties={specialtyRows.map((s) => s.name).filter(Boolean)}
      totalSafeLiquidity={totalSafeLiquidity}
    />
  );
}
