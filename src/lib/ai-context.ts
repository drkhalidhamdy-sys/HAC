import { asc, eq, gte } from "drizzle-orm";
import { db } from "@/db/index.ts";
import {
  appointments,
  centerSettings,
  crmCampaigns,
  crmLeads,
  departments,
  doctors,
  doctorServiceRates,
  equipmentTickets,
  expenseCategories,
  expenses,
  financialBudgets,
  inventoryItems,
  invoiceItems,
  invoices,
  packagesOffers,
  patients,
  safes,
  services,
  specialties,
  users,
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

export interface PeriodFinancialSummary {
  billed: number;
  collected: number;
  receivables: number;
  expenses: number;
  netProfit: number;
  profitMarginPct: number;
  collectionRatePct: number;
  invoicesCount: number;
  expensesCount: number;
}

export interface CenterIntelligenceContext {
  centerName: string;
  currency: string;
  todayDate: string;
  currentMonth: string;
  generatedAt: string;
  financial: {
    thisMonth: PeriodFinancialSummary;
    last30Days: PeriodFinancialSummary;
    last90Days: PeriodFinancialSummary;
    allTimeReceivables: number;
    totalSafeBalance: number;
    safes: { name: string; type: string; balance: number }[];
    expenseBreakdown90d: { category: string; amount: number; count: number; sharePct: number }[];
    monthlyTrend: {
      month: string;
      revenue: number;
      expenses: number;
      netProfit: number;
      invoicesCount: number;
      newPatients: number;
    }[];
    activeBudgets: {
      title: string;
      period: string;
      type: string;
      plannedAmount: number;
    }[];
  };
  operations: {
    totalPatients: number;
    newPatientsThisMonth: number;
    newPatients30d: number;
    returningPatientsPct: number;
    activeDoctorsCount: number;
    activeServicesCount: number;
    appointmentsTodayTotal: number;
    appointmentsTodayCompleted: number;
    appointmentsTodayCancelled: number;
    appointments30dTotal: number;
    appointments30dCompleted: number;
    appointments30dCancelled: number;
    noShowOrCancelRate30dPct: number;
    specialtyPerformance90d: {
      name: string;
      doctorsCount: number;
      appointmentsCount: number;
      completedCount: number;
      invoicesCount: number;
      billed: number;
      collected: number;
      sharePct: number;
    }[];
    topDoctors90d: {
      name: string;
      specialty: string;
      appointmentsCount: number;
      completedCount: number;
      invoicesCount: number;
      collected: number;
    }[];
  };
  marketing: {
    leadSources: { source: string; count: number; sharePct: number }[];
    totalLeads: number;
    convertedLeads: number;
    leadsConversionPct: number;
    activeCampaignsCount: number;
    totalCampaignSpend: number;
    activeOffersCount: number;
  };
  resources: {
    employeesCount: number;
    departmentsCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalInventoryValue: number;
    criticalStockItems: { name: string; qty: number; minAlert: number; unit: string }[];
    openEquipmentTickets: number;
    urgentEquipmentTickets: number;
  };
}

function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function computePeriodFinancial(
  invs: { totalAmount: number; paidAmount: number; status: string }[],
  exps: { amount: number }[]
): PeriodFinancialSummary {
  const validInvs = invs.filter(
    (i) => i.status !== "CANCELLED" && i.status !== "REFUNDED"
  );
  const billed = round2(
    validInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0)
  );
  const collected = round2(
    validInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0)
  );
  const receivables = round2(Math.max(0, billed - collected));
  const totalExpenses = round2(
    exps.reduce((s, e) => s + Number(e.amount || 0), 0)
  );
  const netProfit = round2(collected - totalExpenses);
  const profitMarginPct =
    collected > 0 ? Math.round((netProfit / collected) * 100) : 0;
  const collectionRatePct =
    billed > 0 ? Math.round((collected / billed) * 100) : 0;

  return {
    billed,
    collected,
    receivables,
    expenses: totalExpenses,
    netProfit,
    profitMarginPct,
    collectionRatePct,
    invoicesCount: validInvs.length,
    expensesCount: exps.length,
  };
}

export async function fetchCenterIntelligenceContext(): Promise<CenterIntelligenceContext> {
  const now = new Date();
  const todayDate = now.toISOString().slice(0, 10);
  const currentMonth = todayDate.slice(0, 7);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

  const [
    settingsRows,
    specialtyRows,
    doctorRows,
    serviceRows,
    patientRows,
    appointmentRows,
    invoiceRows,
    expenseRows,
    expenseCatRows,
    safeRows,
    budgetRows,
    leadRows,
    campaignRows,
    offerRows,
    userRows,
    deptRows,
    invItemRows,
    ticketRows,
  ] = await Promise.all([
    db.select().from(centerSettings).limit(1),
    db
      .select({ id: specialties.id, name: specialties.name })
      .from(specialties)
      .orderBy(asc(specialties.name)),
    db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        specialtyId: doctors.specialtyId,
        isActive: doctors.isActive,
      })
      .from(doctors),
    db
      .select({ id: services.id, isActive: services.isActive })
      .from(services),
    db
      .select({
        id: patients.id,
        leadSource: patients.leadSource,
        createdAt: patients.createdAt,
      })
      .from(patients),
    db
      .select({
        id: appointments.id,
        patientId: appointments.patientId,
        doctorId: appointments.doctorId,
        specialtyId: appointments.specialtyId,
        appointmentDate: appointments.appointmentDate,
        status: appointments.status,
      })
      .from(appointments),
    db
      .select({
        id: invoices.id,
        patientId: invoices.patientId,
        doctorId: invoices.doctorId,
        specialtyId: invoices.specialtyId,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
        createdAt: invoices.createdAt,
      })
      .from(invoices),
    db
      .select({
        id: expenses.id,
        categoryId: expenses.categoryId,
        amount: expenses.amount,
        expenseDate: expenses.expenseDate,
      })
      .from(expenses),
    db
      .select({ id: expenseCategories.id, name: expenseCategories.name })
      .from(expenseCategories),
    db
      .select({
        id: safes.id,
        name: safes.name,
        type: safes.type,
        currentBalance: safes.currentBalance,
        isActive: safes.isActive,
      })
      .from(safes),
    db
      .select({
        title: financialBudgets.title,
        period: financialBudgets.period,
        type: financialBudgets.type,
        plannedAmount: financialBudgets.plannedAmount,
        status: financialBudgets.status,
      })
      .from(financialBudgets),
    db
      .select({
        id: crmLeads.id,
        status: crmLeads.status,
        source: crmLeads.source,
      })
      .from(crmLeads),
    db
      .select({
        id: crmCampaigns.id,
        status: crmCampaigns.status,
        spent: crmCampaigns.spent,
      })
      .from(crmCampaigns),
    db
      .select({ id: packagesOffers.id, isActive: packagesOffers.isActive })
      .from(packagesOffers),
    db
      .select({ id: users.id, isActive: users.isActive })
      .from(users),
    db.select({ id: departments.id }).from(departments),
    db
      .select({
        id: inventoryItems.id,
        name: inventoryItems.name,
        unit: inventoryItems.unit,
        mainStockQty: inventoryItems.mainStockQty,
        minStockAlert: inventoryItems.minStockAlert,
        unitCost: inventoryItems.unitCost,
        isActive: inventoryItems.isActive,
      })
      .from(inventoryItems),
    db
      .select({
        id: equipmentTickets.id,
        status: equipmentTickets.status,
        priority: equipmentTickets.priority,
      })
      .from(equipmentTickets),
  ]);

  const specNameMap = new Map(specialtyRows.map((s) => [s.id, s.name]));
  const expCatNameMap = new Map(expenseCatRows.map((c) => [c.id, c.name]));

  // Period filtering
  const invsThisMonth = invoiceRows.filter(
    (i) => i.createdAt && i.createdAt.toISOString().slice(0, 7) === currentMonth
  );
  const expsThisMonth = expenseRows.filter(
    (e) => e.expenseDate && e.expenseDate.toISOString().slice(0, 7) === currentMonth
  );
  const invs30d = invoiceRows.filter(
    (i) => i.createdAt && i.createdAt >= thirtyDaysAgo
  );
  const exps30d = expenseRows.filter(
    (e) => e.expenseDate && e.expenseDate >= thirtyDaysAgo
  );
  const invs90d = invoiceRows.filter(
    (i) => i.createdAt && i.createdAt >= ninetyDaysAgo
  );
  const exps90d = expenseRows.filter(
    (e) => e.expenseDate && e.expenseDate >= ninetyDaysAgo
  );

  const thisMonthFin = computePeriodFinancial(invsThisMonth, expsThisMonth);
  const last30DaysFin = computePeriodFinancial(invs30d, exps30d);
  const last90DaysFin = computePeriodFinancial(invs90d, exps90d);

  const allTimeReceivables = round2(
    invoiceRows
      .filter((i) => i.status !== "CANCELLED" && i.status !== "REFUNDED")
      .reduce(
        (s, i) =>
          s + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
        0
      )
  );

  // Safes
  const activeSafes = safeRows
    .filter((s) => s.isActive !== false)
    .map((s) => ({
      name: s.name,
      type: s.type,
      balance: round2(Number(s.currentBalance || 0)),
    }));
  const totalSafeBalance = round2(
    activeSafes.reduce((sum, s) => sum + s.balance, 0)
  );

  // Expense breakdown (90d)
  const expCatTotals = new Map<string, { amount: number; count: number }>();
  for (const e of exps90d) {
    const catName = expCatNameMap.get(e.categoryId) || "مصروفات عامة";
    const prev = expCatTotals.get(catName) || { amount: 0, count: 0 };
    prev.amount += Number(e.amount || 0);
    prev.count += 1;
    expCatTotals.set(catName, prev);
  }
  const totalExp90d = Math.max(1, last90DaysFin.expenses);
  const expenseBreakdown90d = Array.from(expCatTotals.entries())
    .map(([category, v]) => ({
      category,
      amount: round2(v.amount),
      count: v.count,
      sharePct: Math.round((v.amount / totalExp90d) * 100),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10);

  // Last 6 months trend
  const monthBuckets = new Map<
    string,
    {
      month: string;
      revenue: number;
      expenses: number;
      invoicesCount: number;
      newPatients: number;
    }
  >();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthBuckets.set(ym, {
      month: ym,
      revenue: 0,
      expenses: 0,
      invoicesCount: 0,
      newPatients: 0,
    });
  }
  for (const inv of invoiceRows) {
    if (inv.status === "CANCELLED" || inv.status === "REFUNDED") continue;
    const ym = inv.createdAt?.toISOString().slice(0, 7);
    if (!ym || !monthBuckets.has(ym)) continue;
    const b = monthBuckets.get(ym)!;
    b.revenue += Number(inv.paidAmount || 0);
    b.invoicesCount += 1;
  }
  for (const exp of expenseRows) {
    const ym = exp.expenseDate?.toISOString().slice(0, 7);
    if (!ym || !monthBuckets.has(ym)) continue;
    const b = monthBuckets.get(ym)!;
    b.expenses += Number(exp.amount || 0);
  }
  for (const pat of patientRows) {
    const ym = pat.createdAt?.toISOString().slice(0, 7);
    if (!ym || !monthBuckets.has(ym)) continue;
    const b = monthBuckets.get(ym)!;
    b.newPatients += 1;
  }
  const monthlyTrend = Array.from(monthBuckets.values()).map((b) => ({
    month: b.month,
    revenue: round2(b.revenue),
    expenses: round2(b.expenses),
    netProfit: round2(b.revenue - b.expenses),
    invoicesCount: b.invoicesCount,
    newPatients: b.newPatients,
  }));

  // Patients & appointments
  const newPatientsThisMonth = patientRows.filter(
    (p) => p.createdAt && p.createdAt.toISOString().slice(0, 7) === currentMonth
  ).length;
  const newPatients30d = patientRows.filter(
    (p) => p.createdAt && p.createdAt >= thirtyDaysAgo
  ).length;

  const visitsPerPatient = new Map<string, number>();
  for (const a of appointmentRows) {
    visitsPerPatient.set(a.patientId, (visitsPerPatient.get(a.patientId) || 0) + 1);
  }
  const returningPatientsCount = Array.from(visitsPerPatient.values()).filter(
    (c) => c >= 2
  ).length;
  const returningPatientsPct =
    patientRows.length > 0
      ? Math.round((returningPatientsCount / patientRows.length) * 100)
      : 0;

  const apptsToday = appointmentRows.filter(
    (a) => a.appointmentDate && a.appointmentDate.toISOString().slice(0, 10) === todayDate
  );
  const appts30d = appointmentRows.filter(
    (a) => a.appointmentDate && a.appointmentDate >= thirtyDaysAgo
  );
  const appts90d = appointmentRows.filter(
    (a) => a.appointmentDate && a.appointmentDate >= ninetyDaysAgo
  );

  const isCompletedStatus = (s: string) => s === "COMPLETED" || s === "CHECKED_OUT";
  const isCancelledStatus = (s: string) => s === "CANCELLED" || s === "NO_SHOW";

  const appointmentsTodayCompleted = apptsToday.filter((a) =>
    isCompletedStatus(a.status)
  ).length;
  const appointmentsTodayCancelled = apptsToday.filter((a) =>
    isCancelledStatus(a.status)
  ).length;
  const appointments30dCompleted = appts30d.filter((a) =>
    isCompletedStatus(a.status)
  ).length;
  const appointments30dCancelled = appts30d.filter((a) =>
    isCancelledStatus(a.status)
  ).length;
  const noShowOrCancelRate30dPct =
    appts30d.length > 0
      ? Math.round((appointments30dCancelled / appts30d.length) * 100)
      : 0;

  // Specialty performance (90d)
  const activeDoctors = doctorRows.filter((d) => d.isActive !== false);
  const totalCollected90d = Math.max(1, last90DaysFin.collected);
  const specialtyPerformance90d = specialtyRows
    .map((sp) => {
      const spDocs = activeDoctors.filter((d) => d.specialtyId === sp.id).length;
      const spAppts = appts90d.filter((a) => a.specialtyId === sp.id);
      const spInvs = invs90d.filter(
        (i) =>
          i.specialtyId === sp.id &&
          i.status !== "CANCELLED" &&
          i.status !== "REFUNDED"
      );
      const billed = round2(
        spInvs.reduce((s, i) => s + Number(i.totalAmount || 0), 0)
      );
      const collected = round2(
        spInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0)
      );
      return {
        name: sp.name,
        doctorsCount: spDocs,
        appointmentsCount: spAppts.length,
        completedCount: spAppts.filter((a) => isCompletedStatus(a.status)).length,
        invoicesCount: spInvs.length,
        billed,
        collected,
        sharePct: Math.round((collected / totalCollected90d) * 100),
      };
    })
    .sort((a, b) => b.collected - a.collected || b.appointmentsCount - a.appointmentsCount)
    .slice(0, 15);

  // Top doctors (90d)
  const topDoctors90d = activeDoctors
    .map((doc) => {
      const docAppts = appts90d.filter((a) => a.doctorId === doc.id);
      const docInvs = invs90d.filter(
        (i) =>
          i.doctorId === doc.id &&
          i.status !== "CANCELLED" &&
          i.status !== "REFUNDED"
      );
      const collected = round2(
        docInvs.reduce((s, i) => s + Number(i.paidAmount || 0), 0)
      );
      return {
        name: doc.fullName,
        specialty: specNameMap.get(doc.specialtyId) || "عام",
        appointmentsCount: docAppts.length,
        completedCount: docAppts.filter((a) => isCompletedStatus(a.status)).length,
        invoicesCount: docInvs.length,
        collected,
      };
    })
    .sort((a, b) => b.collected - a.collected || b.appointmentsCount - a.appointmentsCount)
    .slice(0, 10);

  // Marketing & unified sources
  const srcCounts = new Map<string, number>();
  for (const p of patientRows) {
    const label = getLeadSourceLabel(p.leadSource);
    srcCounts.set(label, (srcCounts.get(label) || 0) + 1);
  }
  const totalPats = Math.max(1, patientRows.length);
  const leadSources = Array.from(srcCounts.entries())
    .map(([source, count]) => ({
      source,
      count,
      sharePct: Math.round((count / totalPats) * 100),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const convertedLeads = leadRows.filter(
    (l) => l.status === "CONVERTED" || l.status === "BOOKED"
  ).length;
  const leadsConversionPct =
    leadRows.length > 0
      ? Math.round((convertedLeads / leadRows.length) * 100)
      : 0;
  const activeCampaignsCount = campaignRows.filter(
    (c) => c.status === "ACTIVE"
  ).length;
  const totalCampaignSpend = round2(
    campaignRows.reduce((s, c) => s + Number(c.spent || 0), 0)
  );

  // Inventory & Equipment & HR
  const activeItems = invItemRows.filter((i) => i.isActive !== false);
  const outOfStockItems = activeItems.filter((i) => Number(i.mainStockQty || 0) <= 0);
  const lowStockItems = activeItems.filter(
    (i) =>
      Number(i.mainStockQty || 0) > 0 &&
      Number(i.mainStockQty || 0) <= Number(i.minStockAlert || 0)
  );
  const totalInventoryValue = round2(
    activeItems.reduce(
      (s, i) => s + Number(i.mainStockQty || 0) * Number(i.unitCost || 0),
      0
    )
  );
  const criticalStockItems = [...outOfStockItems, ...lowStockItems]
    .slice(0, 8)
    .map((i) => ({
      name: i.name,
      qty: Number(i.mainStockQty || 0),
      minAlert: Number(i.minStockAlert || 0),
      unit: i.unit || "وحدة",
    }));

  const openTickets = ticketRows.filter(
    (t) => t.status !== "RESOLVED" && t.status !== "CLOSED"
  );
  const urgentTickets = openTickets.filter(
    (t) => t.priority === "URGENT" || t.priority === "HIGH"
  );

  const cfg = settingsRows[0];
  return {
    centerName: cfg?.centerName || "المركز الطبي المتكامل",
    currency: cfg?.currency || "ج.م",
    todayDate,
    currentMonth,
    generatedAt: now.toISOString(),
    financial: {
      thisMonth: thisMonthFin,
      last30Days: last30DaysFin,
      last90Days: last90DaysFin,
      allTimeReceivables,
      totalSafeBalance,
      safes: activeSafes,
      expenseBreakdown90d,
      monthlyTrend,
      activeBudgets: budgetRows
        .filter((b) => b.status === "ACTIVE")
        .slice(0, 10)
        .map((b) => ({
          title: b.title,
          period: b.period,
          type: b.type,
          plannedAmount: round2(Number(b.plannedAmount || 0)),
        })),
    },
    operations: {
      totalPatients: patientRows.length,
      newPatientsThisMonth,
      newPatients30d,
      returningPatientsPct,
      activeDoctorsCount: activeDoctors.length,
      activeServicesCount: serviceRows.filter((s) => s.isActive !== false).length,
      appointmentsTodayTotal: apptsToday.length,
      appointmentsTodayCompleted,
      appointmentsTodayCancelled,
      appointments30dTotal: appts30d.length,
      appointments30dCompleted,
      appointments30dCancelled,
      noShowOrCancelRate30dPct,
      specialtyPerformance90d,
      topDoctors90d,
    },
    marketing: {
      leadSources,
      totalLeads: leadRows.length,
      convertedLeads,
      leadsConversionPct,
      activeCampaignsCount,
      totalCampaignSpend,
      activeOffersCount: offerRows.filter((o) => o.isActive !== false).length,
    },
    resources: {
      employeesCount: userRows.filter((u) => u.isActive !== false).length,
      departmentsCount: deptRows.length,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      totalInventoryValue,
      criticalStockItems,
      openEquipmentTickets: openTickets.length,
      urgentEquipmentTickets: urgentTickets.length,
    },
  };
}

export function formatCenterIntelligenceDigest(
  ctx: CenterIntelligenceContext,
  focusArea: string = "ALL"
): string {
  const c = ctx.currency;
  const f = ctx.financial;
  const o = ctx.operations;
  const m = ctx.marketing;
  const r = ctx.resources;

  const sections: string[] = [
    `=== هوية المركز والتاريخ ===`,
    `المركز: ${ctx.centerName} | تاريخ اليوم: ${ctx.todayDate} | الشهر الحالي: ${ctx.currentMonth} | العملة: ${c}`,
  ];

  if (focusArea === "ALL" || focusArea === "FINANCE") {
    sections.push(
      `=== الملخص المالي الفعلي ===`,
      `- الشهر الحالي (${ctx.currentMonth}): مفوتر ${f.thisMonth.billed} ${c} | محصّل ${f.thisMonth.collected} ${c} (تحصيل ${f.thisMonth.collectionRatePct}%) | مصروفات ${f.thisMonth.expenses} ${c} | صافي الربح ${f.thisMonth.netProfit} ${c} (هامش ${f.thisMonth.profitMarginPct}%) | عدد الفواتير ${f.thisMonth.invoicesCount}`,
      `- آخر 30 يوم: محصّل ${f.last30Days.collected} ${c} | مصروفات ${f.last30Days.expenses} ${c} | صافي ${f.last30Days.netProfit} ${c} (هامش ${f.last30Days.profitMarginPct}%)`,
      `- آخر 90 يوم: مفوتر ${f.last90Days.billed} ${c} | محصّل ${f.last90Days.collected} ${c} | مصروفات ${f.last90Days.expenses} ${c} | صافي ${f.last90Days.netProfit} ${c} (هامش ${f.last90Days.profitMarginPct}%)`,
      `- إجمالي المديونيات المتبقية على المرضى (تراكمي): ${f.allTimeReceivables} ${c}`,
      `- السيولة في الخزائن (${f.safes.length} خزينة): إجمالي ${f.totalSafeBalance} ${c} -> ${f.safes.map((s) => `${s.name}: ${s.balance}`).join(" | ") || "لا توجد خزائن"}`,
      `- أبرز بنود المصروفات (آخر 90 يوم): ${f.expenseBreakdown90d.map((e) => `${e.category}: ${e.amount} ${c} (${e.sharePct}%)`).join(" | ") || "لا توجد مصروفات"}`,
      `- الاتجاه الشهري (آخر 6 أشهر): ${f.monthlyTrend.map((t) => `${t.month}: إيراد ${t.revenue} / مصروف ${t.expenses} / صافي ${t.netProfit} / مرضى جدد ${t.newPatients}`).join(" ; ")}`
    );
  }

  if (focusArea === "ALL" || focusArea === "OPERATIONS" || focusArea === "FINANCE") {
    sections.push(
      `=== العيادات والأطباء والمرضى ===`,
      `- إجمالي المرضى: ${o.totalPatients} | جدد هذا الشهر: ${o.newPatientsThisMonth} | جدد آخر 30 يوم: ${o.newPatients30d} | نسبة العائدين: ${o.returningPatientsPct}%`,
      `- الأطباء النشطون: ${o.activeDoctorsCount} | الخدمات النشطة: ${o.activeServicesCount}`,
      `- مواعيد اليوم: ${o.appointmentsTodayTotal} (مكتمل ${o.appointmentsTodayCompleted} / ملغي ${o.appointmentsTodayCancelled})`,
      `- مواعيد آخر 30 يوم: ${o.appointments30dTotal} (مكتمل ${o.appointments30dCompleted} / إلغاء أو غياب ${o.appointments30dCancelled} بنسبة ${o.noShowOrCancelRate30dPct}%)`,
      `- أداء التخصصات (آخر 90 يوم): ${o.specialtyPerformance90d.slice(0, 10).map((s) => `${s.name} [إيراد ${s.collected} ${c} (${s.sharePct}%) | ${s.invoicesCount} فاتورة | ${s.appointmentsCount} موعد | ${s.doctorsCount} طبيب]`).join(" ; ") || "لا توجد بيانات"}`,
      `- أعلى الأطباء أداءً (آخر 90 يوم): ${o.topDoctors90d.slice(0, 8).map((d) => `${d.name} (${d.specialty}): إيراد ${d.collected} ${c} | ${d.appointmentsCount} موعد`).join(" ; ") || "لا توجد بيانات"}`
    );
  }

  if (focusArea === "ALL" || focusArea === "MARKETING") {
    sections.push(
      `=== التسويق ومصادر وصول المرضى ===`,
      `- مصادر وصول المرضى: ${m.leadSources.map((s) => `${s.source}: ${s.count} (${s.sharePct}%)`).join(" | ") || "غير مسجلة"}`,
      `- العملاء المحتملون (CRM): ${m.totalLeads} (تم تحويل/حجز ${m.convertedLeads} بنسبة ${m.leadsConversionPct}%) | الحملات النشطة: ${m.activeCampaignsCount} (منصرف ${m.totalCampaignSpend} ${c}) | العروض النشطة: ${m.activeOffersCount}`
    );
  }

  if (focusArea === "ALL" || focusArea === "INVENTORY_HR") {
    sections.push(
      `=== المخزون والأجهزة والموارد البشرية ===`,
      `- الموظفون النشطون: ${r.employeesCount} | الأقسام: ${r.departmentsCount}`,
      `- المخزون: قيمة ${r.totalInventoryValue} ${c} | نواقص منخفضة: ${r.lowStockCount} | نفدت تماماً: ${r.outOfStockCount}`,
      `- أصناف تحتاج توريد عاجل: ${r.criticalStockItems.map((i) => `${i.name} (الرصيد ${i.qty} / الحد ${i.minAlert} ${i.unit})`).join(" | ") || "لا توجد نواقص"}`,
      `- تذاكر أعطال الأجهزة المفتوحة: ${r.openEquipmentTickets} (منها ${r.urgentEquipmentTickets} عاجلة/مرتفعة)`
    );
  }

  return sections.join("\n");
}
