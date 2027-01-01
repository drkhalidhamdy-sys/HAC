import { NextResponse } from 'next/server';
import { count, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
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
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule } from '@/lib/permissions';
import {
  resolveAllowedDashboardWidgetIds,
  sanitizeDashboardWidgetIds,
  SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS,
  type DashboardWidgetId,
} from '@/lib/dashboard-widgets';

export interface RevenueExpensePoint {
  key: string;
  label: string;
  revenue: number;
  expense: number;
}

function extractUserWidgets(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (
    auth.dbUser.role !== 'SUPER_ADMIN' &&
    !canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'dashboard')
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الوصول إلى لوحة التحكم' },
      { status: 403 }
    );
  }

  try {
    const allowedWidgets = resolveAllowedDashboardWidgetIds(
      auth.dbUser.role,
      auth.dbUser.permissions
    );
    const allowedSet = new Set<DashboardWidgetId>(allowedWidgets);

    const { searchParams } = new URL(req.url);
    const requestedParam = searchParams.get('widgets');

    let activeWidgets: DashboardWidgetId[];
    if (requestedParam !== null) {
      const requestedList = requestedParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      activeWidgets = sanitizeDashboardWidgetIds(requestedList).filter((id) =>
        allowedSet.has(id)
      );
    } else {
      const userWidgets = extractUserWidgets(auth.dbUser.dashboardWidgets);
      const rawWidgets = Array.isArray(userWidgets.dashboardHomeWidgets)
        ? sanitizeDashboardWidgetIds(userWidgets.dashboardHomeWidgets)
        : auth.dbUser.role === 'SUPER_ADMIN'
          ? [...SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS]
          : [];
      activeWidgets = rawWidgets.filter((id) => allowedSet.has(id));
    }

    const activeSet = new Set<DashboardWidgetId>(activeWidgets);

    const needFinancialKpis = activeSet.has('financial_kpis');
    const needChart = activeSet.has('revenue_vs_expenses_chart');
    const needAppointments = activeSet.has('today_appointments');
    const needSafes = activeSet.has('safes_summary') || needFinancialKpis;
    const needRecentInvoices = activeSet.has('recent_invoices');
    const needRecentExpenses = activeSet.has('recent_expenses');
    const needInventory = activeSet.has('inventory_alerts');

    // If user has no active analytical widgets, return empty immediately (zero unnecessary queries)
    if (activeSet.size === 0) {
      return NextResponse.json({
        stats: {},
        chartSeries: [],
        appointments: [],
        safes: [],
        invoices: [],
        expenses: [],
        lowStockItems: [],
      });
    }

    const needAllInvoices = needFinancialKpis || needChart;
    const needAllExpenses = needFinancialKpis || needChart;

    const [
      aptRows,
      allAptsStatsRows,
      pCountRes,
      dCountRes,
      safeRows,
      invoiceRows,
      allInvoicesRows,
      expenseRows,
      allExpenseRows,
      allRefundsRows,
      allDoctorLedgerRows,
      inventoryRows,
      categoryRows,
    ] = await Promise.all([
      needAppointments
        ? db.query.appointments.findMany({
            with: { patient: true, doctor: true, specialty: true },
            orderBy: [desc(appointments.createdAt)],
            limit: 6,
          })
        : Promise.resolve([]),
      needAppointments
        ? db.select({ status: appointments.status }).from(appointments)
        : Promise.resolve([]),
      needFinancialKpis
        ? db.select({ value: count() }).from(patients)
        : Promise.resolve([{ value: 0 }]),
      needFinancialKpis
        ? db.select({ value: count() }).from(doctors)
        : Promise.resolve([{ value: 0 }]),
      needSafes
        ? db.select().from(safes).where(eq(safes.isActive, true))
        : Promise.resolve([]),
      needRecentInvoices
        ? db.query.invoices.findMany({
            with: { patient: true },
            orderBy: [desc(invoices.createdAt)],
            limit: 6,
          })
        : Promise.resolve([]),
      needAllInvoices
        ? db
            .select({
              id: invoices.id,
              totalAmount: invoices.totalAmount,
              paidAmount: invoices.paidAmount,
              status: invoices.status,
              doctorId: invoices.doctorId,
              createdAt: invoices.createdAt,
            })
            .from(invoices)
        : Promise.resolve([]),
      needRecentExpenses
        ? db.select().from(expenses).orderBy(desc(expenses.createdAt)).limit(6)
        : Promise.resolve([]),
      needAllExpenses
        ? db
            .select({
              amount: expenses.amount,
              description: expenses.description,
              expenseDate: expenses.expenseDate,
              createdAt: expenses.createdAt,
            })
            .from(expenses)
        : Promise.resolve([]),
      needFinancialKpis
        ? db
            .select({ amount: refunds.amount, createdAt: refunds.createdAt })
            .from(refunds)
        : Promise.resolve([]),
      needFinancialKpis
        ? db
            .select({
              type: doctorLedgers.type,
              amount: doctorLedgers.amount,
              createdAt: doctorLedgers.createdAt,
            })
            .from(doctorLedgers)
        : Promise.resolve([]),
      needInventory
        ? db
            .select()
            .from(inventoryItems)
            .where(eq(inventoryItems.isActive, true))
        : Promise.resolve([]),
      needRecentExpenses
        ? db
            .select({ id: expenseCategories.id, name: expenseCategories.name })
            .from(expenseCategories)
        : Promise.resolve([]),
    ]);

    const now = new Date();
    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1,
      0,
      0,
      0,
      0
    );

    const stats: Record<string, number> = {};
    let chartSeries: RevenueExpensePoint[] = [];

    if (needFinancialKpis || needChart) {
      const validInvoices = allInvoicesRows.filter(
        (i) => i.status !== 'CANCELLED' && i.status !== 'REFUNDED'
      );

      if (needFinancialKpis) {
        const monthRevenue = validInvoices
          .filter((i) => new Date(i.createdAt) >= startOfMonth)
          .reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);

        const totalReceivables = validInvoices.reduce(
          (sum, i) =>
            sum +
            Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
          0
        );

        const monthExpenses = allExpenseRows
          .filter((e) => new Date(e.expenseDate || e.createdAt) >= startOfMonth)
          .reduce((sum, e) => sum + Number(e.amount || 0), 0);

        const totalSafesBalance = safeRows.reduce(
          (sum, s) => sum + Number(s.currentBalance ?? 0),
          0
        );

        const parseDocDeduction = (descText: string | null): number => {
          if (!descText) return 0;
          if (descText.includes('[DOC_EXP:')) {
            const m = descText.match(/\|DOC:([0-9.]+)\|/);
            return m ? Number(m[1] || 0) : 0;
          }
          return 0;
        };

        let earnedThisMonth = 0;
        let earnedPrevMonths = 0;
        let settledThisMonth = 0;
        let settledPrevMonths = 0;
        for (const row of allDoctorLedgerRows) {
          const dt = new Date(row.createdAt);
          const amt = Math.abs(Number(row.amount || 0));
          const tp = String(row.type || '').toUpperCase();
          if (
            tp.includes('PAY') ||
            tp.includes('SETTLE') ||
            tp.includes('WITHDRAW') ||
            tp === 'DEBIT'
          ) {
            if (dt >= startOfMonth) settledThisMonth += amt;
            else settledPrevMonths += amt;
          } else if (tp.includes('DEDUCT') || tp.includes('REFUND') || tp.includes('REVERSAL')) {
            if (dt >= startOfMonth) earnedThisMonth -= amt;
            else earnedPrevMonths -= amt;
          } else {
            if (dt >= startOfMonth) earnedThisMonth += amt;
            else earnedPrevMonths += amt;
          }
        }

        for (const ex of allExpenseRows) {
          const dt = new Date(ex.expenseDate || ex.createdAt);
          const descText = ex.description || '';
          const payoutAmt = descText.includes('[DOC_PAYOUT:')
            ? Number(ex.amount || 0)
            : parseDocDeduction(descText);
          if (payoutAmt > 0) {
            if (dt >= startOfMonth) settledThisMonth += payoutAmt;
            else settledPrevMonths += payoutAmt;
          }
        }

        const totalRevenue = validInvoices.reduce(
          (sum, i) => sum + Number(i.paidAmount || 0),
          0
        );
        const totalExpenses = allExpenseRows.reduce(
          (sum, e) => sum + Number(e.amount || 0),
          0
        );

        stats.monthRevenue = monthRevenue;
        stats.totalReceivables = totalReceivables;
        stats.monthExpenses = monthExpenses;
        stats.totalSafesBalance = totalSafesBalance;
        stats.unpaidDoctorDuesThisMonth = Math.max(
          0,
          Math.round((earnedThisMonth - settledThisMonth) * 100) / 100
        );
        stats.unpaidDoctorDuesPrevMonths = Math.max(
          0,
          Math.round((earnedPrevMonths - settledPrevMonths) * 100) / 100
        );
        stats.netProfitCumulative = Math.round((totalRevenue - totalExpenses) * 100) / 100;
        stats.patientsCount = Number(pCountRes[0]?.value ?? 0);
        stats.doctorsCount = Number(dCountRes[0]?.value ?? 0);
        stats.invoicesCount = validInvoices.length;
        stats.totalRevenue = totalRevenue;
        stats.totalExpenses = totalExpenses;
      }

      if (needChart) {
        const daysInMonth = new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0
        ).getDate();
        const chartDaysCount = Math.max(
          14,
          Math.min(daysInMonth, now.getDate() + 2)
        );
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

        chartSeries = Array.from(chartMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([day, val]) => ({
            key: String(day),
            label: String(day),
            revenue: Math.round(val.revenue * 100) / 100,
            expense: Math.round(val.expense * 100) / 100,
          }));
      }
    }

    if (needAppointments) {
      stats.appointmentsCount = allAptsStatsRows.length;
      stats.activeAppointments = allAptsStatsRows.filter(
        (a) => !['COMPLETED', 'CANCELLED', 'مكتمل', 'ملغي'].includes(a.status)
      ).length;
    }

    const lowStockItems = needInventory
      ? inventoryRows.filter(
          (item) => Number(item.mainStockQty) <= Number(item.minStockAlert)
        )
      : [];

    if (needInventory) {
      stats.inventoryTotalCount = inventoryRows.length;
      stats.lowStockCount = lowStockItems.length;
    }

    const catMap = new Map(categoryRows.map((c) => [c.id, c.name]));
    const enrichedExpenses = needRecentExpenses
      ? expenseRows.map((ex) => ({
          ...ex,
          categoryName: catMap.get(ex.categoryId) || 'مصروفات عامة',
        }))
      : [];

    return NextResponse.json({
      stats,
      chartSeries,
      appointments: needAppointments ? aptRows : [],
      safes: activeSet.has('safes_summary') ? safeRows : [],
      invoices: needRecentInvoices ? invoiceRows : [],
      expenses: enrichedExpenses,
      lowStockItems: needInventory ? lowStockItems.slice(0, 6) : [],
    });
  } catch (error) {
    console.error('GET /api/dashboard/widgets-data error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات لوحة التحكم' },
      { status: 500 }
    );
  }
}
