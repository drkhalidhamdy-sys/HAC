import { db } from "@/db/index.ts";
import {
  appointments,
  doctorLedgers,
  doctors,
  expenseCategories,
  expenses,
  inventoryItems,
  invoices,
  patients,
  refunds,
  safes,
} from "@/db/schema.ts";
import { count, desc, eq } from "drizzle-orm";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export interface RevenueExpensePoint {
  key: string;
  label: string;
  revenue: number;
  expense: number;
}

export default async function DashboardPage() {
  let aptRows: any[] = [];
  let allAptsStatsRows: { status: string }[] = [];
  let patientsCount = 0;
  let doctorsCount = 0;
  let safeRows: any[] = [];
  let invoiceRows: any[] = [];
  let allInvoicesRows: {
    id: string;
    totalAmount: number;
    paidAmount: number;
    status: string;
    doctorId: string | null;
    createdAt: Date;
  }[] = [];
  let expenseRows: any[] = [];
  let allExpenseRows: {
    amount: number;
    description: string | null;
    expenseDate: Date;
    createdAt: Date;
  }[] = [];
  let allRefundsRows: { amount: number; createdAt: Date }[] = [];
  let allDoctorLedgerRows: {
    type: string;
    amount: number;
    createdAt: Date;
  }[] = [];
  let inventoryRows: any[] = [];
  let categoryRows: { id: string; name: string }[] = [];

  try {
    const [
      apts,
      allApts,
      pCountRes,
      dCountRes,
      sRows,
      invs,
      allInvs,
      exps,
      allExps,
      refs,
      docLedgers,
      invItems,
      expCats,
    ] = await Promise.all([
      db.query.appointments.findMany({
        with: { patient: true, doctor: true, specialty: true },
        orderBy: [desc(appointments.createdAt)],
        limit: 6,
      }),
      db.select({ status: appointments.status }).from(appointments),
      db.select({ value: count() }).from(patients),
      db.select({ value: count() }).from(doctors),
      db.select().from(safes).where(eq(safes.isActive, true)),
      db.query.invoices.findMany({
        with: { patient: true },
        orderBy: [desc(invoices.createdAt)],
        limit: 6,
      }),
      db
        .select({
          id: invoices.id,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
          doctorId: invoices.doctorId,
          createdAt: invoices.createdAt,
        })
        .from(invoices),
      db.select().from(expenses).orderBy(desc(expenses.createdAt)).limit(6),
      db
        .select({
          amount: expenses.amount,
          description: expenses.description,
          expenseDate: expenses.expenseDate,
          createdAt: expenses.createdAt,
        })
        .from(expenses),
      db
        .select({ amount: refunds.amount, createdAt: refunds.createdAt })
        .from(refunds),
      db
        .select({
          type: doctorLedgers.type,
          amount: doctorLedgers.amount,
          createdAt: doctorLedgers.createdAt,
        })
        .from(doctorLedgers),
      db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
      db
        .select({ id: expenseCategories.id, name: expenseCategories.name })
        .from(expenseCategories),
    ]);

    aptRows = apts;
    allAptsStatsRows = allApts;
    patientsCount = Number(pCountRes[0]?.value ?? 0);
    doctorsCount = Number(dCountRes[0]?.value ?? 0);
    safeRows = sRows;
    invoiceRows = invs;
    allInvoicesRows = allInvs;
    expenseRows = exps;
    allExpenseRows = allExps;
    allRefundsRows = refs;
    allDoctorLedgerRows = docLedgers;
    inventoryRows = invItems;
    categoryRows = expCats;
  } catch (error) {
    console.error("DashboardPage query error:", error);
  }

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const catMap = new Map(categoryRows.map((c) => [c.id, c.name]));

  const validInvoices = allInvoicesRows.filter((i) => i.status !== "CANCELLED");

  // 1. إيرادات هذا الشهر
  const monthRevenue = validInvoices
    .filter((i) => new Date(i.createdAt) >= startOfMonth)
    .reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);

  // 2. المبالغ المستحقة (المديونيات)
  const totalReceivables = validInvoices.reduce(
    (sum, i) =>
      sum + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
    0
  );

  // 3. مصروفات هذا الشهر
  const monthExpenses = allExpenseRows
    .filter((e) => new Date(e.expenseDate || e.createdAt) >= startOfMonth)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  // 4. صافي السيولة (تراكمي)
  const totalSafesBalance = safeRows.reduce(
    (sum: number, s: any) => sum + Number(s.currentBalance ?? 0),
    0
  );

  // 5 & 6. مستحقات الأطباء غير المصروفة (هذا الشهر / الأشهر السابقة)
  const parseDocDeduction = (descText: string | null): number => {
    if (!descText) return 0;
    if (descText.includes("[DOC_EXP:")) {
      const m = descText.match(/\|DOC:([0-9.]+)\|/);
      return m ? Number(m[1] || 0) : 0;
    }
    return 0;
  };

  let earnedThisMonth = 0;
  let earnedPrevMonths = 0;
  for (const row of allDoctorLedgerRows) {
    const dt = new Date(row.createdAt);
    const amt = Number(row.amount || 0);
    if (row.type === "EARNING" || amt > 0) {
      if (dt >= startOfMonth) earnedThisMonth += amt;
      else earnedPrevMonths += amt;
    }
  }

  let settledThisMonth = 0;
  let settledPrevMonths = 0;
  for (const ex of allExpenseRows) {
    const dt = new Date(ex.expenseDate || ex.createdAt);
    const descText = ex.description || "";
    const payoutAmt = descText.includes("[DOC_PAYOUT:")
      ? Number(ex.amount || 0)
      : parseDocDeduction(descText);
    if (payoutAmt > 0) {
      if (dt >= startOfMonth) settledThisMonth += payoutAmt;
      else settledPrevMonths += payoutAmt;
    }
  }

  const unpaidDoctorDuesThisMonth = Math.max(
    0,
    earnedThisMonth - settledThisMonth
  );
  const unpaidDoctorDuesPrevMonths = Math.max(
    0,
    earnedPrevMonths - settledPrevMonths
  );

  // 7. صافي الربح (تراكمي)
  const totalRevenue = validInvoices.reduce(
    (sum, i) => sum + Number(i.paidAmount || 0),
    0
  );
  const totalExpenses = allExpenseRows.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
  );
  const totalRefunds = allRefundsRows.reduce(
    (sum, r) => sum + Number(r.amount || 0),
    0
  );
  const netProfitCumulative = totalRevenue - totalExpenses - totalRefunds;

  // Daily Chart Series (Current Month Days 1..daysInMonth or up to 15/today)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const chartDaysCount = Math.max(14, Math.min(daysInMonth, now.getDate() + 2));
  const chartMap = new Map<number, { revenue: number; expense: number }>();
  for (let d = 1; d <= chartDaysCount; d++) {
    chartMap.set(d, { revenue: 0, expense: 0 });
  }

  for (const inv of validInvoices) {
    const dt = new Date(inv.createdAt);
    if (
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth()
    ) {
      const day = dt.getDate();
      const entry = chartMap.get(day) || { revenue: 0, expense: 0 };
      entry.revenue += Number(inv.paidAmount || 0);
      chartMap.set(day, entry);
    }
  }

  for (const ex of allExpenseRows) {
    const dt = new Date(ex.expenseDate || ex.createdAt);
    if (
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth()
    ) {
      const day = dt.getDate();
      const entry = chartMap.get(day) || { revenue: 0, expense: 0 };
      entry.expense += Number(ex.amount || 0);
      chartMap.set(day, entry);
    }
  }

  const chartSeries: RevenueExpensePoint[] = Array.from(chartMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([day, val]) => ({
      key: String(day),
      label: String(day),
      revenue: Math.round(val.revenue * 100) / 100,
      expense: Math.round(val.expense * 100) / 100,
    }));

  const activeAppointments = allAptsStatsRows.filter(
    (a) => !["COMPLETED", "CANCELLED", "مكتمل", "ملغي"].includes(a.status)
  ).length;

  const lowStockItems = inventoryRows.filter(
    (item) => Number(item.mainStockQty) <= Number(item.minStockAlert)
  );

  const enrichedExpenses = expenseRows.map((ex: any) => ({
    ...ex,
    categoryName: catMap.get(ex.categoryId) || "مصروفات عامة",
  }));

  return (
    <DashboardClient
      stats={{
        monthRevenue,
        totalReceivables,
        monthExpenses,
        totalSafesBalance,
        unpaidDoctorDuesThisMonth,
        unpaidDoctorDuesPrevMonths,
        netProfitCumulative,
        appointmentsCount: allAptsStatsRows.length,
        activeAppointments,
        patientsCount,
        doctorsCount,
        invoicesCount: validInvoices.length,
        totalRevenue,
        totalExpenses,
        inventoryTotalCount: inventoryRows.length,
        lowStockCount: lowStockItems.length,
      }}
      chartSeries={chartSeries}
      appointments={JSON.parse(JSON.stringify(aptRows))}
      safes={JSON.parse(JSON.stringify(safeRows))}
      invoices={JSON.parse(JSON.stringify(invoiceRows))}
      expenses={JSON.parse(JSON.stringify(enrichedExpenses))}
      lowStockItems={JSON.parse(JSON.stringify(lowStockItems.slice(0, 6)))}
    />
  );
}
