import { asc, eq, gte } from "drizzle-orm";
import { db } from "@/db/index.ts";
import {
  centerSettings,
  doctors,
  doctorServiceRates,
  expenses,
  invoiceItems,
  invoices,
  packagesOffers,
  patients,
  services,
  specialties,
} from "@/db/schema.ts";
import { getLeadSourceLabel } from "@/lib/crm";

export interface PricerServiceRow {
  id: string;
  name: string;
  code: string | null;
  price: number;
  type: string;
  specialtyId: string;
  specialtyName: string;
  isPackage: boolean;
  sessionsCount: number;
  avgDoctorCommissionPct: number;
  fixedDoctorFee: number;
  demandCount90d: number;
  revenue90d: number;
}

export interface SmartPricerContextData {
  centerName: string;
  currency: string;
  monthlyOverheadEstimate: number;
  activeSpecialtiesCount: number;
  services: PricerServiceRow[];
  packages: {
    id: string;
    name: string;
    kind: string;
    specialtyName: string;
    originalPrice: number;
    finalPrice: number;
    discountPercent: number;
    sessionsCount: number;
  }[];
}

export interface MarketingSpecialtySummary {
  id: string;
  name: string;
  doctorsCount: number;
  servicesCount: number;
  invoices90d: number;
  revenue90d: number;
  sampleServices: string[];
}

export interface MarketingManagerContextData {
  centerName: string;
  phone: string;
  address: string;
  currency: string;
  totalPatients: number;
  newPatients30d: number;
  activeDoctorsCount: number;
  activeServicesCount: number;
  leadSources: { source: string; count: number }[];
  specialties: MarketingSpecialtySummary[];
  activeOffers: {
    id: string;
    name: string;
    kind: string;
    specialtyName: string;
    originalPrice: number;
    finalPrice: number;
    discountPercent: number;
    sessionsCount: number;
  }[];
  topServices: {
    name: string;
    specialtyName: string;
    price: number;
    demand90d: number;
  }[];
}

export async function fetchSmartPricerContext(): Promise<SmartPricerContextData> {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

  const [
    settingsRows,
    specialtyRows,
    serviceRows,
    rateRows,
    recentInvoices,
    allInvoiceItems,
    packageRows,
    recentExpenses,
  ] = await Promise.all([
    db.select().from(centerSettings).limit(1),
    db.select().from(specialties).where(eq(specialties.isActive, true)).orderBy(asc(specialties.name)),
    db
      .select({
        id: services.id,
        name: services.name,
        code: services.code,
        price: services.price,
        type: services.type,
        specialtyId: services.specialtyId,
        specialtyName: specialties.name,
        isPackage: services.isPackage,
        sessionsCount: services.sessionsCount,
      })
      .from(services)
      .leftJoin(specialties, eq(services.specialtyId, specialties.id))
      .where(eq(services.isActive, true))
      .orderBy(asc(specialties.name), asc(services.name)),
    db.select().from(doctorServiceRates),
    db
      .select({ id: invoices.id })
      .from(invoices)
      .where(gte(invoices.createdAt, ninetyDaysAgo)),
    db
      .select({
        invoiceId: invoiceItems.invoiceId,
        serviceId: invoiceItems.serviceId,
        quantity: invoiceItems.quantity,
        totalPrice: invoiceItems.totalPrice,
      })
      .from(invoiceItems),
    db
      .select({
        id: packagesOffers.id,
        name: packagesOffers.name,
        kind: packagesOffers.kind,
        specialtyName: specialties.name,
        originalPrice: packagesOffers.originalPrice,
        finalPrice: packagesOffers.finalPrice,
        discountPercent: packagesOffers.discountPercent,
        sessionsCount: packagesOffers.sessionsCount,
      })
      .from(packagesOffers)
      .leftJoin(specialties, eq(packagesOffers.specialtyId, specialties.id))
      .where(eq(packagesOffers.isActive, true))
      .orderBy(asc(packagesOffers.name)),
    db
      .select({ amount: expenses.amount })
      .from(expenses)
      .where(gte(expenses.expenseDate, ninetyDaysAgo)),
  ]);

  const recentInvoiceIds = new Set(recentInvoices.map((i) => i.id));
  const demandMap = new Map<string, { count: number; revenue: number }>();

  for (const item of allInvoiceItems) {
    if (!recentInvoiceIds.has(item.invoiceId)) continue;
    const prev = demandMap.get(item.serviceId) || { count: 0, revenue: 0 };
    prev.count += Number(item.quantity || 1);
    prev.revenue += Number(item.totalPrice || 0);
    demandMap.set(item.serviceId, prev);
  }

  const pctRatesByService = new Map<string, number[]>();
  const fixedRatesByService = new Map<string, number[]>();
  for (const rate of rateRows) {
    if (rate.commissionType === "FIXED") {
      const list = fixedRatesByService.get(rate.serviceId) || [];
      list.push(Number(rate.commissionValue || 0));
      fixedRatesByService.set(rate.serviceId, list);
    } else {
      const list = pctRatesByService.get(rate.serviceId) || [];
      list.push(Number(rate.commissionValue || 0));
      pctRatesByService.set(rate.serviceId, list);
    }
  }

  const totalExpenses90d = recentExpenses.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0
  );
  const monthlyOverheadEstimate = Math.round(totalExpenses90d / 3);

  const enrichedServices: PricerServiceRow[] = serviceRows.map((s) => {
    const pctList = pctRatesByService.get(s.id) || [];
    const fixedList = fixedRatesByService.get(s.id) || [];
    const avgPct =
      pctList.length > 0
        ? Number((pctList.reduce((a, b) => a + b, 0) / pctList.length).toFixed(1))
        : 40;
    const avgFixed =
      fixedList.length > 0
        ? Number((fixedList.reduce((a, b) => a + b, 0) / fixedList.length).toFixed(2))
        : 0;
    const demand = demandMap.get(s.id) || { count: 0, revenue: 0 };

    return {
      id: s.id,
      name: s.name,
      code: s.code,
      price: Number(s.price || 0),
      type: s.type || "CONSULTATION",
      specialtyId: s.specialtyId,
      specialtyName: s.specialtyName || "غير محدد",
      isPackage: Boolean(s.isPackage),
      sessionsCount: Number(s.sessionsCount || 1),
      avgDoctorCommissionPct: avgPct,
      fixedDoctorFee: avgFixed,
      demandCount90d: demand.count,
      revenue90d: Number(demand.revenue.toFixed(2)),
    };
  });

  const cfg = settingsRows[0];
  return {
    centerName: cfg?.centerName || "المركز الطبي المتكامل",
    currency: cfg?.currency || "ج.م",
    monthlyOverheadEstimate,
    activeSpecialtiesCount: specialtyRows.length,
    services: enrichedServices,
    packages: packageRows.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      specialtyName: p.specialtyName || "عام",
      originalPrice: Number(p.originalPrice || 0),
      finalPrice: Number(p.finalPrice || 0),
      discountPercent: Number(p.discountPercent || 0),
      sessionsCount: Number(p.sessionsCount || 1),
    })),
  };
}

export async function fetchMarketingManagerContext(): Promise<MarketingManagerContextData> {
  const now = new Date();
  const ninetyDaysAgo = new Date(now);
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    settingsRows,
    specialtyRows,
    doctorRows,
    serviceRows,
    packageRows,
    patientRows,
    recentInvoices,
    allInvoiceItems,
  ] = await Promise.all([
    db.select().from(centerSettings).limit(1),
    db.select().from(specialties).where(eq(specialties.isActive, true)).orderBy(asc(specialties.name)),
    db
      .select({ id: doctors.id, specialtyId: doctors.specialtyId })
      .from(doctors)
      .where(eq(doctors.isActive, true)),
    db
      .select({
        id: services.id,
        name: services.name,
        price: services.price,
        specialtyId: services.specialtyId,
        specialtyName: specialties.name,
      })
      .from(services)
      .leftJoin(specialties, eq(services.specialtyId, specialties.id))
      .where(eq(services.isActive, true)),
    db
      .select({
        id: packagesOffers.id,
        name: packagesOffers.name,
        kind: packagesOffers.kind,
        specialtyName: specialties.name,
        originalPrice: packagesOffers.originalPrice,
        finalPrice: packagesOffers.finalPrice,
        discountPercent: packagesOffers.discountPercent,
        sessionsCount: packagesOffers.sessionsCount,
      })
      .from(packagesOffers)
      .leftJoin(specialties, eq(packagesOffers.specialtyId, specialties.id))
      .where(eq(packagesOffers.isActive, true))
      .orderBy(asc(packagesOffers.name)),
    db
      .select({
        id: patients.id,
        leadSource: patients.leadSource,
        createdAt: patients.createdAt,
      })
      .from(patients),
    db
      .select({
        id: invoices.id,
        specialtyId: invoices.specialtyId,
        totalAmount: invoices.totalAmount,
      })
      .from(invoices)
      .where(gte(invoices.createdAt, ninetyDaysAgo)),
    db
      .select({
        invoiceId: invoiceItems.invoiceId,
        serviceId: invoiceItems.serviceId,
        quantity: invoiceItems.quantity,
      })
      .from(invoiceItems),
  ]);

  const recentInvoiceIds = new Set(recentInvoices.map((i) => i.id));
  const serviceDemand = new Map<string, number>();
  for (const item of allInvoiceItems) {
    if (!recentInvoiceIds.has(item.invoiceId)) continue;
    serviceDemand.set(
      item.serviceId,
      (serviceDemand.get(item.serviceId) || 0) + Number(item.quantity || 1)
    );
  }

  const invBySpecialty = new Map<string, { count: number; revenue: number }>();
  for (const inv of recentInvoices) {
    if (!inv.specialtyId) continue;
    const prev = invBySpecialty.get(inv.specialtyId) || { count: 0, revenue: 0 };
    prev.count += 1;
    prev.revenue += Number(inv.totalAmount || 0);
    invBySpecialty.set(inv.specialtyId, prev);
  }

  const docsBySpec = new Map<string, number>();
  for (const d of doctorRows) {
    docsBySpec.set(d.specialtyId, (docsBySpec.get(d.specialtyId) || 0) + 1);
  }

  const servicesBySpec = new Map<string, string[]>();
  for (const s of serviceRows) {
    const arr = servicesBySpec.get(s.specialtyId) || [];
    arr.push(s.name);
    servicesBySpec.set(s.specialtyId, arr);
  }

  const specialtySummaries: MarketingSpecialtySummary[] = specialtyRows.map((sp) => {
    const invStat = invBySpecialty.get(sp.id) || { count: 0, revenue: 0 };
    const specServices = servicesBySpec.get(sp.id) || [];
    return {
      id: sp.id,
      name: sp.name,
      doctorsCount: docsBySpec.get(sp.id) || 0,
      servicesCount: specServices.length,
      invoices90d: invStat.count,
      revenue90d: Number(invStat.revenue.toFixed(2)),
      sampleServices: specServices.slice(0, 5),
    };
  });

  const leadSourceMap = new Map<string, number>();
  let newPatients30d = 0;
  for (const p of patientRows) {
    if (p.createdAt && new Date(p.createdAt) >= thirtyDaysAgo) {
      newPatients30d += 1;
    }
    const src = getLeadSourceLabel(p.leadSource);
    leadSourceMap.set(src, (leadSourceMap.get(src) || 0) + 1);
  }

  const leadSources = Array.from(leadSourceMap.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const topServices = serviceRows
    .map((s) => ({
      name: s.name,
      specialtyName: s.specialtyName || "عام",
      price: Number(s.price || 0),
      demand90d: serviceDemand.get(s.id) || 0,
    }))
    .sort((a, b) => b.demand90d - a.demand90d)
    .slice(0, 12);

  const cfg = settingsRows[0];
  return {
    centerName: cfg?.centerName || "المركز الطبي المتكامل",
    phone: cfg?.phone || "",
    address: cfg?.address || "",
    currency: cfg?.currency || "ج.م",
    totalPatients: patientRows.length,
    newPatients30d,
    activeDoctorsCount: doctorRows.length,
    activeServicesCount: serviceRows.length,
    leadSources,
    specialties: specialtySummaries,
    activeOffers: packageRows.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      specialtyName: p.specialtyName || "عام",
      originalPrice: Number(p.originalPrice || 0),
      finalPrice: Number(p.finalPrice || 0),
      discountPercent: Number(p.discountPercent || 0),
      sessionsCount: Number(p.sessionsCount || 1),
    })),
    topServices,
  };
}
