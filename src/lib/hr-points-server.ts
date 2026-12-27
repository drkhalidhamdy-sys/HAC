import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  hrIncentives,
  hrPointTransactions,
  users,
} from '@/db/schema.ts';
import {
  getCurrentYearMonth,
  getPointsBonusMarker,
  roundPoints,
  sanitizeHrPointsConfig,
  type EmployeeMonthlyPointsRow,
  type HrPointsConfig,
  type HrPointSourceType,
  type HrPointTransactionItem,
} from '@/lib/hr-points';

export async function loadHrPointsConfig(): Promise<HrPointsConfig> {
  try {
    const [row] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === 'object' &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    return sanitizeHrPointsConfig(templates.hrPointsConfig);
  } catch (error) {
    console.error('loadHrPointsConfig error:', error);
    return sanitizeHrPointsConfig(null);
  }
}

export async function saveHrPointsConfig(
  nextConfig: HrPointsConfig
): Promise<HrPointsConfig> {
  const clean = sanitizeHrPointsConfig(nextConfig);
  const [row] = await db
    .select()
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const existingTemplates =
    row?.printTemplates &&
    typeof row.printTemplates === 'object' &&
    !Array.isArray(row.printTemplates)
      ? (row.printTemplates as Record<string, unknown>)
      : {};

  const nextTemplates = {
    ...existingTemplates,
    hrPointsConfig: clean,
  };

  if (row) {
    await db
      .update(centerSettings)
      .set({ printTemplates: nextTemplates, updatedAt: new Date() })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: 'المركز الطبي المتكامل',
      printTemplates: nextTemplates,
    });
  }

  return clean;
}

export async function syncPointTransaction(params: {
  employeeId: string;
  sourceType: HrPointSourceType;
  sourceKey: string;
  title: string;
  points: number;
  month?: string;
  notes?: string | null;
  createdById?: string | null;
  forceEvenIfDisabled?: boolean;
}) {
  try {
    const config = await loadHrPointsConfig();
    if (!config.enabled && !params.forceEvenIfDisabled) return null;

    const cleanPoints = roundPoints(params.points);
    const month =
      params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
        ? params.month
        : getCurrentYearMonth();

    const [existing] = await db
      .select()
      .from(hrPointTransactions)
      .where(eq(hrPointTransactions.sourceKey, params.sourceKey))
      .limit(1);

    if (cleanPoints === 0) {
      if (existing) {
        await db
          .delete(hrPointTransactions)
          .where(eq(hrPointTransactions.id, existing.id));
      }
      return null;
    }

    if (existing) {
      const [updated] = await db
        .update(hrPointTransactions)
        .set({
          employeeId: params.employeeId,
          title: params.title.slice(0, 220),
          points: cleanPoints,
          pointValueSnapshot: config.pointValueEgp,
          month,
          notes: params.notes ? params.notes.slice(0, 500) : null,
        })
        .where(eq(hrPointTransactions.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(hrPointTransactions)
      .values({
        employeeId: params.employeeId,
        sourceType: params.sourceType,
        sourceKey: params.sourceKey,
        title: params.title.slice(0, 220),
        points: cleanPoints,
        pointValueSnapshot: config.pointValueEgp,
        month,
        notes: params.notes ? params.notes.slice(0, 500) : null,
        createdById: params.createdById || null,
      })
      .returning();

    return created;
  } catch (error) {
    console.error('syncPointTransaction error:', error);
    return null;
  }
}

export async function removePointTransactionByKey(sourceKey: string) {
  try {
    await db
      .delete(hrPointTransactions)
      .where(eq(hrPointTransactions.sourceKey, sourceKey));
  } catch (error) {
    console.error('removePointTransactionByKey error:', error);
  }
}

export async function awardInvoicePointsIfEligible(params: {
  invoiceId: string;
  invoiceNumber: string;
  employeeId?: string | null;
  status: string;
  createdAt?: Date | null;
  createdById?: string | null;
}) {
  if (!params.employeeId) return null;
  const config = await loadHrPointsConfig();
  if (!config.enabled || config.invoicePoints <= 0) return null;
  if (params.status === 'CANCELLED') return null;
  if (config.excludeRefundedInvoices && params.status === 'REFUNDED') return null;
  if (config.invoiceOnlyPaid && params.status !== 'PAID') return null;

  const month = getCurrentYearMonth(params.createdAt || new Date());
  return syncPointTransaction({
    employeeId: params.employeeId,
    sourceType: 'INVOICE',
    sourceKey: `invoice:${params.invoiceId}`,
    title: `تسجيل فاتورة رقم ${params.invoiceNumber}`,
    points: config.invoicePoints,
    month,
    notes: `حالة الفاتورة: ${params.status}`,
    createdById: params.createdById || params.employeeId,
  });
}

export async function revokeInvoicePointsOnRefund(params: {
  invoiceId: string;
  invoiceNumber: string;
  employeeId?: string | null;
  approvedById?: string | null;
  reason?: string;
}) {
  try {
    const config = await loadHrPointsConfig();
    if (!config.excludeRefundedInvoices) return;

    const sourceKey = `invoice:${params.invoiceId}`;
    const [existing] = await db
      .select()
      .from(hrPointTransactions)
      .where(eq(hrPointTransactions.sourceKey, sourceKey))
      .limit(1);

    if (!existing) return;

    const currentMonth = getCurrentYearMonth();
    if (existing.month === currentMonth) {
      await db
        .delete(hrPointTransactions)
        .where(eq(hrPointTransactions.id, existing.id));
      return;
    }

    await syncPointTransaction({
      employeeId: existing.employeeId,
      sourceType: 'INVOICE_REFUND',
      sourceKey: `invoice_refund:${params.invoiceId}`,
      title: `خصم نقاط مرتجع فاتورة ${params.invoiceNumber}`,
      points: -Math.abs(Number(existing.points || 0)),
      month: currentMonth,
      notes: params.reason || 'مرتجع فاتورة',
      createdById: params.approvedById || null,
      forceEvenIfDisabled: true,
    });
  } catch (error) {
    console.error('revokeInvoicePointsOnRefund error:', error);
  }
}

export async function awardAppointmentPointsIfEligible(params: {
  appointmentId: string;
  employeeId?: string | null;
  patientName?: string | null;
  timeSlot?: string | null;
  createdAt?: Date | null;
  createdById?: string | null;
}) {
  if (!params.employeeId || !params.appointmentId) return null;
  const config = await loadHrPointsConfig();
  if (!config.enabled || config.appointmentPoints <= 0) return null;

  const month = getCurrentYearMonth(params.createdAt || new Date());
  const cleanPatient = (params.patientName || '').trim();
  const title = cleanPatient
    ? `تسجيل حجز موعد جديد — ${cleanPatient}`
    : 'تسجيل حجز موعد جديد';
  const notes = params.timeSlot
    ? `وقت الموعد: ${params.timeSlot}`
    : 'مكافأة تسجيل حجز موعد جديد';

  return syncPointTransaction({
    employeeId: params.employeeId,
    sourceType: 'APPOINTMENT',
    sourceKey: `appointment:${params.appointmentId}`,
    title,
    points: config.appointmentPoints,
    month,
    notes,
    createdById: params.createdById || params.employeeId,
  });
}

export async function awardManagerConfirmationPointsIfEligible(params: {
  sourceKey: string;
  managerId?: string | null;
  taskTitle?: string | null;
  employeeName?: string | null;
  month?: string;
  createdById?: string | null;
}) {
  if (!params.managerId || !params.sourceKey) return null;
  const config = await loadHrPointsConfig();
  if (!config.enabled || config.managerConfirmationPoints <= 0) return null;

  const cleanTitle = (params.taskTitle || '').trim();
  const cleanEmployee = (params.employeeName || '').trim();
  const title = cleanTitle
    ? `تأكيد تنفيذ مهمة: ${cleanTitle}`
    : 'تأكيد تنفيذ مهمة (المدير المباشر)';
  const notes = cleanEmployee
    ? `لصالح المدير المباشر · تنفيذ الموظف: ${cleanEmployee}`
    : 'مكافأة تأكيد تنفيذ مهمة لصالح المدير المباشر';

  return syncPointTransaction({
    employeeId: params.managerId,
    sourceType: 'MANAGER_CONFIRMATION',
    sourceKey: params.sourceKey,
    title,
    points: config.managerConfirmationPoints,
    month: params.month || getCurrentYearMonth(),
    notes,
    createdById: params.createdById || params.managerId,
  });
}

export async function loadHrPointsDashboardData(monthInput?: string): Promise<{
  config: HrPointsConfig;
  month: string;
  summary: EmployeeMonthlyPointsRow[];
  transactions: HrPointTransactionItem[];
}> {
  const month =
    monthInput && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthInput)
      ? monthInput
      : getCurrentYearMonth();

  const [config, userRows, txRows, monthIncentives] = await Promise.all([
    loadHrPointsConfig(),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(asc(users.fullName)),
    db
      .select()
      .from(hrPointTransactions)
      .where(eq(hrPointTransactions.month, month))
      .orderBy(desc(hrPointTransactions.createdAt)),
    db
      .select()
      .from(hrIncentives)
      .where(and(eq(hrIncentives.month, month), eq(hrIncentives.type, 'BONUS'))),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const marker = getPointsBonusMarker(month);

  const postedMap = new Map<
    string,
    { id: string; amount: number; status: string }
  >();
  for (const inc of monthIncentives) {
    if (inc.notes && inc.notes.includes(marker)) {
      postedMap.set(inc.employeeId, {
        id: inc.id,
        amount: Number(inc.amount || 0),
        status: inc.status,
      });
    }
  }

  const bucketMap = new Map<string, EmployeeMonthlyPointsRow>();

  for (const u of userRows) {
    if (!u.isActive) continue;
    const posted = postedMap.get(u.id);
    bucketMap.set(u.id, {
      employeeId: u.id,
      employeeName: u.fullName,
      employeeDepartment: u.department || 'غير محدد',
      employeeJobTitle: u.jobTitle || '',
      jobDutyPoints: 0,
      dailyTaskPoints: 0,
      invoicePoints: 0,
      appointmentPoints: 0,
      managerConfirmationPoints: 0,
      manualPoints: 0,
      totalPoints: 0,
      estimatedAmountEgp: 0,
      transactionsCount: 0,
      postedIncentiveId: posted?.id || null,
      postedIncentiveAmount: posted?.amount || 0,
      postedIncentiveStatus: posted?.status || null,
    });
  }

  const transactions: HrPointTransactionItem[] = [];

  for (const tx of txRows) {
    const emp = userMap.get(tx.employeeId);
    const creator = tx.createdById ? userMap.get(tx.createdById) : null;
    const pts = roundPoints(Number(tx.points || 0));

    if (!bucketMap.has(tx.employeeId)) {
      const posted = postedMap.get(tx.employeeId);
      bucketMap.set(tx.employeeId, {
        employeeId: tx.employeeId,
        employeeName: emp?.fullName || 'موظف',
        employeeDepartment: emp?.department || 'غير محدد',
        employeeJobTitle: emp?.jobTitle || '',
        jobDutyPoints: 0,
        dailyTaskPoints: 0,
        invoicePoints: 0,
        appointmentPoints: 0,
        managerConfirmationPoints: 0,
        manualPoints: 0,
        totalPoints: 0,
        estimatedAmountEgp: 0,
        transactionsCount: 0,
        postedIncentiveId: posted?.id || null,
        postedIncentiveAmount: posted?.amount || 0,
        postedIncentiveStatus: posted?.status || null,
      });
    }

    const row = bucketMap.get(tx.employeeId)!;
    if (tx.sourceType === 'JOB_DUTY') {
      row.jobDutyPoints = roundPoints(row.jobDutyPoints + pts);
    } else if (tx.sourceType === 'DAILY_TASK') {
      row.dailyTaskPoints = roundPoints(row.dailyTaskPoints + pts);
    } else if (
      tx.sourceType === 'INVOICE' ||
      tx.sourceType === 'INVOICE_REFUND'
    ) {
      row.invoicePoints = roundPoints(row.invoicePoints + pts);
    } else if (tx.sourceType === 'APPOINTMENT') {
      row.appointmentPoints = roundPoints(row.appointmentPoints + pts);
    } else if (tx.sourceType === 'MANAGER_CONFIRMATION') {
      row.managerConfirmationPoints = roundPoints(
        row.managerConfirmationPoints + pts
      );
    } else {
      row.manualPoints = roundPoints(row.manualPoints + pts);
    }
    row.totalPoints = roundPoints(row.totalPoints + pts);
    row.transactionsCount += 1;

    transactions.push({
      id: tx.id,
      employeeId: tx.employeeId,
      employeeName: emp?.fullName || 'موظف',
      employeeDepartment: emp?.department || 'غير محدد',
      sourceType: (tx.sourceType as HrPointSourceType) || 'MANUAL',
      sourceKey: tx.sourceKey,
      title: tx.title,
      points: pts,
      pointValueSnapshot: Number(tx.pointValueSnapshot || config.pointValueEgp),
      month: tx.month,
      notes: tx.notes || '',
      createdByName: creator?.fullName || '',
      createdAt: tx.createdAt ? tx.createdAt.toISOString() : '',
    });
  }

  const summary = Array.from(bucketMap.values())
    .map((row) => ({
      ...row,
      estimatedAmountEgp: Math.max(
        0,
        roundPoints(row.totalPoints * config.pointValueEgp)
      ),
    }))
    .sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return a.employeeName.localeCompare(b.employeeName, 'ar');
    });

  return { config, month, summary, transactions };
}

export async function loadEmployeePointsByPeriodMap(): Promise<{
  pointValueEgp: number;
  byEmployeePeriod: Record<
    string,
    {
      totalPoints: number;
      jobDutyPoints: number;
      dailyTaskPoints: number;
      invoicePoints: number;
      appointmentPoints: number;
      managerConfirmationPoints: number;
      estimatedAmountEgp: number;
    }
  >;
}> {
  const [config, rows] = await Promise.all([
    loadHrPointsConfig(),
    db.select().from(hrPointTransactions),
  ]);

  const map: Record<
    string,
    {
      totalPoints: number;
      jobDutyPoints: number;
      dailyTaskPoints: number;
      invoicePoints: number;
      appointmentPoints: number;
      managerConfirmationPoints: number;
      estimatedAmountEgp: number;
    }
  > = {};

  for (const r of rows) {
    const key = `${r.employeeId}::${r.month}`;
    if (!map[key]) {
      map[key] = {
        totalPoints: 0,
        jobDutyPoints: 0,
        dailyTaskPoints: 0,
        invoicePoints: 0,
        appointmentPoints: 0,
        managerConfirmationPoints: 0,
        estimatedAmountEgp: 0,
      };
    }
    const pts = Number(r.points || 0);
    map[key].totalPoints = roundPoints(map[key].totalPoints + pts);
    if (r.sourceType === 'JOB_DUTY') {
      map[key].jobDutyPoints = roundPoints(map[key].jobDutyPoints + pts);
    } else if (r.sourceType === 'DAILY_TASK') {
      map[key].dailyTaskPoints = roundPoints(map[key].dailyTaskPoints + pts);
    } else if (
      r.sourceType === 'INVOICE' ||
      r.sourceType === 'INVOICE_REFUND'
    ) {
      map[key].invoicePoints = roundPoints(map[key].invoicePoints + pts);
    } else if (r.sourceType === 'APPOINTMENT') {
      map[key].appointmentPoints = roundPoints(map[key].appointmentPoints + pts);
    } else if (r.sourceType === 'MANAGER_CONFIRMATION') {
      map[key].managerConfirmationPoints = roundPoints(
        map[key].managerConfirmationPoints + pts
      );
    }
    map[key].estimatedAmountEgp = Math.max(
      0,
      roundPoints(map[key].totalPoints * config.pointValueEgp)
    );
  }

  return { pointValueEgp: config.pointValueEgp, byEmployeePeriod: map };
}
