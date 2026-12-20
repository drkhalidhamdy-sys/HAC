import { NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import {
  appointments,
  invoices,
  patientLoyaltyTransactions,
  patients,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'marketing', ['crm']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { isInRange, fromParam, toParam } = parseDateRange(searchParams);
    const hasRange = Boolean(fromParam || toParam);

    const [patientRows, apptRows, invoiceRows, loyaltyRows] = await Promise.all([
      db.select().from(patients),
      db.select().from(appointments),
      db.select().from(invoices),
      db.select().from(patientLoyaltyTransactions),
    ]);

    const patientMap = new Map(patientRows.map((p) => [p.id, p]));

    const periodPatients = hasRange
      ? patientRows.filter((p) => isInRange(p.createdAt))
      : patientRows;
    const periodAppointments = hasRange
      ? apptRows.filter((a) => isInRange(a.appointmentDate))
      : apptRows;
    const periodInvoices = invoiceRows.filter(
      (inv) =>
        inv.status !== 'CANCELLED' &&
        inv.status !== 'REFUNDED' &&
        (!hasRange || isInRange(inv.createdAt))
    );
    const periodLoyalty = hasRange
      ? loyaltyRows.filter((l) => isInRange(l.createdAt))
      : loyaltyRows;

    // Channel aggregation by patient leadSource
    const channelMap = new Map<
      string,
      {
        source: string;
        newPatients: number;
        totalAppointments: number;
        completedAppointments: number;
        cancelledAppointments: number;
        invoicesCount: number;
        revenue: number;
      }
    >();

    const ensureChannel = (rawSource: string | null | undefined) => {
      const label = (rawSource || '').trim() || 'غير محدد / زيارة مباشرة';
      if (!channelMap.has(label)) {
        channelMap.set(label, {
          source: label,
          newPatients: 0,
          totalAppointments: 0,
          completedAppointments: 0,
          cancelledAppointments: 0,
          invoicesCount: 0,
          revenue: 0,
        });
      }
      return channelMap.get(label)!;
    };

    for (const p of periodPatients) {
      ensureChannel(p.leadSource).newPatients += 1;
    }

    const patientVisitCounter = new Map<string, number>();
    for (const a of periodAppointments) {
      patientVisitCounter.set(a.patientId, (patientVisitCounter.get(a.patientId) || 0) + 1);
      const ch = ensureChannel(patientMap.get(a.patientId)?.leadSource);
      ch.totalAppointments += 1;
      if (a.status === 'COMPLETED' || a.status === 'CHECKED_OUT') {
        ch.completedAppointments += 1;
      } else if (a.status === 'CANCELLED' || a.status === 'NO_SHOW') {
        ch.cancelledAppointments += 1;
      }
    }

    for (const inv of periodInvoices) {
      const ch = ensureChannel(patientMap.get(inv.patientId)?.leadSource);
      ch.invoicesCount += 1;
      ch.revenue = Number((ch.revenue + Number(inv.paidAmount || 0)).toFixed(2));
    }

    const channels = Array.from(channelMap.values())
      .map((c) => ({
        ...c,
        conversionRate:
          c.totalAppointments > 0
            ? Math.round((c.completedAppointments / c.totalAppointments) * 100)
            : 0,
        avgRevenuePerPatient:
          c.newPatients > 0 ? Number((c.revenue / c.newPatients).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.newPatients - a.newPatients);

    // Monthly acquisition trend (YYYY-MM)
    const monthMap = new Map<
      string,
      { month: string; newPatients: number; appointments: number; revenue: number }
    >();
    for (const p of periodPatients) {
      const ym = p.createdAt ? p.createdAt.toISOString().slice(0, 7) : 'unknown';
      if (ym === 'unknown') continue;
      const entry = monthMap.get(ym) || {
        month: ym,
        newPatients: 0,
        appointments: 0,
        revenue: 0,
      };
      entry.newPatients += 1;
      monthMap.set(ym, entry);
    }
    for (const a of periodAppointments) {
      const ym = a.appointmentDate ? a.appointmentDate.toISOString().slice(0, 7) : 'unknown';
      if (ym === 'unknown') continue;
      const entry = monthMap.get(ym) || {
        month: ym,
        newPatients: 0,
        appointments: 0,
        revenue: 0,
      };
      entry.appointments += 1;
      monthMap.set(ym, entry);
    }
    for (const inv of periodInvoices) {
      const ym = inv.createdAt ? inv.createdAt.toISOString().slice(0, 7) : 'unknown';
      if (ym === 'unknown') continue;
      const entry = monthMap.get(ym) || {
        month: ym,
        newPatients: 0,
        appointments: 0,
        revenue: 0,
      };
      entry.revenue = Number((entry.revenue + Number(inv.paidAmount || 0)).toFixed(2));
      monthMap.set(ym, entry);
    }

    const returningPatientsCount = Array.from(patientVisitCounter.values()).filter(
      (count) => count > 1
    ).length;

    let loyaltyEarned = 0;
    let loyaltyRedeemed = 0;
    for (const l of periodLoyalty) {
      if (l.points > 0) loyaltyEarned += l.points;
      else loyaltyRedeemed += Math.abs(l.points);
    }

    const totalRevenue = Number(
      periodInvoices.reduce((s, inv) => s + Number(inv.paidAmount || 0), 0).toFixed(2)
    );
    const completedAppointments = periodAppointments.filter(
      (a) => a.status === 'COMPLETED' || a.status === 'CHECKED_OUT'
    ).length;

    return NextResponse.json({
      summary: {
        newPatients: periodPatients.length,
        returningPatientsCount,
        totalAppointments: periodAppointments.length,
        completedAppointments,
        conversionRate:
          periodAppointments.length > 0
            ? Math.round((completedAppointments / periodAppointments.length) * 100)
            : 0,
        totalRevenue,
        loyaltyEarned,
        loyaltyRedeemed,
      },
      channels,
      monthlyTrend: Array.from(monthMap.values())
        .sort((a, b) => b.month.localeCompare(a.month))
        .slice(0, 12),
    });
  } catch (error) {
    console.error('GET /api/reports/marketing error:', error);
    return NextResponse.json(
      { error: 'تعذر تجهيز تقارير التسويق' },
      { status: 500 }
    );
  }
}
