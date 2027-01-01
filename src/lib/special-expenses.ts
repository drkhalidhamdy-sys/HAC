import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  doctors,
  doctorServiceRates,
  expenses,
  invoices,
  specialExpenseTypes,
  users,
} from '@/db/schema.ts';

export type SpecialExpenseKind =
  | 'SHARED_SPLIT'
  | 'EMPLOYEE_ADVANCE'
  | 'DOCTOR_PAYOUT';

export interface SpecialExpenseTypeItem {
  id: string;
  name: string;
  kind: SpecialExpenseKind;
  centerSharePercent: number;
  doctorSharePercent: number;
  isSystem: boolean;
  isActive: boolean;
  notes: string | null;
}

export interface EmployeePayrollSummary {
  id: string;
  fullName: string;
  jobTitle: string | null;
  department: string | null;
  baseSalary: number;
  currentMonthAdvances: number;
  remainingSalary: number;
}

export interface DoctorFinanceSummary {
  id: string;
  fullName: string;
  commissionRate: number;
  totalRevenue: number;
  doctorEarnedShare: number;
  totalDoctorExpensesShare: number;
  totalPaidOut: number;
  netBalanceDue: number;
}

const BUILTIN_SPECIAL_EXPENSES: {
  name: string;
  kind: SpecialExpenseKind;
  centerSharePercent: number;
  doctorSharePercent: number;
  notes: string;
}[] = [
  {
    name: 'صرف سلفة موظف',
    kind: 'EMPLOYEE_ADVANCE',
    centerSharePercent: 100,
    doctorSharePercent: 0,
    notes: 'مرتبطة تلقائياً بسجل المرتبات والسلف في قسم الموارد البشرية',
  },
  {
    name: 'صرف مستحقات طبيب',
    kind: 'DOCTOR_PAYOUT',
    centerSharePercent: 0,
    doctorSharePercent: 100,
    notes: 'مرتبطة تلقائياً بإيراد الطبيب ونسبته وكشف حسابه',
  },
];

function classifyLedgerType(rawType: string): 'EARNING' | 'PAYOUT' | 'DEDUCTION' | 'REFUND' {
  const tp = (rawType || '').toUpperCase();
  if (tp.includes('REFUND') || tp.includes('REVERSAL')) {
    return 'REFUND';
  }
  if (
    tp.includes('PAY') ||
    tp.includes('SETTLE') ||
    tp.includes('WITHDRAW') ||
    tp === 'DEBIT'
  ) {
    return 'PAYOUT';
  }
  if (tp.includes('DEDUCT')) {
    return 'DEDUCTION';
  }
  return 'EARNING';
}

export async function ensureBuiltInSpecialExpenseTypes(): Promise<
  SpecialExpenseTypeItem[]
> {
  const existing = await db
    .select()
    .from(specialExpenseTypes)
    .orderBy(desc(specialExpenseTypes.isSystem), asc(specialExpenseTypes.name));

  const existingKinds = new Set(existing.map((r) => r.kind));
  const missing = BUILTIN_SPECIAL_EXPENSES.filter((b) => !existingKinds.has(b.kind));

  if (missing.length > 0) {
    for (const item of missing) {
      await db
        .insert(specialExpenseTypes)
        .values({
          name: item.name,
          kind: item.kind,
          centerSharePercent: item.centerSharePercent,
          doctorSharePercent: item.doctorSharePercent,
          isSystem: true,
          isActive: true,
          notes: item.notes,
        })
        .onConflictDoNothing();
    }

    const refreshed = await db
      .select()
      .from(specialExpenseTypes)
      .orderBy(desc(specialExpenseTypes.isSystem), asc(specialExpenseTypes.name));

    return refreshed.map((r) => ({
      id: r.id,
      name: r.name,
      kind: (r.kind as SpecialExpenseKind) || 'SHARED_SPLIT',
      centerSharePercent: Number(r.centerSharePercent ?? 50),
      doctorSharePercent: Number(r.doctorSharePercent ?? 50),
      isSystem: Boolean(r.isSystem),
      isActive: Boolean(r.isActive),
      notes: r.notes ?? null,
    }));
  }

  return existing.map((r) => ({
    id: r.id,
    name: r.name,
    kind: (r.kind as SpecialExpenseKind) || 'SHARED_SPLIT',
    centerSharePercent: Number(r.centerSharePercent ?? 50),
    doctorSharePercent: Number(r.doctorSharePercent ?? 50),
    isSystem: Boolean(r.isSystem),
    isActive: Boolean(r.isActive),
    notes: r.notes ?? null,
  }));
}

export async function fetchSpecialExpensesContext(): Promise<{
  specialExpenses: SpecialExpenseTypeItem[];
  employees: EmployeePayrollSummary[];
  doctors: DoctorFinanceSummary[];
}> {
  const [
    specialExpenses,
    userRows,
    doctorRows,
    rateRows,
    invoiceRows,
    expenseRows,
    ledgerRows,
  ] = await Promise.all([
    ensureBuiltInSpecialExpenseTypes(),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        jobTitle: users.jobTitle,
        department: users.department,
        baseSalary: users.baseSalary,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(asc(users.fullName)),
    db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        isActive: doctors.isActive,
      })
      .from(doctors)
      .where(eq(doctors.isActive, true))
      .orderBy(asc(doctors.fullName)),
    db.select().from(doctorServiceRates),
    db
      .select({
        id: invoices.id,
        doctorId: invoices.doctorId,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
      })
      .from(invoices),
    db
      .select({
        id: expenses.id,
        amount: expenses.amount,
        description: expenses.description,
        expenseDate: expenses.expenseDate,
        createdAt: expenses.createdAt,
      })
      .from(expenses),
    db.select().from(doctorLedgers),
  ]);

  // 1) Employee payroll advances for the current month
  const currentMonthPrefix = new Date().toISOString().slice(0, 7);
  const advancesByEmployeeName = new Map<string, number>();

  for (const exp of expenseRows) {
    const descText = exp.description || '';
    if (!descText.includes('[HR_ADVANCE:')) continue;
    const dateKey = new Date(exp.expenseDate || exp.createdAt)
      .toISOString()
      .slice(0, 7);
    if (dateKey !== currentMonthPrefix) continue;
    const match = descText.match(/\[HR_ADVANCE:([^\]]+)\]/);
    if (!match) continue;
    const empName = match[1].trim();
    advancesByEmployeeName.set(
      empName,
      (advancesByEmployeeName.get(empName) || 0) + Number(exp.amount || 0)
    );
  }

  const employees: EmployeePayrollSummary[] = userRows.map((u) => {
    const baseSalary = Number(u.baseSalary ?? 0);
    const currentMonthAdvances = Number(
      (advancesByEmployeeName.get(u.fullName.trim()) || 0).toFixed(2)
    );
    const remainingSalary = Number((baseSalary - currentMonthAdvances).toFixed(2));
    return {
      id: u.id,
      fullName: u.fullName,
      jobTitle: u.jobTitle ?? null,
      department: u.department ?? null,
      baseSalary,
      currentMonthAdvances,
      remainingSalary,
    };
  });

  // 2) Doctor commission rates + revenue + expenses + payouts
  const ratesByDoctor = new Map<string, number[]>();
  for (const r of rateRows) {
    if (r.commissionType === 'PERCENTAGE' && Number(r.commissionValue) > 0) {
      const list = ratesByDoctor.get(r.doctorId) || [];
      list.push(Number(r.commissionValue));
      ratesByDoctor.set(r.doctorId, list);
    }
  }

  const doctorSummaries: DoctorFinanceSummary[] = doctorRows.map((doc) => {
    const pctList = ratesByDoctor.get(doc.id) || [];
    const commissionRate =
      pctList.length > 0
        ? Number(
            (pctList.reduce((a, b) => a + b, 0) / pctList.length).toFixed(2)
          )
        : 50;

    const docLedgers = ledgerRows.filter((l) => l.doctorId === doc.id);
    const ledgerInvoiceIds = new Set(
      docLedgers.map((l) => l.invoiceId).filter(Boolean) as string[]
    );

    const docPaidInvoices = invoiceRows.filter(
      (i) => i.doctorId === doc.id && i.status === 'PAID'
    );
    const totalRevenue = Number(
      docPaidInvoices
        .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0)
        .toFixed(2)
    );

    const unledgeredRevenue = docPaidInvoices
      .filter((i) => !ledgerInvoiceIds.has(i.id))
      .reduce((acc, i) => acc + Number(i.totalAmount || 0), 0);

    let ledgerEarnings = 0;
    let ledgerRefunds = 0;
    let ledgerDeductions = 0;
    let ledgerPayouts = 0;
    for (const row of docLedgers) {
      const amt = Math.abs(Number(row.amount || 0));
      const kind = classifyLedgerType(row.type);
      if (kind === 'PAYOUT') ledgerPayouts += amt;
      else if (kind === 'REFUND') ledgerRefunds += amt;
      else if (kind === 'DEDUCTION') ledgerDeductions += amt;
      else ledgerEarnings += amt;
    }

    const doctorEarnedShare = Number(
      (((unledgeredRevenue * commissionRate) / 100) + ledgerEarnings - ledgerRefunds).toFixed(2)
    );

    const expenseShareFromExpenses = expenseRows
      .filter((e) => e.description?.includes(`[DOC_EXP:${doc.id}|`))
      .reduce((acc, e) => {
        const m = (e.description || '').match(/\|DOC:([0-9.]+)\|/);
        return acc + (m ? Number(m[1]) : 0);
      }, 0);

    const totalDoctorExpensesShare = Number(
      (expenseShareFromExpenses + ledgerDeductions).toFixed(2)
    );

    const expensePayoutsTotal = expenseRows
      .filter((e) => e.description?.includes(`[DOC_PAYOUT:${doc.id}]`))
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);

    const totalPaidOut = Number((expensePayoutsTotal + ledgerPayouts).toFixed(2));
    const netBalanceDue = Number(
      (doctorEarnedShare - totalDoctorExpensesShare - totalPaidOut).toFixed(2)
    );

    return {
      id: doc.id,
      fullName: doc.fullName,
      commissionRate,
      totalRevenue,
      doctorEarnedShare,
      totalDoctorExpensesShare,
      totalPaidOut,
      netBalanceDue,
    };
  });

  return {
    specialExpenses,
    employees,
    doctors: doctorSummaries,
  };
}
