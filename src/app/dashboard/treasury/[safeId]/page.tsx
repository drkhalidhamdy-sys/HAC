import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index.ts";
import {
  expenseCategories,
  expenses,
  invoices,
  patients,
  paymentMethods,
  payments,
  safeClosings,
  safes,
  safeTransactions,
  users,
} from "@/db/schema.ts";
import SafeDetailClient from "./SafeDetailClient";
import { getUserSystemSignature } from "@/lib/user-signature";

export const dynamic = "force-dynamic";

export default async function SafeDetailPage({
  params,
}: {
  params: Promise<{ safeId: string }>;
}) {
  const { safeId } = await params;

  const [safe] = await db
    .select()
    .from(safes)
    .where(eq(safes.id, safeId))
    .limit(1);

  if (!safe) {
    notFound();
  }

  const registeredByUser = alias(users, "registered_by_user");

  const [
    transactionsRows,
    expensesRows,
    paymentsRows,
    closingsRows,
    otherSafesRows,
    categoryRows,
  ] = await Promise.all([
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
        registeredAt: safeTransactions.registeredAt,
        registeredById: safeTransactions.registeredById,
        createdAt: safeTransactions.createdAt,
        userName: users.fullName,
        userSignature: users.systemSignature,
        registeredByName: registeredByUser.fullName,
        registeredBySignature: registeredByUser.systemSignature,
      })
      .from(safeTransactions)
      .leftJoin(users, eq(safeTransactions.userId, users.id))
      .leftJoin(
        registeredByUser,
        eq(safeTransactions.registeredById, registeredByUser.id)
      )
      .where(eq(safeTransactions.safeId, safeId))
      .orderBy(desc(safeTransactions.createdAt))
      .limit(300),

    db
      .select({
        id: expenses.id,
        voucherNo: expenses.voucherNo,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        createdAt: expenses.createdAt,
        categoryName: expenseCategories.name,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .where(eq(expenses.safeId, safeId))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
      .limit(200),

    db
      .select({
        id: payments.id,
        receiptNumber: payments.receiptNumber,
        amount: payments.amount,
        paidAt: payments.paidAt,
        invoiceNumber: invoices.invoiceNumber,
        patientName: patients.fullName,
        paymentMethodName: paymentMethods.name,
      })
      .from(payments)
      .leftJoin(invoices, eq(payments.invoiceId, invoices.id))
      .leftJoin(patients, eq(invoices.patientId, patients.id))
      .leftJoin(paymentMethods, eq(payments.paymentMethodId, paymentMethods.id))
      .where(eq(payments.safeId, safeId))
      .orderBy(desc(payments.paidAt))
      .limit(200),

    db
      .select({
        id: safeClosings.id,
        closingDate: safeClosings.closingDate,
        expectedBalance: safeClosings.expectedBalance,
        actualBalance: safeClosings.actualBalance,
        difference: safeClosings.difference,
        isClosed: safeClosings.isClosed,
        closedByName: users.fullName,
        closedBySignature: users.systemSignature,
      })
      .from(safeClosings)
      .leftJoin(users, eq(safeClosings.closedById, users.id))
      .where(eq(safeClosings.safeId, safeId))
      .orderBy(desc(safeClosings.closingDate))
      .limit(60),

    db.select().from(safes).orderBy(asc(safes.createdAt), asc(safes.name)),
    db.select().from(expenseCategories).orderBy(asc(expenseCategories.name)),
  ]);

  const mappedTransactions = transactionsRows.map((tx) => ({
    ...tx,
    userName: getUserSystemSignature(
      { fullName: tx.userName, systemSignature: tx.userSignature },
      ""
    ) || null,
    registeredByName: tx.registeredById
      ? getUserSystemSignature(
          { fullName: tx.registeredByName, systemSignature: tx.registeredBySignature },
          ""
        ) || null
      : null,
  }));

  const mappedClosings = closingsRows.map((c) => ({
    ...c,
    closedByName:
      getUserSystemSignature(
        { fullName: c.closedByName, systemSignature: c.closedBySignature },
        ""
      ) || null,
  }));

  return (
    <SafeDetailClient
      initialSafe={JSON.parse(JSON.stringify(safe))}
      transactions={JSON.parse(JSON.stringify(mappedTransactions))}
      expenses={JSON.parse(JSON.stringify(expensesRows))}
      payments={JSON.parse(JSON.stringify(paymentsRows))}
      closings={JSON.parse(JSON.stringify(mappedClosings))}
      allSafes={JSON.parse(JSON.stringify(otherSafesRows))}
      expenseCategories={JSON.parse(JSON.stringify(categoryRows))}
    />
  );
}
