import { NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import {
  appointments,
  centerSettings,
  doctors,
  expenses,
  governmentLicenses,
  hrDailyTasks,
  inventoryItems,
  inventoryPurchaseOrders,
  invoices,
  patients,
  payments,
  refunds,
  safes,
  specialties,
  users,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'comprehensive');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { isInRange, fromParam, toParam } = parseDateRange(searchParams);
    const hasRange = Boolean(fromParam || toParam);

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
      staffRows,
      taskRows,
      invItems,
      poRows,
      licenseRows,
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
      db.select().from(users),
      db.select().from(hrDailyTasks),
      db.select().from(inventoryItems),
      db.select().from(inventoryPurchaseOrders),
      db.select().from(governmentLicenses),
    ]);

    const periodInvoices = invoiceRows.filter(
      (i) => i.status !== 'CANCELLED' && (!hasRange || isInRange(i.createdAt))
    );
    const periodPayments = hasRange
      ? paymentRows.filter((p) => isInRange(p.paidAt))
      : paymentRows;
    const periodRefunds = hasRange
      ? refundRows.filter((r) => isInRange(r.createdAt))
      : refundRows;
    const periodExpenses = hasRange
      ? expenseRows.filter((e) => isInRange(e.expenseDate))
      : expenseRows;
    const periodAppointments = hasRange
      ? apptRows.filter((a) => isInRange(a.appointmentDate))
      : apptRows;
    const periodPatients = hasRange
      ? patientRows.filter((p) => isInRange(p.createdAt))
      : patientRows;
    const periodTasks = hasRange
      ? taskRows.filter((t) => isInRange(`${t.taskDate}T12:00:00.000Z`))
      : taskRows;

    const grossBilled = Number(
      periodInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0).toFixed(2)
    );
    const totalCollected = Number(
      periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0).toFixed(2)
    );
    const totalRefunds = Number(
      periodRefunds.reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2)
    );
    const totalExpenses = Number(
      periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0).toFixed(2)
    );
    const netSurplus = Number((totalCollected - totalRefunds - totalExpenses).toFixed(2));
    const totalSafeBalance = Number(
      safeRows
        .filter((sf) => sf.isActive)
        .reduce((s, sf) => s + Number(sf.currentBalance || 0), 0)
        .toFixed(2)
    );

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const docMap = new Map(doctorRows.map((d) => [d.id, d.fullName]));

    // Top specialties by collected revenue
    const specTotals = new Map<
      string,
      { name: string; invoicesCount: number; revenue: number; appointments: number }
    >();
    for (const inv of periodInvoices) {
      const name = inv.specialtyId ? specMap.get(inv.specialtyId) || 'عام' : 'عام';
      const entry = specTotals.get(name) || {
        name,
        invoicesCount: 0,
        revenue: 0,
        appointments: 0,
      };
      entry.invoicesCount += 1;
      entry.revenue = Number((entry.revenue + Number(inv.paidAmount || 0)).toFixed(2));
      specTotals.set(name, entry);
    }
    for (const a of periodAppointments) {
      const name = a.specialtyId ? specMap.get(a.specialtyId) || 'عام' : 'عام';
      const entry = specTotals.get(name) || {
        name,
        invoicesCount: 0,
        revenue: 0,
        appointments: 0,
      };
      entry.appointments += 1;
      specTotals.set(name, entry);
    }

    // Top doctors by collected revenue
    const docTotals = new Map<
      string,
      { name: string; invoicesCount: number; revenue: number }
    >();
    for (const inv of periodInvoices) {
      if (!inv.doctorId) continue;
      const name = docMap.get(inv.doctorId) || 'طبيب';
      const entry = docTotals.get(name) || { name, invoicesCount: 0, revenue: 0 };
      entry.invoicesCount += 1;
      entry.revenue = Number((entry.revenue + Number(inv.paidAmount || 0)).toFixed(2));
      docTotals.set(name, entry);
    }

    const activeItems = invItems.filter((i) => i.isActive);
    const inventoryValue = Number(
      activeItems
        .reduce((s, i) => s + Number(i.mainStockQty || 0) * Number(i.unitCost || 0), 0)
        .toFixed(2)
    );
    const lowStockCount = activeItems.filter((i) => i.mainStockQty <= i.minStockAlert).length;

    const nowMs = Date.now();
    const expiringLicenses = licenseRows.filter((l) => {
      if (!l.expiryDate) return false;
      const ms = new Date(l.expiryDate).getTime();
      return !Number.isNaN(ms) && ms <= nowMs + 30 * 24 * 60 * 60 * 1000;
    }).length;

    return NextResponse.json({
      centerName: settingsRows[0]?.centerName || 'المركز الطبي المتكامل',
      financial: {
        invoicesCount: periodInvoices.length,
        grossBilled,
        totalCollected,
        totalRefunds,
        totalExpenses,
        netSurplus,
        totalSafeBalance,
        safes: safeRows
          .filter((s) => s.isActive)
          .map((s) => ({
            id: s.id,
            name: s.name,
            type: s.type,
            currentBalance: Number(s.currentBalance || 0),
          })),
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
        totalPatients: patientRows.length,
        activeDoctors: doctorRows.filter((d) => d.isActive).length,
      },
      operations: {
        activeEmployees: staffRows.filter((u) => u.isActive).length,
        totalTasks: periodTasks.length,
        completedTasks: periodTasks.filter((t) => t.status === 'COMPLETED').length,
        inventoryItemsCount: activeItems.length,
        inventoryValue,
        lowStockCount,
        pendingPurchaseOrders: poRows.filter(
          (p) => p.status === 'PENDING' || p.status === 'APPROVED' || p.status === 'ORDERED'
        ).length,
        expiringLicenses,
      },
      topSpecialties: Array.from(specTotals.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
      topDoctors: Array.from(docTotals.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
    });
  } catch (error) {
    console.error('GET /api/reports/comprehensive error:', error);
    return NextResponse.json(
      { error: 'تعذر تجهيز التقرير الشامل' },
      { status: 500 }
    );
  }
}
