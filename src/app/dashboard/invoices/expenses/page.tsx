import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { expenseCategories, expenses, safes, users } from "@/db/schema.ts";
import { fetchSpecialExpensesContext } from "@/lib/special-expenses";
import { normalizeLegacyExpenseVouchers } from "@/lib/expense-voucher";
import ExpensesClient from "./ExpensesClient";

export const dynamic = "force-dynamic";

const DEFAULT_CATEGORIES = [
  "مستلزمات طبية وخامات",
  "كهرباء ومياه ومرافق",
  "إيجار وصيانة",
  "رواتب وأجور",
  "تسويق وإعلانات",
  "مصروفات نثرية وتشغيلية",
];

export default async function ExpensesPage() {
  let expenseRows: any[] = [];
  let categoryRows: any[] = [];
  let safeRows: any[] = [];
  let specialExpenses: any[] = [];
  let employees: any[] = [];
  let doctorsList: any[] = [];

  try {
    await normalizeLegacyExpenseVouchers();
    const [cats, sfs, specialCtx] = await Promise.all([
      db
        .select()
        .from(expenseCategories)
        .orderBy(asc(expenseCategories.name)),
      db.select().from(safes).orderBy(asc(safes.name)),
      fetchSpecialExpensesContext(),
    ]);

    categoryRows = cats;
    safeRows = sfs;
    specialExpenses = specialCtx.specialExpenses;
    employees = specialCtx.employees;
    doctorsList = specialCtx.doctors;

    if (categoryRows.length === 0) {
      categoryRows = await db
        .insert(expenseCategories)
        .values(
          DEFAULT_CATEGORIES.map((name) => ({
            name,
            parentId: null,
            isActive: true,
          }))
        )
        .returning();
    }

    if (safeRows.length === 0) {
      safeRows = await db
        .insert(safes)
        .values({ name: "الخزينة الرئيسية", currentBalance: 0, isActive: true })
        .returning();
    }

    const catMap = new Map(categoryRows.map((c) => [c.id, c]));

    const rawExpenses = await db
      .select({
        id: expenses.id,
        voucherNo: expenses.voucherNo,
        categoryId: expenses.categoryId,
        categoryName: expenseCategories.name,
        categoryParentId: expenseCategories.parentId,
        safeId: expenses.safeId,
        safeName: safes.name,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        isRetroactive: expenses.isRetroactive,
        retroactiveRequestId: expenses.retroactiveRequestId,
        recordedById: expenses.recordedById,
        recordedByName: users.fullName,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .leftJoin(
        expenseCategories,
        eq(expenses.categoryId, expenseCategories.id)
      )
      .leftJoin(safes, eq(expenses.safeId, safes.id))
      .leftJoin(users, eq(expenses.recordedById, users.id))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt))
      .limit(200);

    expenseRows = rawExpenses.map((row) => {
      const parentCat = row.categoryParentId
        ? catMap.get(row.categoryParentId)
        : null;
      return {
        ...row,
        mainCategoryId: parentCat ? parentCat.id : row.categoryId,
        mainCategoryName: parentCat
          ? parentCat.name
          : row.categoryName || "مصروف عام",
        subCategoryId: parentCat ? row.categoryId : null,
        subCategoryName: parentCat ? row.categoryName : null,
      };
    });
  } catch (error) {
    console.error("ExpensesPage query error:", error);
  }

  const ssrSafes = safeRows.map((s) => ({
    ...s,
    currentBalance: null,
  }));

  const ssrDoctors = doctorsList.map((d) => ({
    id: d.id,
    fullName: d.fullName,
    commissionRate: 0,
    totalRevenue: 0,
    doctorEarnedShare: 0,
    totalDoctorExpensesShare: 0,
    totalPaidOut: 0,
    netBalanceDue: 0,
  }));

  return (
    <ExpensesClient
      initialExpenses={JSON.parse(JSON.stringify(expenseRows))}
      initialCategories={JSON.parse(JSON.stringify(categoryRows))}
      initialSafes={JSON.parse(JSON.stringify(ssrSafes))}
      initialSpecialExpenses={JSON.parse(JSON.stringify(specialExpenses))}
      initialEmployees={JSON.parse(JSON.stringify(employees))}
      initialDoctors={JSON.parse(JSON.stringify(ssrDoctors))}
    />
  );
}
