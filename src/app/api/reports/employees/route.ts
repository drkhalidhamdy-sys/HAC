import { NextResponse } from 'next/server';
import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  hrDailyTasks,
  hrIncentives,
  hrPerformanceMetrics,
  hrPointTransactions,
  invoices,
  users,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';
import { getRoleMeta } from '@/lib/permissions';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'employees', ['hr']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { isInRange, fromParam, toParam } = parseDateRange(searchParams);
    const deptFilter = searchParams.get('department') || 'ALL';
    const roleFilter = searchParams.get('role') || 'ALL';

    const [staffRows, tasksRows, pointsRows, incentivesRows, perfRows, invoiceRows] =
      await Promise.all([
        db.select().from(users).orderBy(users.fullName),
        db.select().from(hrDailyTasks),
        db.select().from(hrPointTransactions),
        db.select().from(hrIncentives),
        db
          .select()
          .from(hrPerformanceMetrics)
          .orderBy(desc(hrPerformanceMetrics.createdAt)),
        db.select().from(invoices),
      ]);

    const hasRange = Boolean(fromParam || toParam);

    const filteredTasks = hasRange
      ? tasksRows.filter((t) => isInRange(`${t.taskDate}T12:00:00.000Z`))
      : tasksRows;
    const filteredPoints = hasRange
      ? pointsRows.filter((p) => isInRange(p.createdAt))
      : pointsRows;
    const filteredIncentives = hasRange
      ? incentivesRows.filter((i) => isInRange(i.createdAt))
      : incentivesRows;
    const filteredInvoices = hasRange
      ? invoiceRows.filter((inv) => isInRange(inv.createdAt))
      : invoiceRows;

    const departmentsSet = new Set<string>();
    const rolesSet = new Set<string>();

    const rows = staffRows
      .filter((u) => {
        if (u.department) departmentsSet.add(u.department);
        rolesSet.add(u.role);
        if (deptFilter !== 'ALL' && (u.department || '') !== deptFilter) return false;
        if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        return true;
      })
      .map((emp) => {
        const empTasks = filteredTasks.filter(
          (t) => t.assignedToId === emp.id || t.completedById === emp.id
        );
        const completedTasks = empTasks.filter((t) => t.status === 'COMPLETED').length;
        const totalTasks = empTasks.length;
        const taskCompletionRate =
          totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        const empPoints = filteredPoints.filter((p) => p.employeeId === emp.id);
        const totalPoints = Number(
          empPoints.reduce((s, p) => s + Number(p.points || 0), 0).toFixed(2)
        );
        const pointsValue = Number(
          empPoints
            .reduce(
              (s, p) => s + Number(p.points || 0) * Number(p.pointValueSnapshot || 1),
              0
            )
            .toFixed(2)
        );

        const empInc = filteredIncentives.filter((i) => i.employeeId === emp.id);
        let bonuses = 0;
        let deductions = 0;
        for (const inc of empInc) {
          if (inc.type === 'PENALTY' || inc.type === 'DEDUCTION') {
            deductions += Number(inc.amount || 0);
          } else {
            bonuses += Number(inc.amount || 0);
          }
        }

        const empInvoices = filteredInvoices.filter(
          (inv) => inv.createdById === emp.id && inv.status !== 'CANCELLED'
        );
        const invoicesCreatedCount = empInvoices.length;
        const invoicesRevenue = Number(
          empInvoices.reduce((s, inv) => s + Number(inv.paidAmount || 0), 0).toFixed(2)
        );

        const latestPerf = perfRows.find((p) => p.employeeId === emp.id) || null;

        return {
          id: emp.id,
          fullName: emp.fullName,
          role: emp.role,
          roleLabel: getRoleMeta(emp.role).label,
          department: emp.department || 'عام',
          jobTitle: emp.jobTitle || '—',
          isActive: emp.isActive,
          baseSalary: Number(emp.baseSalary || 0),
          totalTasks,
          completedTasks,
          taskCompletionRate,
          totalPoints,
          pointsValue,
          bonuses: Number(bonuses.toFixed(2)),
          deductions: Number(deductions.toFixed(2)),
          invoicesCreatedCount,
          invoicesRevenue,
          latestScore: latestPerf ? Number(latestPerf.overallScore || 0) : null,
          latestGrade: latestPerf?.grade || null,
          latestPeriod: latestPerf?.period || null,
        };
      });

    const summary = {
      totalEmployees: rows.length,
      activeEmployees: rows.filter((r) => r.isActive).length,
      totalTasks: rows.reduce((s, r) => s + r.totalTasks, 0),
      completedTasks: rows.reduce((s, r) => s + r.completedTasks, 0),
      totalPoints: Number(rows.reduce((s, r) => s + r.totalPoints, 0).toFixed(2)),
      totalPointsValue: Number(rows.reduce((s, r) => s + r.pointsValue, 0).toFixed(2)),
      totalBonuses: Number(rows.reduce((s, r) => s + r.bonuses, 0).toFixed(2)),
      totalDeductions: Number(rows.reduce((s, r) => s + r.deductions, 0).toFixed(2)),
      totalInvoicesCreated: rows.reduce((s, r) => s + r.invoicesCreatedCount, 0),
      avgScore: (() => {
        const scored = rows.filter((r) => r.latestScore !== null);
        if (scored.length === 0) return 0;
        return Number(
          (
            scored.reduce((s, r) => s + Number(r.latestScore || 0), 0) / scored.length
          ).toFixed(1)
        );
      })(),
    };

    return NextResponse.json({
      summary,
      rows,
      departments: Array.from(departmentsSet).sort(),
      roles: Array.from(rolesSet).map((r) => ({ id: r, label: getRoleMeta(r).label })),
    });
  } catch (error) {
    console.error('GET /api/reports/employees error:', error);
    return NextResponse.json(
      { error: 'تعذر تجهيز تقارير الموظفين' },
      { status: 500 }
    );
  }
}
