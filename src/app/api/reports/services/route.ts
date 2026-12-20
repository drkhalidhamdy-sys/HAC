import { NextResponse } from 'next/server';
import { db } from '@/db/index.ts';
import {
  appointments,
  invoiceItems,
  invoices,
  services,
  specialties,
} from '@/db/schema.ts';
import { parseDateRange, requireReportsAuth } from '@/lib/reports-auth';

export async function GET(req: Request) {
  const auth = await requireReportsAuth(req, 'services', ['specialties']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { isInRange, fromParam, toParam } = parseDateRange(searchParams);
    const specialtyFilter = searchParams.get('specialtyId') || 'ALL';
    const hasRange = Boolean(fromParam || toParam);

    const [specRows, serviceRows, invoiceRows, itemRows, apptRows] = await Promise.all([
      db.select().from(specialties),
      db.select().from(services),
      db.select().from(invoices),
      db.select().from(invoiceItems),
      db.select().from(appointments),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s]));
    const serviceMap = new Map(serviceRows.map((s) => [s.id, s]));

    const validInvoices = invoiceRows.filter((inv) => {
      if (inv.status === 'CANCELLED' || inv.status === 'REFUNDED') return false;
      if (hasRange && !isInRange(inv.createdAt)) return false;
      if (specialtyFilter !== 'ALL' && inv.specialtyId !== specialtyFilter) return false;
      return true;
    });
    const validInvoiceIds = new Set(validInvoices.map((i) => i.id));

    const validAppointments = apptRows.filter((a) => {
      if (hasRange && !isInRange(a.appointmentDate)) return false;
      if (specialtyFilter !== 'ALL' && a.specialtyId !== specialtyFilter) return false;
      return true;
    });

    // Aggregate per specialty
    const specAgg = new Map<
      string,
      {
        specialtyId: string;
        specialtyName: string;
        servicesCount: number;
        appointmentsCount: number;
        completedAppointments: number;
        invoicesCount: number;
        billedRevenue: number;
        collectedRevenue: number;
        avgInvoice: number;
      }
    >();

    for (const s of specRows) {
      if (specialtyFilter !== 'ALL' && s.id !== specialtyFilter) continue;
      specAgg.set(s.id, {
        specialtyId: s.id,
        specialtyName: s.name,
        servicesCount: serviceRows.filter((sv) => sv.specialtyId === s.id && sv.isActive).length,
        appointmentsCount: 0,
        completedAppointments: 0,
        invoicesCount: 0,
        billedRevenue: 0,
        collectedRevenue: 0,
        avgInvoice: 0,
      });
    }

    for (const a of validAppointments) {
      const key = a.specialtyId || 'unassigned';
      if (!specAgg.has(key)) {
        specAgg.set(key, {
          specialtyId: key,
          specialtyName: specMap.get(key)?.name || 'عام / غير محدد',
          servicesCount: 0,
          appointmentsCount: 0,
          completedAppointments: 0,
          invoicesCount: 0,
          billedRevenue: 0,
          collectedRevenue: 0,
          avgInvoice: 0,
        });
      }
      const entry = specAgg.get(key)!;
      entry.appointmentsCount += 1;
      if (a.status === 'COMPLETED' || a.status === 'CHECKED_OUT') {
        entry.completedAppointments += 1;
      }
    }

    for (const inv of validInvoices) {
      const key = inv.specialtyId || 'unassigned';
      if (!specAgg.has(key)) {
        specAgg.set(key, {
          specialtyId: key,
          specialtyName: specMap.get(key)?.name || 'عام / غير محدد',
          servicesCount: 0,
          appointmentsCount: 0,
          completedAppointments: 0,
          invoicesCount: 0,
          billedRevenue: 0,
          collectedRevenue: 0,
          avgInvoice: 0,
        });
      }
      const entry = specAgg.get(key)!;
      entry.invoicesCount += 1;
      entry.billedRevenue = Number((entry.billedRevenue + Number(inv.totalAmount || 0)).toFixed(2));
      entry.collectedRevenue = Number(
        (entry.collectedRevenue + Number(inv.paidAmount || 0)).toFixed(2)
      );
    }

    const specialtyStats = Array.from(specAgg.values())
      .map((entry) => ({
        ...entry,
        avgInvoice:
          entry.invoicesCount > 0
            ? Number((entry.billedRevenue / entry.invoicesCount).toFixed(2))
            : 0,
      }))
      .sort((a, b) => b.billedRevenue - a.billedRevenue);

    // Aggregate per service from invoice items
    const serviceAgg = new Map<
      string,
      {
        serviceId: string;
        serviceName: string;
        specialtyName: string;
        listPrice: number;
        totalQty: number;
        totalRevenue: number;
      }
    >();

    for (const it of itemRows) {
      if (!validInvoiceIds.has(it.invoiceId)) continue;
      const sv = serviceMap.get(it.serviceId);
      const specName = sv ? specMap.get(sv.specialtyId)?.name || 'عام' : 'عام';
      const entry = serviceAgg.get(it.serviceId) || {
        serviceId: it.serviceId,
        serviceName: sv?.name || 'خدمة طبية',
        specialtyName: specName,
        listPrice: Number(sv?.price || it.unitPrice || 0),
        totalQty: 0,
        totalRevenue: 0,
      };
      entry.totalQty += Number(it.quantity || 1);
      entry.totalRevenue = Number((entry.totalRevenue + Number(it.totalPrice || 0)).toFixed(2));
      serviceAgg.set(it.serviceId, entry);
    }

    const serviceStats = Array.from(serviceAgg.values()).sort(
      (a, b) => b.totalRevenue - a.totalRevenue
    );

    const summary = {
      specialtiesCount: specialtyStats.length,
      activeServicesCount: serviceRows.filter((s) => s.isActive).length,
      totalAppointments: validAppointments.length,
      totalInvoices: validInvoices.length,
      totalBilled: Number(
        validInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0).toFixed(2)
      ),
      totalCollected: Number(
        validInvoices.reduce((s, i) => s + Number(i.paidAmount || 0), 0).toFixed(2)
      ),
      totalUnitsDelivered: serviceStats.reduce((s, sv) => s + sv.totalQty, 0),
    };

    return NextResponse.json({
      summary,
      specialtyStats,
      serviceStats,
      specialties: specRows.map((s) => ({ id: s.id, name: s.name })),
    });
  } catch (error) {
    console.error('GET /api/reports/services error:', error);
    return NextResponse.json(
      { error: 'تعذر تجهيز تقارير الخدمات والتخصصات' },
      { status: 500 }
    );
  }
}
