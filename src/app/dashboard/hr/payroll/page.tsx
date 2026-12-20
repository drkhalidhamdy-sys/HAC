import { db } from "@/db/index.ts";
import { expenses, hrIncentives, safes, users } from "@/db/schema.ts";
import { asc, desc, eq, like } from "drizzle-orm";
import PayrollClient, { type PayrollSummary } from "./PayrollClient";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  let userRows: any[] = [];
  let safeRows: any[] = [];
  let recentPayments: any[] = [];
  const currentMonthPrefix = new Date().toISOString().slice(0, 7);

  let payrollSummary: PayrollSummary = {
    month: currentMonthPrefix,
    totalBaseSalaries: 0,
    totalIncentives: 0,
    totalDeductions: 0,
    totalDueSalaries: 0,
    totalAdvancesPaid: 0,
    totalSalariesPaid: 0,
    paidSalariesEmployeeCount: 0,
    totalPaidOut: 0,
    remainingToPay: 0,
  };

  try {
    const [uRows, sRows, pRows, incentiveRows] = await Promise.all([
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          department: users.department,
          jobTitle: users.jobTitle,
          baseSalary: users.baseSalary,
          isActive: users.isActive,
        })
        .from(users)
        .orderBy(asc(users.fullName)),
      db.select().from(safes).orderBy(asc(safes.name)),
      db
        .select()
        .from(expenses)
        .where(like(expenses.description, "%[HR_%"))
        .orderBy(desc(expenses.createdAt))
        .limit(500),
      db
        .select({
          id: hrIncentives.id,
          type: hrIncentives.type,
          amount: hrIncentives.amount,
          status: hrIncentives.status,
        })
        .from(hrIncentives)
        .where(eq(hrIncentives.month, currentMonthPrefix)),
    ]);

    const advancesByEmployeeName = new Map<string, number>();
    const salaryPaidEmployees = new Set<string>();
    let totalAdvancesPaid = 0;
    let totalSalariesPaid = 0;
    let totalBonusesPaid = 0;

    for (const exp of pRows) {
      const descText = exp.description || "";
      const dateKey = new Date(exp.expenseDate || exp.createdAt)
        .toISOString()
        .slice(0, 7);
      if (dateKey !== currentMonthPrefix) continue;

      const amt = Number(exp.amount || 0);

      if (descText.includes("[HR_ADVANCE:")) {
        totalAdvancesPaid += amt;
        const match = descText.match(/\[HR_ADVANCE:([^\]]+)\]/);
        if (match) {
          const empName = match[1].trim();
          advancesByEmployeeName.set(
            empName,
            (advancesByEmployeeName.get(empName) || 0) + amt
          );
        }
      } else if (descText.includes("[HR_SALARY:")) {
        totalSalariesPaid += amt;
        const match = descText.match(/\[HR_SALARY:([^\]]+)\]/);
        if (match) {
          const empName = match[1].trim();
          if (empName) salaryPaidEmployees.add(empName);
        }
      } else if (descText.includes("[HR_BONUS:")) {
        totalBonusesPaid += amt;
      }
    }

    let totalBaseSalaries = 0;
    userRows = uRows.map((u) => {
      const isActive = u.isActive !== false;
      const baseSalary = Number(u.baseSalary ?? 0);
      if (isActive) {
        totalBaseSalaries += baseSalary;
      }
      const currentMonthAdvances = Number(
        (advancesByEmployeeName.get(u.fullName.trim()) || 0).toFixed(2)
      );
      const remainingSalary = Number(
        (baseSalary - currentMonthAdvances).toFixed(2)
      );
      return {
        id: u.id,
        name: u.fullName,
        fullName: u.fullName,
        email: u.email || "",
        phone: u.phone || "",
        department: u.department || "",
        jobTitle: u.jobTitle || "",
        baseSalary,
        currentMonthAdvances,
        remainingSalary,
        isActive,
      };
    });

    let hrIncentivesTotal = 0;
    let hrDeductionsTotal = 0;
    for (const inc of incentiveRows) {
      if (inc.status !== "APPROVED" && inc.status !== "APPLIED") continue;
      const amt = Number(inc.amount || 0);
      if (inc.type === "BONUS" || inc.type === "ALLOWANCE") {
        hrIncentivesTotal += amt;
      } else if (inc.type === "PENALTY" || inc.type === "DEDUCTION") {
        hrDeductionsTotal += amt;
      }
    }

    const totalIncentives = Number(
      (hrIncentivesTotal + totalBonusesPaid).toFixed(2)
    );
    const totalDeductions = Number(hrDeductionsTotal.toFixed(2));
    const totalDueSalaries = Number(
      (totalBaseSalaries + totalIncentives - totalDeductions).toFixed(2)
    );
    const totalPaidOut = Number(
      (totalAdvancesPaid + totalSalariesPaid + totalBonusesPaid).toFixed(2)
    );
    const remainingToPay = Number((totalDueSalaries - totalPaidOut).toFixed(2));

    payrollSummary = {
      month: currentMonthPrefix,
      totalBaseSalaries: Number(totalBaseSalaries.toFixed(2)),
      totalIncentives,
      totalDeductions,
      totalDueSalaries,
      totalAdvancesPaid: Number(totalAdvancesPaid.toFixed(2)),
      totalSalariesPaid: Number(totalSalariesPaid.toFixed(2)),
      paidSalariesEmployeeCount: salaryPaidEmployees.size,
      totalPaidOut,
      remainingToPay,
    };

    safeRows = sRows;
    recentPayments = pRows.slice(0, 100);
  } catch (error) {
    console.error("PayrollPage query error:", error);
  }

  return (
    <PayrollClient
      safes={JSON.parse(JSON.stringify(safeRows))}
      users={JSON.parse(JSON.stringify(userRows))}
      recentPayments={JSON.parse(JSON.stringify(recentPayments))}
      summary={payrollSummary}
    />
  );
}
