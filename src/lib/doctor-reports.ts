import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  appointments,
  doctorLedgers,
  doctors,
  doctorServiceRates,
  invoices,
  specialties,
} from '@/db/schema.ts';

export interface DoctorReportRow {
  doctorId: string;
  doctorName: string;
  phone: string;
  specialtyId: string;
  specialtyName: string;
  isActive: boolean;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  completionRate: number;
  invoicesCount: number;
  grossRevenue: number;
  collectedRevenue: number;
  doctorEarnings: number;
  doctorPaid: number;
  doctorBalance: number;
  centerShare: number;
  ratesCount: number;
}

export interface DoctorReportsPayload {
  rows: DoctorReportRow[];
  specialties: { id: string; name: string }[];
  totals: {
    doctorsCount: number;
    totalAppointments: number;
    completedAppointments: number;
    invoicesCount: number;
    grossRevenue: number;
    collectedRevenue: number;
    doctorEarnings: number;
    doctorPaid: number;
    doctorBalance: number;
    centerShare: number;
  };
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export async function buildDoctorReports(filters?: {
  from?: string | null;
  to?: string | null;
  specialtyId?: string | null;
}): Promise<DoctorReportsPayload> {
  const fromDate =
    filters?.from && filters.from.trim() ? new Date(filters.from.trim()) : null;
  const toDate =
    filters?.to && filters.to.trim() ? new Date(filters.to.trim()) : null;
  if (toDate && !Number.isNaN(toDate.getTime())) {
    toDate.setHours(23, 59, 59, 999);
  }
  const hasFrom = Boolean(fromDate && !Number.isNaN(fromDate.getTime()));
  const hasTo = Boolean(toDate && !Number.isNaN(toDate.getTime()));
  const specFilter = filters?.specialtyId?.trim() || '';

  const inRange = (d: Date | string | null | undefined) => {
    if (!hasFrom && !hasTo) return true;
    if (!d) return false;
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return false;
    if (hasFrom && fromDate && dt < fromDate) return false;
    if (hasTo && toDate && dt > toDate) return false;
    return true;
  };

  const [doctorRows, specialtyRows, appointmentRows, invoiceRows, ledgerRows, rateRows] =
    await Promise.all([
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          phone: doctors.phone,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(asc(doctors.fullName)),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .orderBy(asc(specialties.name)),
      db
        .select({
          doctorId: appointments.doctorId,
          status: appointments.status,
          appointmentDate: appointments.appointmentDate,
        })
        .from(appointments),
      db
        .select({
          doctorId: invoices.doctorId,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices),
      db
        .select({
          doctorId: doctorLedgers.doctorId,
          type: doctorLedgers.type,
          amount: doctorLedgers.amount,
          createdAt: doctorLedgers.createdAt,
        })
        .from(doctorLedgers),
      db
        .select({
          doctorId: doctorServiceRates.doctorId,
          id: doctorServiceRates.id,
        })
        .from(doctorServiceRates),
    ]);

  const filteredDoctors = specFilter
    ? doctorRows.filter((d) => d.specialtyId === specFilter)
    : doctorRows;

  const map = new Map<string, DoctorReportRow>();
  for (const d of filteredDoctors) {
    map.set(d.id, {
      doctorId: d.id,
      doctorName: d.fullName,
      phone: d.phone || '',
      specialtyId: d.specialtyId,
      specialtyName: d.specialtyName || 'غير محدد',
      isActive: Boolean(d.isActive),
      totalAppointments: 0,
      completedAppointments: 0,
      cancelledAppointments: 0,
      completionRate: 0,
      invoicesCount: 0,
      grossRevenue: 0,
      collectedRevenue: 0,
      doctorEarnings: 0,
      doctorPaid: 0,
      doctorBalance: 0,
      centerShare: 0,
      ratesCount: 0,
    });
  }

  for (const r of rateRows) {
    const entry = map.get(r.doctorId);
    if (entry) entry.ratesCount += 1;
  }

  for (const a of appointmentRows) {
    const entry = map.get(a.doctorId);
    if (!entry || !inRange(a.appointmentDate)) continue;
    entry.totalAppointments += 1;
    const st = (a.status || '').toUpperCase();
    if (st === 'COMPLETED' || st === 'DONE') {
      entry.completedAppointments += 1;
    } else if (st === 'CANCELLED' || st === 'NO_SHOW') {
      entry.cancelledAppointments += 1;
    }
  }

  for (const inv of invoiceRows) {
    if (!inv.doctorId) continue;
    const entry = map.get(inv.doctorId);
    if (!entry || !inRange(inv.createdAt)) continue;
    const invStatus = (inv.status || '').toUpperCase();
    if (invStatus === 'CANCELLED' || invStatus === 'REFUNDED') continue;
    entry.invoicesCount += 1;
    entry.grossRevenue += Number(inv.totalAmount || 0);
    entry.collectedRevenue += Number(inv.paidAmount || 0);
  }

  const grossEarningsByDoctor = new Map<string, number>();
  const deductionsByDoctor = new Map<string, number>();

  for (const led of ledgerRows) {
    const entry = map.get(led.doctorId);
    if (!entry || !inRange(led.createdAt)) continue;
    const tp = (led.type || '').toUpperCase();
    const amt = Math.abs(Number(led.amount || 0));
    if (
      tp.includes('PAY') ||
      tp.includes('SETTLE') ||
      tp.includes('WITHDRAW') ||
      tp === 'DEBIT'
    ) {
      entry.doctorPaid += amt;
    } else if (tp.includes('DEDUCT') || tp.includes('REFUND') || tp.includes('REVERSAL')) {
      deductionsByDoctor.set(
        led.doctorId,
        (deductionsByDoctor.get(led.doctorId) || 0) + amt
      );
    } else {
      grossEarningsByDoctor.set(
        led.doctorId,
        (grossEarningsByDoctor.get(led.doctorId) || 0) + amt
      );
    }
  }

  const rows = Array.from(map.values())
    .map((row) => {
      const grossRevenue = round2(row.grossRevenue);
      const collectedRevenue = round2(row.collectedRevenue);
      const rawNetEarnings = round2(
        (grossEarningsByDoctor.get(row.doctorId) || 0) -
          (deductionsByDoctor.get(row.doctorId) || 0)
      );
      const doctorEarnings = round2(Math.max(0, rawNetEarnings));
      const doctorPaid = round2(row.doctorPaid);
      const doctorBalance = round2(rawNetEarnings - doctorPaid);
      const centerShare = round2(Math.max(0, collectedRevenue - doctorEarnings));
      const completionRate =
        row.totalAppointments > 0
          ? Math.round((row.completedAppointments / row.totalAppointments) * 100)
          : 0;
      return {
        ...row,
        grossRevenue,
        collectedRevenue,
        doctorEarnings,
        doctorPaid,
        doctorBalance,
        centerShare,
        completionRate,
      };
    })
    .sort((a, b) => b.grossRevenue - a.grossRevenue || b.totalAppointments - a.totalAppointments);

  const totals = rows.reduce(
    (acc, r) => ({
      doctorsCount: acc.doctorsCount + 1,
      totalAppointments: acc.totalAppointments + r.totalAppointments,
      completedAppointments: acc.completedAppointments + r.completedAppointments,
      invoicesCount: acc.invoicesCount + r.invoicesCount,
      grossRevenue: round2(acc.grossRevenue + r.grossRevenue),
      collectedRevenue: round2(acc.collectedRevenue + r.collectedRevenue),
      doctorEarnings: round2(acc.doctorEarnings + r.doctorEarnings),
      doctorPaid: round2(acc.doctorPaid + r.doctorPaid),
      doctorBalance: round2(acc.doctorBalance + r.doctorBalance),
      centerShare: round2(acc.centerShare + r.centerShare),
    }),
    {
      doctorsCount: 0,
      totalAppointments: 0,
      completedAppointments: 0,
      invoicesCount: 0,
      grossRevenue: 0,
      collectedRevenue: 0,
      doctorEarnings: 0,
      doctorPaid: 0,
      doctorBalance: 0,
      centerShare: 0,
    }
  );

  return {
    rows,
    specialties: specialtyRows,
    totals,
  };
}
