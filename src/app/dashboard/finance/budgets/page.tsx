import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  expenses,
  financialBudgets,
  invoices,
  specialties,
} from '@/db/schema.ts';
import BudgetsClient from './BudgetsClient';

export const dynamic = 'force-dynamic';

export default async function FinanceBudgetsPage() {
  const [budgetRows, categoryRows, specialtyRows, expenseRows, invoiceRows] =
    await Promise.all([
      db
        .select({
          id: financialBudgets.id,
          title: financialBudgets.title,
          period: financialBudgets.period,
          type: financialBudgets.type,
          categoryId: financialBudgets.categoryId,
          categoryName: expenseCategories.name,
          specialtyId: financialBudgets.specialtyId,
          specialtyName: specialties.name,
          plannedAmount: financialBudgets.plannedAmount,
          manualActualAmount: financialBudgets.manualActualAmount,
          status: financialBudgets.status,
          notes: financialBudgets.notes,
          createdAt: financialBudgets.createdAt,
        })
        .from(financialBudgets)
        .leftJoin(
          expenseCategories,
          eq(financialBudgets.categoryId, expenseCategories.id)
        )
        .leftJoin(specialties, eq(financialBudgets.specialtyId, specialties.id))
        .orderBy(desc(financialBudgets.period), desc(financialBudgets.createdAt)),
      db
        .select({ id: expenseCategories.id, name: expenseCategories.name })
        .from(expenseCategories)
        .orderBy(asc(expenseCategories.name)),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .orderBy(asc(specialties.name)),
      db
        .select({
          categoryId: expenses.categoryId,
          amount: expenses.amount,
          expenseDate: expenses.expenseDate,
        })
        .from(expenses),
      db
        .select({
          specialtyId: invoices.specialtyId,
          totalAmount: invoices.totalAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices),
    ]);

  return (
    <BudgetsClient
      initialItems={budgetRows.map((r) => ({
        id: r.id,
        title: r.title,
        period: r.period,
        type: r.type,
        categoryId: r.categoryId || '',
        categoryName: r.categoryName || '',
        specialtyId: r.specialtyId || '',
        specialtyName: r.specialtyName || '',
        plannedAmount: Number(r.plannedAmount || 0),
        manualActualAmount:
          r.manualActualAmount !== null && r.manualActualAmount !== undefined
            ? Number(r.manualActualAmount)
            : null,
        status: r.status,
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))}
      expenseCategories={categoryRows}
      specialties={specialtyRows}
      actualExpenses={expenseRows.map((e) => ({
        categoryId: e.categoryId,
        amount: Number(e.amount || 0),
        date: e.expenseDate ? e.expenseDate.toISOString().slice(0, 10) : '',
      }))}
      actualInvoices={invoiceRows.map((i) => ({
        specialtyId: i.specialtyId || '',
        totalAmount: Number(i.totalAmount || 0),
        status: i.status,
        date: i.createdAt ? i.createdAt.toISOString().slice(0, 10) : '',
      }))}
    />
  );
}
