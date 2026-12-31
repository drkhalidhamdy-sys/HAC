import { NextResponse } from 'next/server';
import { and, eq, gte, like } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { getLeadSourceLabel } from '@/lib/crm';
import {
  appointments,
  auditLogs,
  centerSettings,
  clinicRooms,
  consultations,
  departments,
  doctors,
  equipmentDevices,
  equipmentTickets,
  expenses,
  financialBudgets,
  fixedAssets,
  governmentLicenses,
  governmentTaxInsurance,
  hrAttendanceRecords,
  hrDailyTasks,
  hrIncentives,
  hrPointTransactions,
  inventoryItems,
  inventoryPurchaseOrders,
  invoices,
  packagesOffers,
  patients,
  payments,
  receptionTasks,
  retroactiveRequests,
  safes,
  services,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { sanitizeAnnouncements } from '@/lib/announcements';
import { doesHrDailyTaskApplyToUser } from '@/lib/hr-daily-tasks';
import {
  getCurrentYearMonth,
  getPointsBonusMarker,
  roundPoints,
} from '@/lib/hr-points';
import { loadHrPointsConfig } from '@/lib/hr-points-server';
import {
  doesJobApplyToUser,
  getDutyPeriodKey,
  sanitizeDutyCompletions,
  sanitizeJobDescriptions,
} from '@/lib/job-duties';
import {
  canAccessModule,
  canAccessRoute,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import {
  DEFAULT_WORKSPACE_CARD_IDS,
  sanitizeWorkspaceCardIds,
  WORKSPACE_CARD_CATALOG,
  WORKSPACE_SECTIONS_META,
  type WorkspaceCardRuntimeData,
} from '@/lib/workspace-cards';
import {
  resolveAllowedDashboardWidgetIds,
  sanitizeDashboardWidgetIds,
  SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS,
} from '@/lib/dashboard-widgets';
import {
  canManageSystemLiveCards,
  extractLiveCardsConfigFromTemplates,
  resolveAllowedCardIdsForUser,
  resolveEffectiveRoleDefaultCards,
  resolveEffectiveSectionCardIds,
  SYSTEM_LIVE_CARD_SECTIONS,
} from '@/lib/live-cards-config';

function extractUserWidgets(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function formatMoney(amount: number, currency = 'ج.م'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function formatInt(n: number): string {
  return Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-US');
}

function getTodayDateString(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameDay(d: Date | null | undefined, todayStr: string): boolean {
  if (!d) return false;
  return getTodayDateString(new Date(d)) === todayStr;
}

function isSameMonth(d: Date | null | undefined, monthPrefix: string): boolean {
  if (!d) return false;
  const dt = new Date(d);
  const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  return ym === monthPrefix;
}

function matchesEmployeeAdvanceOrSalary(
  description: string | null | undefined,
  tagPrefix: 'HR_ADVANCE' | 'HR_SALARY',
  userIdentifiers: string[]
): boolean {
  if (!description) return false;
  const lowerDesc = description.toLowerCase();
  const marker = `[${tagPrefix.toLowerCase()}:`;
  if (!lowerDesc.includes(marker)) return false;

  for (const ident of userIdentifiers) {
    if (!ident) continue;
    const norm = ident.trim().toLowerCase();
    if (!norm) continue;
    if (
      lowerDesc.includes(`${marker}${norm}]`) ||
      lowerDesc.includes(`${marker}${norm}`) ||
      lowerDesc.includes(`: ${norm}`)
    ) {
      return true;
    }
  }
  return false;
}

function resolveAllowedCardIds(role: string, permissions: unknown): {
  allowedSectionIds: string[];
  allowedCardIds: string[];
} {
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const eff = resolveEffectivePermissions(role, permissions);
  const canViewFinancialTotals =
    isSuperAdmin || Boolean(eff.critical.viewFinancialTotals);

  const allowedSections = new Set<string>();
  const allowedCardIds: string[] = [];

  for (const card of WORKSPACE_CARD_CATALOG) {
    if (card.requiresFinancialTotals && !canViewFinancialTotals) continue;

    if (card.sectionId === 'workspace') {
      if (!isSuperAdmin && !canAccessModule(role, permissions, 'workspace')) {
        continue;
      }
    } else {
      if (
        !isSuperAdmin &&
        (!canAccessModule(role, permissions, card.sectionId) ||
          !canAccessRoute(role, permissions, card.href))
      ) {
        continue;
      }
    }

    allowedSections.add(card.sectionId);
    allowedCardIds.push(card.id);
  }

  return {
    allowedSectionIds: WORKSPACE_SECTIONS_META.filter((sec) =>
      allowedSections.has(sec.id)
    ).map((sec) => sec.id),
    allowedCardIds,
  };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const now = new Date();
    const currentMonth = getCurrentYearMonth(now);
    const todayStr = getTodayDateString(now);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    const settingsRows = await db
      .select({
        currency: centerSettings.currency,
        printTemplates: centerSettings.printTemplates,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const liveCardsConfig = extractLiveCardsConfigFromTemplates(
      settingsRows[0]?.printTemplates
    );

    const { allowedSectionIds, allowedCardIds } = resolveAllowedCardIdsForUser(
      auth.dbUser.role,
      auth.dbUser.permissions,
      liveCardsConfig.disabledCardIds
    );
    const allowedSectionSet = new Set(allowedSectionIds);
    const allowedCardSet = new Set(allowedCardIds);

    const allowedDashboardWidgetIds = resolveAllowedDashboardWidgetIds(
      auth.dbUser.role,
      auth.dbUser.permissions
    );
    const allowedDashboardWidgetSet = new Set(allowedDashboardWidgetIds);

    const widgets = extractUserWidgets(auth.dbUser.dashboardWidgets);
    const hasSavedSelection = Array.isArray(widgets.workspaceCards);
    const rawSelected = hasSavedSelection
      ? sanitizeWorkspaceCardIds(widgets.workspaceCards, false)
      : resolveEffectiveRoleDefaultCards(liveCardsConfig, auth.dbUser.role);
    const selectedCardIds = rawSelected.filter((id) => allowedCardSet.has(id));

    const sectionCards: Record<string, string[]> = {};
    for (const sec of SYSTEM_LIVE_CARD_SECTIONS) {
      sectionCards[sec.id] = resolveEffectiveSectionCardIds(
        liveCardsConfig,
        sec.id,
        allowedCardSet
      );
    }

    const hasSavedDashboardHome =
      Array.isArray(widgets.dashboardHomeCards) ||
      Array.isArray(widgets.dashboardHomeWidgets);

    const dashboardHomeCards = Array.isArray(widgets.dashboardHomeCards)
      ? sanitizeWorkspaceCardIds(widgets.dashboardHomeCards, false).filter((id) =>
          allowedCardSet.has(id)
        )
      : [];

    // Non-SUPER_ADMIN users start with an empty dashboard until they add cards from their allowed sections
    const rawDashboardHomeWidgets = Array.isArray(widgets.dashboardHomeWidgets)
      ? sanitizeDashboardWidgetIds(widgets.dashboardHomeWidgets)
      : auth.dbUser.role === 'SUPER_ADMIN'
        ? [...SUPER_ADMIN_DEFAULT_DASHBOARD_WIDGETS]
        : [];
    const dashboardHomeWidgets = rawDashboardHomeWidgets.filter((id) =>
      allowedDashboardWidgetSet.has(id)
    );

    // Fetch personal HR data (always allowed for signed-in user)
    const [
      pointsConfig,
      myPointRows,
      myAttendanceRows,
      myIncentiveRows,
      monthExpensesRows,
      allDailyTasksRows,
    ] = await Promise.all([
      loadHrPointsConfig(),
      db
        .select()
        .from(hrPointTransactions)
        .where(
          and(
            eq(hrPointTransactions.employeeId, auth.dbUser.id),
            eq(hrPointTransactions.month, currentMonth)
          )
        ),
      db
        .select()
        .from(hrAttendanceRecords)
        .where(
          and(
            eq(hrAttendanceRecords.employeeId, auth.dbUser.id),
            like(hrAttendanceRecords.workDate, `${currentMonth}%`)
          )
        ),
      db
        .select()
        .from(hrIncentives)
        .where(
          and(
            eq(hrIncentives.employeeId, auth.dbUser.id),
            eq(hrIncentives.month, currentMonth)
          )
        ),
      db
        .select({
          amount: expenses.amount,
          description: expenses.description,
          expenseDate: expenses.expenseDate,
          createdAt: expenses.createdAt,
        })
        .from(expenses)
        .where(gte(expenses.expenseDate, startOfMonth)),
      db.select().from(hrDailyTasks),
    ]);

    const settingsRow = settingsRows[0];
    const currencyRaw = settingsRow?.currency || 'EGP';
    const currencyLabel =
      currencyRaw === 'EGP'
        ? 'ج.م'
        : currencyRaw === 'SAR'
          ? 'ر.س'
          : currencyRaw === 'AED'
            ? 'د.إ'
            : currencyRaw;

    const templates =
      settingsRow?.printTemplates &&
      typeof settingsRow.printTemplates === 'object' &&
      !Array.isArray(settingsRow.printTemplates)
        ? (settingsRow.printTemplates as Record<string, unknown>)
        : {};

    const cardsData: Record<string, WorkspaceCardRuntimeData> = {};

    // =========================================================================
    // SECTION 1: PERSONAL WORKSPACE CARDS (المرتب، السلف، النقاط، الحضور، الغياب...)
    // =========================================================================
    const baseSalary = Number(auth.dbUser.baseSalary || 0);
    const userIdentifiers = [
      auth.dbUser.fullName,
      auth.dbUser.email || '',
      auth.dbUser.username || '',
    ].filter(Boolean);

    let myAdvancesTotal = 0;
    let myAdvancesCount = 0;
    let mySalaryPaidMonth = 0;

    for (const exp of monthExpensesRows) {
      if (!isSameMonth(exp.expenseDate || exp.createdAt, currentMonth)) continue;
      const amt = Number(exp.amount || 0);
      if (matchesEmployeeAdvanceOrSalary(exp.description, 'HR_ADVANCE', userIdentifiers)) {
        myAdvancesTotal += amt;
        myAdvancesCount += 1;
      } else if (matchesEmployeeAdvanceOrSalary(exp.description, 'HR_SALARY', userIdentifiers)) {
        mySalaryPaidMonth += amt;
      }
    }
    myAdvancesTotal = Number(myAdvancesTotal.toFixed(2));
    mySalaryPaidMonth = Number(mySalaryPaidMonth.toFixed(2));

    const pointsBonusMarker = getPointsBonusMarker(currentMonth);
    let myBonuses = 0;
    let myRegularBonuses = 0;
    let myPostedPointsBonus = 0;
    let myDeductions = 0;
    for (const inc of myIncentiveRows) {
      if (inc.status !== 'APPROVED' && inc.status !== 'APPLIED') continue;
      const amt = Number(inc.amount || 0);
      if (inc.type === 'PENALTY' || inc.type === 'DEDUCTION') {
        myDeductions += amt;
      } else {
        myBonuses += amt;
        if ((inc.notes || '').includes(pointsBonusMarker)) {
          myPostedPointsBonus += amt;
        } else {
          myRegularBonuses += amt;
        }
      }
    }
    myBonuses = Number(myBonuses.toFixed(2));
    myRegularBonuses = Number(myRegularBonuses.toFixed(2));
    myPostedPointsBonus = Number(myPostedPointsBonus.toFixed(2));
    myDeductions = Number(myDeductions.toFixed(2));
    const netIncentives = Number((myBonuses - myDeductions).toFixed(2));

    let myTotalPoints = 0;
    let myTaskPoints = 0;
    let myInvoicePoints = 0;
    for (const tx of myPointRows) {
      const p = Number(tx.points || 0);
      myTotalPoints = roundPoints(myTotalPoints + p);
      if (tx.sourceType === 'INVOICE' || tx.sourceType === 'INVOICE_REFUND') {
        myInvoicePoints = roundPoints(myInvoicePoints + p);
      } else {
        myTaskPoints = roundPoints(myTaskPoints + p);
      }
    }
    const pointsSignedEgp = pointsConfig.enabled
      ? roundPoints(myTotalPoints * pointsConfig.pointValueEgp)
      : 0;
    const pointsEstimatedEgp = Math.max(0, pointsSignedEgp);

    // Avoid double-counting points when already posted into hrIncentives
    const effectivePointsEgp = pointsConfig.enabled
      ? myTotalPoints !== 0
        ? pointsSignedEgp
        : myPostedPointsBonus
      : myPostedPointsBonus;

    let attendanceDays = 0;
    let lateDays = 0;
    let absenceDays = 0;
    let leaveDays = 0;
    let totalWorkedMinutes = 0;

    for (const rec of myAttendanceRows) {
      const st = (rec.status || '').toUpperCase();
      if (st === 'PRESENT' || st === 'LATE' || st === 'INCOMPLETE') {
        attendanceDays += 1;
        totalWorkedMinutes += Number(rec.workedMinutes || 0);
        if (st === 'LATE' || Number(rec.lateMinutes || 0) > 0) {
          lateDays += 1;
        }
      } else if (st === 'ABSENT') {
        absenceDays += 1;
      } else if (st === 'LEAVE') {
        leaveDays += 1;
      }
    }
    const workedHours = Math.round((totalWorkedMinutes / 60) * 10) / 10;

    // My pending tasks (job duties + hr daily tasks)
    const allJobs = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const myJobs = allJobs.filter((job) => doesJobApplyToUser(job, auth.dbUser));
    const completions = sanitizeDutyCompletions(widgets.jobDutyCompletions);
    let myPendingDuties = 0;
    let myTotalDuties = 0;
    for (const job of myJobs) {
      for (const duty of job.duties) {
        myTotalDuties += 1;
        const pKey = getDutyPeriodKey(job.id, duty.id, duty.frequency, now);
        if (!completions[pKey]?.done) {
          myPendingDuties += 1;
        }
      }
    }
    const myActiveSpecialTasks = allDailyTasksRows.filter(
      (t) =>
        t.status !== 'CANCELLED' &&
        t.status !== 'COMPLETED' &&
        doesHrDailyTaskApplyToUser(t, {
          id: auth.dbUser.id,
          department: auth.dbUser.department,
        })
    ).length;

    const netSalaryAfterAdjustments = Number(
      (
        baseSalary +
        myRegularBonuses +
        effectivePointsEgp -
        myDeductions -
        myAdvancesTotal
      ).toFixed(2)
    );

    const hasSalaryAdjustments =
      myRegularBonuses !== 0 ||
      effectivePointsEgp !== 0 ||
      myDeductions !== 0 ||
      myAdvancesTotal !== 0;

    const salaryBreakdownParts: string[] = [];
    if (baseSalary > 0 || hasSalaryAdjustments) {
      salaryBreakdownParts.push(`أساسي ${formatInt(baseSalary)}`);
      if (myRegularBonuses > 0) {
        salaryBreakdownParts.push(`+حوافز ${formatInt(myRegularBonuses)}`);
      }
      if (effectivePointsEgp > 0) {
        salaryBreakdownParts.push(`+نقاط ${formatInt(effectivePointsEgp)}`);
      } else if (effectivePointsEgp < 0) {
        salaryBreakdownParts.push(`-نقاط ${formatInt(Math.abs(effectivePointsEgp))}`);
      }
      if (myAdvancesTotal > 0) {
        salaryBreakdownParts.push(`-سلف ${formatInt(myAdvancesTotal)}`);
      }
      if (myDeductions > 0) {
        salaryBreakdownParts.push(`-خصومات ${formatInt(myDeductions)}`);
      }
    }

    cardsData['my_salary'] = {
      id: 'my_salary',
      value: formatMoney(netSalaryAfterAdjustments, currencyLabel),
      meta:
        mySalaryPaidMonth > 0
          ? `تم صرف ${formatMoney(mySalaryPaidMonth, currencyLabel)} هذا الشهر`
          : undefined,
      subtitle:
        hasSalaryAdjustments
          ? salaryBreakdownParts.join(' · ')
          : baseSalary > 0
            ? `صافي المرتب الشهري · ${currentMonth}`
            : 'لم يتم تحديد راتب أساسي بملفك بعد',
      dir: 'ltr',
    };

    cardsData['my_advances'] = {
      id: 'my_advances',
      value: formatMoney(myAdvancesTotal, currencyLabel),
      meta:
        myAdvancesCount > 0
          ? `${myAdvancesCount} سلفة خلال ${currentMonth}`
          : 'لا توجد سلف هذا الشهر',
      subtitle: 'إجمالي السلف المصروفة والمرتبطة بحسابك',
      dir: 'ltr',
    };

    cardsData['my_points'] = {
      id: 'my_points',
      value: `${myTotalPoints.toLocaleString('en-US')} نقطة`,
      meta:
        pointsConfig.enabled && pointsSignedEgp !== 0
          ? `≈ ${pointsSignedEgp > 0 ? '+' : ''}${formatMoney(pointsSignedEgp, currencyLabel)}`
          : pointsConfig.enabled && pointsEstimatedEgp > 0
            ? `≈ ${formatMoney(pointsEstimatedEgp, currencyLabel)}`
            : `مهام: ${myTaskPoints} · فواتير: ${myInvoicePoints}`,
      subtitle: `نقاط الحافز لشهر ${currentMonth}`,
      dir: 'rtl',
    };

    cardsData['my_attendance_days'] = {
      id: 'my_attendance_days',
      value: `${formatInt(attendanceDays)} يوم`,
      meta:
        workedHours > 0
          ? `${workedHours} ساعة عمل${lateDays > 0 ? ` · ${lateDays} تأخير` : ''}`
          : lateDays > 0
            ? `${lateDays} يوم تأخير`
            : `شهر ${currentMonth}`,
      subtitle: 'أيام الحضور المسجلة بالبصمة أو الموارد البشرية',
      dir: 'rtl',
    };

    cardsData['my_absence_days'] = {
      id: 'my_absence_days',
      value: `${formatInt(absenceDays)} يوم`,
      meta:
        leaveDays > 0
          ? `إجازات معتمدة: ${leaveDays} يوم`
          : 'سجل الغياب الشهري',
      subtitle:
        absenceDays === 0
          ? `لا يوجد غياب مسجل في ${currentMonth}`
          : `أيام الغياب المسجلة خلال ${currentMonth}`,
      dir: 'rtl',
    };

    cardsData['ws_my_tasks'] = {
      id: 'ws_my_tasks',
      value: `${formatInt(myPendingDuties + myActiveSpecialTasks)} مهمة`,
      meta: `وظيفية: ${myPendingDuties} · خاصة: ${myActiveSpecialTasks}`,
      subtitle: `من إجمالي ${myTotalDuties + myActiveSpecialTasks} مهمة مسندة إليك`,
      dir: 'rtl',
    };

    cardsData['ws_my_incentives'] = {
      id: 'ws_my_incentives',
      value: `${netIncentives >= 0 ? '+' : ''}${formatMoney(netIncentives, currencyLabel)}`,
      meta: `حوافز: ${formatInt(myBonuses)} · خصومات: ${formatInt(myDeductions)}`,
      subtitle: `ملخص الحوافز والجزاءات لشهر ${currentMonth}`,
      dir: 'ltr',
    };

    // =========================================================================
    // SECTIONS 2..16: FETCH ONLY PERMITTED MODULE METRICS IN PARALLEL
    // =========================================================================
    const needAppointments = allowedSectionSet.has('appointments');
    const needPatientsOrCrm =
      allowedSectionSet.has('patients') || allowedSectionSet.has('crm');
    const needDoctors = allowedSectionSet.has('doctors');
    const needSpecialties = allowedSectionSet.has('specialties');
    const needOffers = allowedSectionSet.has('crm');
    const needInvoicesOrFinanceOrReports =
      allowedSectionSet.has('invoices') ||
      allowedSectionSet.has('finance') ||
      allowedSectionSet.has('reports');
    const needSafes = allowedCardSet.has('inv_safes_balance');
    const needFinanceAssets = allowedCardSet.has('fin_fixed_assets');
    const needInventory =
      allowedSectionSet.has('inventory') || allowedSectionSet.has('ai');
    const needEquipment =
      allowedSectionSet.has('equipment') || allowedSectionSet.has('ai');
    const needGovernment =
      allowedSectionSet.has('government') || allowedSectionSet.has('ai');
    const needHrTeam = allowedSectionSet.has('hr');
    const needSettings = allowedSectionSet.has('settings');

    const [
      todayAppointmentsRows,
      openReceptionTasksRows,
      patientRows,
      doctorRows,
      monthConsultRows,
      specialtyRows,
      serviceRows,
      roomRows,
      offerRows,
      invoiceRows,
      monthPaymentRows,
      safeRows,
      assetRows,
      budgetRows,
      inventoryItemRows,
      poRows,
      eqTicketRows,
      eqDeviceRows,
      govLicenseRows,
      govTaxRows,
      allUsersRows,
      allDeptsRows,
      todayAllAttendanceRows,
      todayAuditRows,
      pendingRetroRows,
    ] = await Promise.all([
      needAppointments
        ? db
            .select({ status: appointments.status, appointmentDate: appointments.appointmentDate })
            .from(appointments)
            .where(gte(appointments.appointmentDate, startOfToday))
        : Promise.resolve([]),
      needAppointments
        ? db
            .select({ status: receptionTasks.status })
            .from(receptionTasks)
        : Promise.resolve([]),
      needPatientsOrCrm
        ? db
            .select({
              loyaltyPoints: patients.loyaltyPoints,
              leadSource: patients.leadSource,
              createdAt: patients.createdAt,
            })
            .from(patients)
        : Promise.resolve([]),
      needDoctors
        ? db.select({ isActive: doctors.isActive }).from(doctors)
        : Promise.resolve([]),
      needDoctors
        ? db
            .select({ id: consultations.id })
            .from(consultations)
            .where(gte(consultations.createdAt, startOfMonth))
        : Promise.resolve([]),
      needSpecialties
        ? db.select({ isActive: specialties.isActive }).from(specialties)
        : Promise.resolve([]),
      needSpecialties
        ? db.select({ isActive: services.isActive }).from(services)
        : Promise.resolve([]),
      needSpecialties
        ? db
            .select({ status: clinicRooms.status, isActive: clinicRooms.isActive })
            .from(clinicRooms)
        : Promise.resolve([]),
      needOffers
        ? db.select({ isActive: packagesOffers.isActive }).from(packagesOffers)
        : Promise.resolve([]),
      needInvoicesOrFinanceOrReports
        ? db
            .select({
              totalAmount: invoices.totalAmount,
              paidAmount: invoices.paidAmount,
              status: invoices.status,
              createdAt: invoices.createdAt,
              invoiceDate: invoices.invoiceDate,
            })
            .from(invoices)
        : Promise.resolve([]),
      needInvoicesOrFinanceOrReports
        ? db
            .select({ amount: payments.amount, paidAt: payments.paidAt })
            .from(payments)
            .where(gte(payments.paidAt, startOfMonth))
        : Promise.resolve([]),
      needSafes
        ? db
            .select({
              currentBalance: safes.currentBalance,
              isLinkedToAccounts: safes.isLinkedToAccounts,
              isActive: safes.isActive,
            })
            .from(safes)
        : Promise.resolve([]),
      needFinanceAssets
        ? db
            .select({ purchaseCost: fixedAssets.purchaseCost, status: fixedAssets.status })
            .from(fixedAssets)
        : Promise.resolve([]),
      needFinanceAssets
        ? db.select({ status: financialBudgets.status }).from(financialBudgets)
        : Promise.resolve([]),
      needInventory
        ? db
            .select({
              mainStockQty: inventoryItems.mainStockQty,
              minStockAlert: inventoryItems.minStockAlert,
              isActive: inventoryItems.isActive,
            })
            .from(inventoryItems)
        : Promise.resolve([]),
      needInventory
        ? db.select({ status: inventoryPurchaseOrders.status }).from(inventoryPurchaseOrders)
        : Promise.resolve([]),
      needEquipment
        ? db.select({ status: equipmentTickets.status }).from(equipmentTickets)
        : Promise.resolve([]),
      needEquipment
        ? db
            .select({ status: equipmentDevices.status, isActive: equipmentDevices.isActive })
            .from(equipmentDevices)
        : Promise.resolve([]),
      needGovernment
        ? db
            .select({ expiryDate: governmentLicenses.expiryDate, status: governmentLicenses.status })
            .from(governmentLicenses)
        : Promise.resolve([]),
      needGovernment
        ? db
            .select({
              status: governmentTaxInsurance.status,
              amount: governmentTaxInsurance.amount,
              paidAmount: governmentTaxInsurance.paidAmount,
            })
            .from(governmentTaxInsurance)
        : Promise.resolve([]),
      needHrTeam
        ? db.select({ isActive: users.isActive }).from(users)
        : Promise.resolve([]),
      needHrTeam
        ? db.select({ id: departments.id }).from(departments)
        : Promise.resolve([]),
      needHrTeam
        ? db
            .select({ status: hrAttendanceRecords.status })
            .from(hrAttendanceRecords)
            .where(eq(hrAttendanceRecords.workDate, todayStr))
        : Promise.resolve([]),
      needSettings
        ? db
            .select({ id: auditLogs.id })
            .from(auditLogs)
            .where(gte(auditLogs.createdAt, startOfToday))
        : Promise.resolve([]),
      needSettings
        ? db
            .select({ id: retroactiveRequests.id })
            .from(retroactiveRequests)
            .where(eq(retroactiveRequests.status, 'PENDING'))
        : Promise.resolve([]),
    ]);

    // Section 2: Appointments
    if (allowedSectionSet.has('appointments')) {
      const todayOnly = todayAppointmentsRows.filter((a) =>
        isSameDay(a.appointmentDate, todayStr)
      );
      const completedToday = todayOnly.filter((a) => a.status === 'COMPLETED').length;
      const waitingNow = todayOnly.filter(
        (a) =>
          a.status === 'WAITING' ||
          a.status === 'CHECKED_IN' ||
          a.status === 'IN_PROGRESS'
      ).length;
      const openRecTasks = openReceptionTasksRows.filter(
        (t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS'
      ).length;

      cardsData['apt_today_total'] = {
        id: 'apt_today_total',
        value: `${formatInt(todayOnly.length)} موعد`,
        meta: `مكتمل: ${completedToday} · قيد المتابعة: ${Math.max(0, todayOnly.length - completedToday)}`,
        subtitle: `جدول الاستقبال ليوم ${todayStr}`,
        dir: 'rtl',
      };

      cardsData['apt_waiting_now'] = {
        id: 'apt_waiting_now',
        value: `${formatInt(waitingNow)} مريض`,
        meta: `من إجمالي ${todayOnly.length} حجز اليوم`,
        subtitle: 'الحالات الموجودة حالياً في الانتظار أو الكشف',
        dir: 'rtl',
      };

      cardsData['apt_reception_tasks'] = {
        id: 'apt_reception_tasks',
        value: `${formatInt(openRecTasks)} مهمة`,
        meta: `إجمالي المهام المسجلة: ${openReceptionTasksRows.length}`,
        subtitle: 'مهام الاستقبال المفتوحة حالياً',
        dir: 'rtl',
      };
    }

    // Section 3: Patients
    if (allowedSectionSet.has('patients')) {
      const newMonthPatients = patientRows.filter((p) =>
        isSameMonth(p.createdAt, currentMonth)
      ).length;
      const totalLoyalty = patientRows.reduce(
        (sum, p) => sum + Number(p.loyaltyPoints || 0),
        0
      );

      cardsData['pat_total_registered'] = {
        id: 'pat_total_registered',
        value: `${formatInt(patientRows.length)} مريض`,
        meta: `+${formatInt(newMonthPatients)} مريض جديد هذا الشهر`,
        subtitle: 'إجمالي الملفات الطبية المسجلة بالمركز',
        dir: 'rtl',
      };

      cardsData['pat_loyalty_points'] = {
        id: 'pat_loyalty_points',
        value: `${formatInt(totalLoyalty)} نقطة`,
        meta: `موزعة على ${formatInt(patientRows.length)} ملف مريض`,
        subtitle: 'رصيد نقاط الولاء الفعال للمرضى',
        dir: 'rtl',
      };
    }

    // Section 4: Doctors
    if (allowedSectionSet.has('doctors')) {
      const activeDoctors = doctorRows.filter((d) => d.isActive !== false).length;
      cardsData['doc_active_count'] = {
        id: 'doc_active_count',
        value: `${formatInt(activeDoctors)} طبيب`,
        meta: `إجمالي السجل: ${formatInt(doctorRows.length)} طبيب`,
        subtitle: 'الأطباء النشطون بالعيادات حالياً',
        dir: 'rtl',
      };

      cardsData['doc_month_consultations'] = {
        id: 'doc_month_consultations',
        value: `${formatInt(monthConsultRows.length)} كشف`,
        meta: `خلال شهر ${currentMonth}`,
        subtitle: 'جلسات الكشف السريري المسجلة في EMR',
        dir: 'rtl',
      };
    }

    // Section 5: Specialties & Services
    if (allowedSectionSet.has('specialties')) {
      const activeSpec = specialtyRows.filter((s) => s.isActive !== false).length;
      const activeServ = serviceRows.filter((s) => s.isActive !== false).length;
      const activeRooms = roomRows.filter((r) => r.isActive !== false);
      const availRooms = activeRooms.filter((r) => r.status === 'AVAILABLE').length;

      cardsData['spec_active_services'] = {
        id: 'spec_active_services',
        value: `${formatInt(activeServ)} خدمة`,
        meta: `في ${formatInt(activeSpec)} تخصص طبي نشط`,
        subtitle: 'الخدمات والتخصصات المفعلة بالمركز',
        dir: 'rtl',
      };

      cardsData['spec_rooms_available'] = {
        id: 'spec_rooms_available',
        value: `${formatInt(availRooms)} / ${formatInt(activeRooms.length)}`,
        meta: 'غرف متاحة من الإجمالي',
        subtitle: 'حالة أدوار وغرف العيادات الحالية',
        dir: 'ltr',
      };
    }

    // Section 6: CRM & Marketing
    if (allowedSectionSet.has('crm')) {
      const monthPats = patientRows.filter((p) =>
        isSameMonth(p.createdAt, currentMonth)
      );
      const sourceCounts = new Map<string, number>();
      for (const p of monthPats) {
        const src = getLeadSourceLabel(p.leadSource);
        sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
      }
      let topSource = 'لا يوجد مصدر مسجل';
      let topCount = 0;
      for (const [src, cnt] of sourceCounts.entries()) {
        if (cnt > topCount) {
          topSource = src;
          topCount = cnt;
        }
      }
      const activeOffers = offerRows.filter((o) => o.isActive !== false).length;

      cardsData['crm_new_patients_month'] = {
        id: 'crm_new_patients_month',
        value: `${formatInt(monthPats.length)} مريض`,
        meta: topCount > 0 ? `أبرز مصدر: ${topSource} (${topCount})` : undefined,
        subtitle: `استقطاب المرضى الجدد في ${currentMonth}`,
        dir: 'rtl',
      };

      cardsData['crm_active_offers'] = {
        id: 'crm_active_offers',
        value: `${formatInt(activeOffers)} عرض`,
        meta: `إجمالي الباقات والعروض: ${offerRows.length}`,
        subtitle: 'الباقات والعروض التسويقية الفعالة',
        dir: 'rtl',
      };
    }

    // Section 7 & 8: Invoices & Finance (Financial totals permission enforced)
    const todayRevenue = monthPaymentRows
      .filter((p) => isSameDay(p.paidAt, todayStr))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const monthRevenue = monthPaymentRows.reduce(
      (sum, p) => sum + Number(p.amount || 0),
      0
    );
    const monthExpensesTotal = monthExpensesRows.reduce(
      (sum, e) => sum + Number(e.amount || 0),
      0
    );

    if (allowedCardSet.has('inv_today_revenue')) {
      const todayPayCount = monthPaymentRows.filter((p) =>
        isSameDay(p.paidAt, todayStr)
      ).length;
      cardsData['inv_today_revenue'] = {
        id: 'inv_today_revenue',
        value: formatMoney(todayRevenue, currencyLabel),
        meta: `${formatInt(todayPayCount)} عملية تحصيل اليوم`,
        subtitle: `تحصيلات اليوم (${todayStr})`,
        dir: 'ltr',
      };
    }

    if (allowedCardSet.has('inv_receivables_total')) {
      let receivablesTotal = 0;
      let unpaidCount = 0;
      for (const inv of invoiceRows) {
        if (inv.status === 'CANCELLED') continue;
        const rem = Math.max(
          0,
          Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0)
        );
        if (rem > 0.01) {
          receivablesTotal += rem;
          unpaidCount += 1;
        }
      }
      cardsData['inv_receivables_total'] = {
        id: 'inv_receivables_total',
        value: formatMoney(receivablesTotal, currencyLabel),
        meta: `${formatInt(unpaidCount)} فاتورة غير مسددة بالكامل`,
        subtitle: 'إجمالي المديونيات المتبقية على الفواتير',
        dir: 'ltr',
      };
    }

    if (allowedCardSet.has('inv_month_expenses')) {
      const todayExpensesCount = monthExpensesRows.filter((e) =>
        isSameDay(e.expenseDate || e.createdAt, todayStr)
      ).length;
      cardsData['inv_month_expenses'] = {
        id: 'inv_month_expenses',
        value: formatMoney(monthExpensesTotal, currencyLabel),
        meta: `${formatInt(monthExpensesRows.length)} سند هذا الشهر (${formatInt(todayExpensesCount)} اليوم)`,
        subtitle: `إجمالي المصروفات المسجلة في ${currentMonth}`,
        dir: 'ltr',
      };
    }

    if (allowedCardSet.has('inv_safes_balance')) {
      const activeLinkedSafes = safeRows.filter(
        (s) => s.isActive !== false && s.isLinkedToAccounts !== false
      );
      const totalSafes = activeLinkedSafes.reduce(
        (sum, s) => sum + Number(s.currentBalance || 0),
        0
      );
      cardsData['inv_safes_balance'] = {
        id: 'inv_safes_balance',
        value: formatMoney(totalSafes, currencyLabel),
        meta: `في ${formatInt(activeLinkedSafes.length)} خزينة نشطة`,
        subtitle: 'إجمالي السيولة المتاحة بالخزائن',
        dir: 'ltr',
      };
    }

    if (allowedCardSet.has('fin_month_net')) {
      const netFlow = monthRevenue - monthExpensesTotal;
      cardsData['fin_month_net'] = {
        id: 'fin_month_net',
        value: `${netFlow >= 0 ? '+' : ''}${formatMoney(netFlow, currencyLabel)}`,
        meta: `تحصيل: ${formatInt(monthRevenue)} · مصروف: ${formatInt(monthExpensesTotal)}`,
        subtitle: `صافي التدفق النقدي لشهر ${currentMonth}`,
        dir: 'ltr',
      };
    }

    if (allowedCardSet.has('fin_fixed_assets')) {
      const activeAssets = assetRows.filter((a) => a.status !== 'DISPOSED');
      const totalAssetsVal = activeAssets.reduce(
        (sum, a) => sum + Number(a.purchaseCost || 0),
        0
      );
      const activeBudgets = budgetRows.filter((b) => b.status === 'ACTIVE').length;
      cardsData['fin_fixed_assets'] = {
        id: 'fin_fixed_assets',
        value: formatMoney(totalAssetsVal, currencyLabel),
        meta: `${formatInt(activeAssets.length)} أصل ثابت · ${formatInt(activeBudgets)} ميزانية نشطة`,
        subtitle: 'إجمالي الأصول الثابتة والميزانيات',
        dir: 'ltr',
      };
    }

    // Section 9: Inventory
    const lowStockCount = inventoryItemRows.filter(
      (it) =>
        it.isActive !== false &&
        Number(it.mainStockQty || 0) <= Number(it.minStockAlert || 0)
    ).length;
    const pendingPoCount = poRows.filter(
      (po) => po.status === 'PENDING' || po.status === 'APPROVED' || po.status === 'ORDERED'
    ).length;

    if (allowedSectionSet.has('inventory')) {
      cardsData['inv_low_stock'] = {
        id: 'inv_low_stock',
        value: `${formatInt(lowStockCount)} صنف`,
        meta: `من إجمالي ${formatInt(inventoryItemRows.length)} صنف مسجل`,
        subtitle: 'أصناف وصلت للحد الأدنى أو نفدت بالمخزن',
        dir: 'rtl',
      };

      cardsData['inv_pending_po'] = {
        id: 'inv_pending_po',
        value: `${formatInt(pendingPoCount)} طلب`,
        meta: `إجمالي طلبات الشراء: ${formatInt(poRows.length)}`,
        subtitle: 'طلبات شراء بانتظار الاعتماد أو التوريد',
        dir: 'rtl',
      };
    }

    // Section 10: Equipment
    const openTicketsCount = eqTicketRows.filter(
      (t) =>
        t.status === 'OPEN' ||
        t.status === 'IN_PROGRESS' ||
        t.status === 'WAITING_PARTS'
    ).length;
    const activeDevicesCount = eqDeviceRows.filter(
      (d) => d.isActive !== false && d.status !== 'RETIRED'
    ).length;
    const inMaintCount = eqDeviceRows.filter(
      (d) => d.status === 'MAINTENANCE' || d.status === 'OUT_OF_SERVICE'
    ).length;

    if (allowedSectionSet.has('equipment')) {
      cardsData['eq_open_tickets'] = {
        id: 'eq_open_tickets',
        value: `${formatInt(openTicketsCount)} بلاغ`,
        meta: inMaintCount > 0 ? `${inMaintCount} جهاز في الصيانة حالياً` : 'جميع البلاغات تحت المتابعة',
        subtitle: 'بلاغات أعطال الأجهزة الطبية المفتوحة',
        dir: 'rtl',
      };

      cardsData['eq_active_devices'] = {
        id: 'eq_active_devices',
        value: `${formatInt(activeDevicesCount)} جهاز`,
        meta: `قيد الصيانة/متوقف: ${formatInt(inMaintCount)}`,
        subtitle: 'الأجهزة الطبية المسجلة بالمركز',
        dir: 'rtl',
      };
    }

    // Section 11: Government
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expiringLicensesCount = govLicenseRows.filter((lic) => {
      if (lic.status === 'EXPIRED') return true;
      if (!lic.expiryDate) return false;
      return new Date(lic.expiryDate) <= in30Days;
    }).length;
    const pendingGovObligations = govTaxRows.filter(
      (g) => g.status === 'PENDING' || g.status === 'PARTIAL' || g.status === 'OVERDUE'
    );
    const pendingGovAmount = pendingGovObligations.reduce(
      (sum, g) => sum + Math.max(0, Number(g.amount || 0) - Number(g.paidAmount || 0)),
      0
    );

    if (allowedSectionSet.has('government')) {
      cardsData['gov_expiring_licenses'] = {
        id: 'gov_expiring_licenses',
        value: `${formatInt(expiringLicensesCount)} ترخيص`,
        meta: `إجمالي التراخيص المسجلة: ${formatInt(govLicenseRows.length)}`,
        subtitle: 'تراخيص منتهية أو تنتهي خلال 30 يوماً',
        dir: 'rtl',
      };

      cardsData['gov_pending_obligations'] = {
        id: 'gov_pending_obligations',
        value: `${formatInt(pendingGovObligations.length)} التزام`,
        meta:
          pendingGovAmount > 0
            ? `متبقي: ${formatMoney(pendingGovAmount, currencyLabel)}`
            : 'لا توجد مستحقات معلقة',
        subtitle: 'سجلات الضرائب والتأمينات بانتظار السداد',
        dir: 'rtl',
      };
    }

    // Section 12: HR Team
    if (allowedSectionSet.has('hr')) {
      const activeStaff = allUsersRows.filter((u) => u.isActive !== false).length;
      const presentToday = todayAllAttendanceRows.filter((r) => {
        const st = (r.status || '').toUpperCase();
        return st === 'PRESENT' || st === 'LATE' || st === 'INCOMPLETE';
      }).length;

      cardsData['hr_today_attendance'] = {
        id: 'hr_today_attendance',
        value: `${formatInt(presentToday)} / ${formatInt(activeStaff)}`,
        meta:
          activeStaff > 0
            ? `نسبة الحضور: ${Math.round((presentToday / activeStaff) * 100)}%`
            : undefined,
        subtitle: `حضور فريق العمل ليوم ${todayStr}`,
        dir: 'ltr',
      };

      cardsData['hr_active_staff'] = {
        id: 'hr_active_staff',
        value: `${formatInt(activeStaff)} موظف`,
        meta: `موزعون على ${formatInt(allDeptsRows.length)} قسم`,
        subtitle: 'إجمالي الموظفين النشطين بالنظام',
        dir: 'rtl',
      };
    }

    // Section 13: AI Copilot
    if (allowedSectionSet.has('ai')) {
      const totalAlerts = lowStockCount + openTicketsCount + expiringLicensesCount;
      cardsData['ai_smart_alerts'] = {
        id: 'ai_smart_alerts',
        value: `${formatInt(totalAlerts)} تنبيه`,
        meta: `نواقص: ${lowStockCount} · أعطال: ${openTicketsCount} · تراخيص: ${expiringLicensesCount}`,
        subtitle: 'ملخص المؤشرات التشغيلية التي تستدعي الانتباه',
        dir: 'rtl',
      };

      cardsData['ai_tools_ready'] = {
        id: 'ai_tools_ready',
        value: '4 أدوات ذكية',
        meta: 'المحلل المالي · المسعر · التسويق · الطبيب',
        subtitle: 'وصول سريع لمنظومة المساعد الذكي',
        dir: 'rtl',
      };
    }

    // Section 14: Management
    if (allowedSectionSet.has('management')) {
      const announcements = sanitizeAnnouncements(templates.centerAnnouncements);
      const pendingAllDailyTasks = allDailyTasksRows.filter(
        (t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS'
      ).length;

      cardsData['mgmt_announcements'] = {
        id: 'mgmt_announcements',
        value: `${formatInt(announcements.length)} تعميم`,
        meta: announcements[0]?.title
          ? `الأحدث: ${announcements[0].title.slice(0, 32)}`
          : 'لا توجد تعميمات حالياً',
        subtitle: 'التعميمات والقرارات الإدارية الصادرة',
        dir: 'rtl',
      };

      cardsData['mgmt_pending_tasks'] = {
        id: 'mgmt_pending_tasks',
        value: `${formatInt(pendingAllDailyTasks)} مهمة`,
        meta: `إجمالي المهام المسجلة: ${formatInt(allDailyTasksRows.length)}`,
        subtitle: 'المهام الإدارية الجارية على مستوى المركز',
        dir: 'rtl',
      };
    }

    // Section 15: Reports
    if (allowedSectionSet.has('reports')) {
      const monthInvoices = invoiceRows.filter(
        (inv) =>
          inv.status !== 'CANCELLED' &&
          isSameMonth(inv.invoiceDate || inv.createdAt, currentMonth)
      );
      const paidMonthInvoices = monthInvoices.filter(
        (inv) => Number(inv.paidAmount || 0) >= Number(inv.totalAmount || 0) - 0.01
      ).length;

      cardsData['rep_month_invoices'] = {
        id: 'rep_month_invoices',
        value: `${formatInt(monthInvoices.length)} فاتورة`,
        meta:
          monthInvoices.length > 0
            ? `مسددة بالكامل: ${Math.round((paidMonthInvoices / monthInvoices.length) * 100)}%`
            : `شهر ${currentMonth}`,
        subtitle: 'حركة الفواتير والتقارير الشاملة للشهر',
        dir: 'rtl',
      };

      cardsData['rep_whatsapp_daily'] = {
        id: 'rep_whatsapp_daily',
        value: 'جاهز للمشاركة',
        meta: `ملخص يوم ${todayStr}`,
        subtitle: 'توليد وإرسال التقرير اليومي المختصر عبر واتساب',
        dir: 'rtl',
      };
    }

    // Section 16: Settings
    if (allowedSectionSet.has('settings')) {
      cardsData['set_audit_today'] = {
        id: 'set_audit_today',
        value: `${formatInt(todayAuditRows.length)} عملية`,
        meta: `تاريخ اليوم: ${todayStr}`,
        subtitle: 'العمليات والتعديلات المسجلة في سجل التدقيق',
        dir: 'rtl',
      };

      cardsData['set_retro_pending'] = {
        id: 'set_retro_pending',
        value: `${formatInt(pendingRetroRows.length)} طلب`,
        meta:
          pendingRetroRows.length > 0
            ? 'بانتظار مراجعة واعتماد الإدارة'
            : 'لا توجد طلبات معلقة',
        subtitle: 'طلبات الإدخال أو التعديل بأثر رجعي',
        dir: 'rtl',
      };
    }

    // Strict defense-in-depth: only return runtime data for permitted card IDs
    const filteredCardsData: Record<string, WorkspaceCardRuntimeData> = {};
    for (const cardId of allowedCardIds) {
      if (cardsData[cardId]) {
        filteredCardsData[cardId] = cardsData[cardId];
      }
    }

    return NextResponse.json({
      month: currentMonth,
      currency: currencyLabel,
      selectedCardIds,
      allowedSectionIds,
      allowedCardIds,
      sectionCards,
      allowUserSelfCustomization: liveCardsConfig.allowUserSelfCustomization,
      canManageSystemLiveCards: canManageSystemLiveCards(auth.dbUser),
      dashboardHomeCards,
      dashboardHomeWidgets,
      allowedDashboardWidgetIds,
      hasSavedDashboardHome,
      cardsData: filteredCardsData,
    });
  } catch (error) {
    console.error('GET /api/workspace/cards error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بطاقات مساحتي الشخصية' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const scope = typeof body?.scope === 'string' ? body.scope.trim() : 'workspace';

    const [settingsRow] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    const liveCardsConfig = extractLiveCardsConfigFromTemplates(
      settingsRow?.printTemplates
    );

    const { allowedCardIds } = resolveAllowedCardIdsForUser(
      auth.dbUser.role,
      auth.dbUser.permissions,
      liveCardsConfig.disabledCardIds
    );
    const allowedSet = new Set(allowedCardIds);
    const prevWidgets = extractUserWidgets(auth.dbUser.dashboardWidgets);

    if (scope === 'dashboard') {
      if (
        auth.dbUser.role !== 'SUPER_ADMIN' &&
        !canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'dashboard')
      ) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية الوصول إلى لوحة التحكم' },
          { status: 403 }
        );
      }

      const allowedDashboardWidgetSet = new Set(
        resolveAllowedDashboardWidgetIds(auth.dbUser.role, auth.dbUser.permissions)
      );

      const nextDashboardCards = Array.isArray(body?.dashboardHomeCards)
        ? sanitizeWorkspaceCardIds(body.dashboardHomeCards, false).filter((id) =>
            allowedSet.has(id)
          )
        : Array.isArray(prevWidgets.dashboardHomeCards)
          ? sanitizeWorkspaceCardIds(prevWidgets.dashboardHomeCards, false).filter((id) =>
              allowedSet.has(id)
            )
          : [];

      const nextDashboardWidgets = Array.isArray(body?.dashboardHomeWidgets)
        ? sanitizeDashboardWidgetIds(body.dashboardHomeWidgets).filter((id) =>
            allowedDashboardWidgetSet.has(id)
          )
        : Array.isArray(prevWidgets.dashboardHomeWidgets)
          ? sanitizeDashboardWidgetIds(prevWidgets.dashboardHomeWidgets).filter((id) =>
              allowedDashboardWidgetSet.has(id)
            )
          : [];

      const nextWidgets = {
        ...prevWidgets,
        dashboardHomeCards: nextDashboardCards,
        dashboardHomeWidgets: nextDashboardWidgets,
      };

      await db
        .update(users)
        .set({
          dashboardWidgets: nextWidgets,
          updatedAt: new Date(),
        })
        .where(eq(users.id, auth.dbUser.id));

      return NextResponse.json({
        success: true,
        dashboardHomeCards: nextDashboardCards,
        dashboardHomeWidgets: nextDashboardWidgets,
      });
    }

    if (
      !liveCardsConfig.allowUserSelfCustomization &&
      !canManageSystemLiveCards(auth.dbUser)
    ) {
      return NextResponse.json(
        { error: 'تخصيص البطاقات الحية يتم إدارته مركزياً من قِبل مدير النظام' },
        { status: 403 }
      );
    }

    if (!Array.isArray(body?.cardIds)) {
      return NextResponse.json(
        { error: 'يرجى إرسال قائمة صالحة من معرفات البطاقات' },
        { status: 400 }
      );
    }

    const sanitized = sanitizeWorkspaceCardIds(body.cardIds, false).filter((id) =>
      allowedSet.has(id)
    );

    const nextWidgets = {
      ...prevWidgets,
      workspaceCards: sanitized,
    };

    await db
      .update(users)
      .set({
        dashboardWidgets: nextWidgets,
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    return NextResponse.json({
      success: true,
      selectedCardIds: sanitized,
    });
  } catch (error) {
    console.error('PUT /api/workspace/cards error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ تخصيص البطاقات' },
      { status: 500 }
    );
  }
}
