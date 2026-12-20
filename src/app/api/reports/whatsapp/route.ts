import { NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import {
  appointments,
  centerSettings,
  doctors,
  expenses,
  hrDailyTasks,
  inventoryItems,
  invoices,
  patients,
  payments,
  refunds,
  safes,
  specialties,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'whatsapp');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { fromParam, toParam, isInRange } = parseDateRange(searchParams);

    const todayStr = new Date().toISOString().slice(0, 10);
    const effectiveFrom = fromParam || todayStr;
    const effectiveTo = toParam || effectiveFrom;

    const rangeFrom = new Date(`${effectiveFrom}T00:00:00.000Z`);
    const rangeTo = new Date(`${effectiveTo}T23:59:59.999Z`);
    const inPeriod = (val: Date | string | null | undefined) => {
      if (fromParam || toParam) return isInRange(val);
      if (!val) return false;
      const d = typeof val === 'string' ? new Date(val) : val;
      return !Number.isNaN(d.getTime()) && d >= rangeFrom && d <= rangeTo;
    };

    const [
      settingsRows,
      invoiceRows,
      paymentRows,
      refundRows,
      expenseRows,
      safeRows,
      apptRows,
      patientRows,
      doctorRows,
      specRows,
      invItems,
      taskRows,
    ] = await Promise.all([
      db.select().from(centerSettings),
      db.select().from(invoices),
      db.select().from(payments),
      db.select().from(refunds),
      db.select().from(expenses),
      db.select().from(safes),
      db.select().from(appointments),
      db.select().from(patients),
      db.select().from(doctors),
      db.select().from(specialties),
      db.select().from(inventoryItems),
      db.select().from(hrDailyTasks),
    ]);

    const periodInvoices = invoiceRows.filter(
      (i) => i.status !== 'CANCELLED' && inPeriod(i.createdAt)
    );
    const periodPayments = paymentRows.filter((p) => inPeriod(p.paidAt));
    const periodRefunds = refundRows.filter((r) => inPeriod(r.createdAt));
    const periodExpenses = expenseRows.filter((e) => inPeriod(e.expenseDate));
    const periodAppointments = apptRows.filter((a) => inPeriod(a.appointmentDate));
    const periodPatients = patientRows.filter((p) => inPeriod(p.createdAt));
    const periodTasks = taskRows.filter((t) => inPeriod(`${t.taskDate}T12:00:00.000Z`));

    const totalCollected = Number(
      periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
    );
    const totalRefunds = Number(
      periodRefunds.reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2)
    );
    const totalExpenses = Number(
      periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0).toFixed(2)
    );
    const netCash = Number((totalCollected - totalRefunds - totalExpenses).toFixed(2));
    const totalSafeBalance = Number(
      safeRows
        .filter((s) => s.isActive)
        .reduce((sum, s) => sum + Number(s.currentBalance || 0), 0)
        .toFixed(2)
    );

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const docMap = new Map(doctorRows.map((d) => [d.id, d.fullName]));

    const specSummary = new Map<string, { name: string; revenue: number; count: number }>();
    for (const inv of periodInvoices) {
      const name = inv.specialtyId ? specMap.get(inv.specialtyId) || 'عام' : 'عام';
      const prev = specSummary.get(name) || { name, revenue: 0, count: 0 };
      prev.count += 1;
      prev.revenue = Number((prev.revenue + Number(inv.paidAmount || 0)).toFixed(2));
      specSummary.set(name, prev);
    }

    const docSummary = new Map<string, { name: string; revenue: number; count: number }>();
    for (const inv of periodInvoices) {
      if (!inv.doctorId) continue;
      const name = docMap.get(inv.doctorId) || 'طبيب';
      const prev = docSummary.get(name) || { name, revenue: 0, count: 0 };
      prev.count += 1;
      prev.revenue = Number((prev.revenue + Number(inv.paidAmount || 0)).toFixed(2));
      docSummary.set(name, prev);
    }

    const lowStockItems = invItems
      .filter((i) => i.isActive && i.mainStockQty <= i.minStockAlert)
      .slice(0, 6)
      .map((i) => ({ name: i.name, qty: i.mainStockQty, min: i.minStockAlert, unit: i.unit }));

    return NextResponse.json({
      centerName: settingsRows[0]?.centerName || 'المركز الطبي المتكامل',
      fromDate: effectiveFrom,
      toDate: effectiveTo,
      financial: {
        invoicesCount: periodInvoices.length,
        totalCollected,
        totalRefunds,
        totalExpenses,
        netCash,
        totalSafeBalance,
      },
      clinical: {
        totalAppointments: periodAppointments.length,
        completedAppointments: periodAppointments.filter(
          (a) => a.status === 'COMPLETED' || a.status === 'CHECKED_OUT'
        ).length,
        cancelledAppointments: periodAppointments.filter(
          (a) => a.status === 'CANCELLED' || a.status === 'NO_SHOW'
        ).length,
        newPatients: periodPatients.length,
      },
      topSpecialties: Array.from(specSummary.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
      topDoctors: Array.from(docSummary.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
      tasks: {
        total: periodTasks.length,
        completed: periodTasks.filter((t) => t.status === 'COMPLETED').length,
      },
      lowStockItems,
    });
  } catch (error) {
    console.error('GET /api/reports/whatsapp error:', error);
    return NextResponse.json(
      { error: 'تعذر توليد ملخص تقرير الواتساب' },
      { status: 500 }
    );
  }
}
