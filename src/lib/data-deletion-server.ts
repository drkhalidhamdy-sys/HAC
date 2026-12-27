import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  type SQL,
} from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { db } from '@/db/index.ts';
import {
  appointments,
  auditLogs,
  biometricPunchLogs,
  consultations,
  deletedLogs,
  departments,
  doctorLedgers,
  doctors,
  equipmentContracts,
  equipmentDevices,
  equipmentMaintenanceSchedules,
  equipmentRentals,
  equipmentTickets,
  equipmentVendors,
  equipmentWarranties,
  expenses,
  financialBudgets,
  fixedAssets,
  governmentCivilDefense,
  governmentLicenses,
  governmentMedicalWaste,
  governmentSignagePermits,
  governmentTaxFileProfile,
  governmentTaxFilings,
  governmentTaxInsurance,
  hrAttendanceRecords,
  hrDailyTasks,
  hrDepartmentSchedules,
  hrIncentives,
  hrPerformanceMetrics,
  hrPointTransactions,
  hrTrainings,
  inventoryCustody,
  inventoryDoctorDisbursements,
  inventoryInvoices,
  inventoryItems,
  inventoryMovements,
  inventoryPurchaseOrders,
  inventorySuppliers,
  invoiceItems,
  invoices,
  patientConsents,
  patientLoyaltyTransactions,
  patientMedicalEntries,
  patients,
  payments,
  receptionTasks,
  refunds,
  retroactiveRequests,
  safeClosings,
  safes,
  safeTransactions,
  services,
  shiftClosings,
  specialties,
  users,
} from '@/db/schema.ts';
import {
  type DataDeletionCategoryId,
  type DataDeletionDashboardPayload,
  type DeletionCategorySummary,
} from '@/lib/data-deletion';
import { logAudit, logDeletion } from '@/lib/security';

const YMD_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export interface ParsedDateRange {
  fromDate: string | null;
  toDate: string | null;
  fromObj: Date | null;
  toObj: Date | null;
}

export function parseDateRange(
  fromRaw?: string | null,
  toRaw?: string | null
): { range?: ParsedDateRange; error?: string } {
  const fromStr = (fromRaw || '').trim();
  const toStr = (toRaw || '').trim();

  if (fromStr && !YMD_REGEX.test(fromStr)) {
    return { error: 'صيغة تاريخ البداية غير صالحة (YYYY-MM-DD)' };
  }
  if (toStr && !YMD_REGEX.test(toStr)) {
    return { error: 'صيغة تاريخ النهاية غير صالحة (YYYY-MM-DD)' };
  }
  if (fromStr && toStr && fromStr > toStr) {
    return { error: 'تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية' };
  }

  return {
    range: {
      fromDate: fromStr || null,
      toDate: toStr || null,
      fromObj: fromStr ? new Date(`${fromStr}T00:00:00.000Z`) : null,
      toObj: toStr ? new Date(`${toStr}T23:59:59.999Z`) : null,
    },
  };
}

function dateWhere(
  col: PgColumn,
  range: ParsedDateRange
): SQL<unknown> | undefined {
  const parts: SQL<unknown>[] = [];
  if (range.fromObj) parts.push(gte(col, range.fromObj));
  if (range.toObj) parts.push(lte(col, range.toObj));
  if (parts.length === 0) return undefined;
  return parts.length === 1 ? parts[0] : and(...parts);
}

async function countTable(
  table: any,
  whereClause?: SQL<unknown>
): Promise<number> {
  const query = db.select({ total: count() }).from(table);
  const [row] = whereClause ? await query.where(whereClause) : await query;
  return Number(row?.total ?? 0);
}

export async function loadDataDeletionDashboard(
  fromRaw?: string | null,
  toRaw?: string | null
): Promise<DataDeletionDashboardPayload> {
  const parsed = parseDateRange(fromRaw, toRaw);
  const range: ParsedDateRange = parsed.range || {
    fromDate: null,
    toDate: null,
    fromObj: null,
    toObj: null,
  };

  const [
    invoicesCnt,
    invoiceItemsCnt,
    paymentsCnt,
    refundsCnt,
    expensesCnt,
    safeTxCnt,
    safeClosingsCnt,
    shiftClosingsCnt,
    retroCnt,
    doctorLedgersCnt,
    budgetsCnt,
    fixedAssetsCnt,
    appointmentsCnt,
    consultationsCnt,
    receptionTasksCnt,
    medEntriesCnt,
    consentsCnt,
    loyaltyCnt,
    patientsCnt,
    invMovementsCnt,
    invCustodyCnt,
    invDocDisbCnt,
    invPoCnt,
    invInvoicesCnt,
    invItemsCnt,
    invSuppliersCnt,
    eqTicketsCnt,
    eqMaintCnt,
    eqRentalsCnt,
    eqWarrantiesCnt,
    eqContractsCnt,
    eqDevicesCnt,
    eqVendorsCnt,
    hrPointsCnt,
    hrDailyTasksCnt,
    hrIncentivesCnt,
    hrAttendanceCnt,
    biometricLogsCnt,
    hrPerfCnt,
    hrTrainingsCnt,
    hrSchedulesCnt,
    govLicensesCnt,
    govTaxInsCnt,
    govSignageCnt,
    govCivilCnt,
    govWasteCnt,
    govTaxFilingsCnt,
    govTaxProfileCnt,
    auditLogsCnt,
    // Protected core counts
    usersCnt,
    doctorsCnt,
    specialtiesCnt,
    servicesCnt,
    safesCnt,
    departmentsCnt,
    deletedLogsCnt,
    recentPurgeRows,
  ] = await Promise.all([
    countTable(invoices, dateWhere(invoices.createdAt, range)),
    countTable(invoiceItems),
    countTable(payments, dateWhere(payments.paidAt, range)),
    countTable(refunds, dateWhere(refunds.createdAt, range)),
    countTable(expenses, dateWhere(expenses.expenseDate, range)),
    countTable(safeTransactions, dateWhere(safeTransactions.createdAt, range)),
    countTable(safeClosings, dateWhere(safeClosings.closingDate, range)),
    countTable(shiftClosings, dateWhere(shiftClosings.createdAt, range)),
    countTable(
      retroactiveRequests,
      dateWhere(retroactiveRequests.createdAt, range)
    ),
    countTable(doctorLedgers, dateWhere(doctorLedgers.createdAt, range)),
    countTable(financialBudgets, dateWhere(financialBudgets.createdAt, range)),
    countTable(fixedAssets, dateWhere(fixedAssets.createdAt, range)),
    countTable(appointments, dateWhere(appointments.appointmentDate, range)),
    countTable(consultations, dateWhere(consultations.createdAt, range)),
    countTable(receptionTasks, dateWhere(receptionTasks.createdAt, range)),
    countTable(
      patientMedicalEntries,
      dateWhere(patientMedicalEntries.createdAt, range)
    ),
    countTable(patientConsents, dateWhere(patientConsents.createdAt, range)),
    countTable(
      patientLoyaltyTransactions,
      dateWhere(patientLoyaltyTransactions.createdAt, range)
    ),
    countTable(patients, dateWhere(patients.createdAt, range)),
    countTable(
      inventoryMovements,
      dateWhere(inventoryMovements.createdAt, range)
    ),
    countTable(inventoryCustody, dateWhere(inventoryCustody.issuedAt, range)),
    countTable(
      inventoryDoctorDisbursements,
      dateWhere(inventoryDoctorDisbursements.createdAt, range)
    ),
    countTable(
      inventoryPurchaseOrders,
      dateWhere(inventoryPurchaseOrders.createdAt, range)
    ),
    countTable(
      inventoryInvoices,
      dateWhere(inventoryInvoices.createdAt, range)
    ),
    countTable(inventoryItems),
    countTable(inventorySuppliers),
    countTable(equipmentTickets, dateWhere(equipmentTickets.createdAt, range)),
    countTable(
      equipmentMaintenanceSchedules,
      dateWhere(equipmentMaintenanceSchedules.createdAt, range)
    ),
    countTable(equipmentRentals, dateWhere(equipmentRentals.createdAt, range)),
    countTable(
      equipmentWarranties,
      dateWhere(equipmentWarranties.createdAt, range)
    ),
    countTable(
      equipmentContracts,
      dateWhere(equipmentContracts.createdAt, range)
    ),
    countTable(equipmentDevices),
    countTable(equipmentVendors),
    countTable(
      hrPointTransactions,
      dateWhere(hrPointTransactions.createdAt, range)
    ),
    countTable(hrDailyTasks, dateWhere(hrDailyTasks.createdAt, range)),
    countTable(hrIncentives, dateWhere(hrIncentives.createdAt, range)),
    countTable(
      hrAttendanceRecords,
      dateWhere(hrAttendanceRecords.createdAt, range)
    ),
    countTable(
      biometricPunchLogs,
      dateWhere(biometricPunchLogs.createdAt, range)
    ),
    countTable(
      hrPerformanceMetrics,
      dateWhere(hrPerformanceMetrics.createdAt, range)
    ),
    countTable(hrTrainings, dateWhere(hrTrainings.createdAt, range)),
    countTable(
      hrDepartmentSchedules,
      dateWhere(hrDepartmentSchedules.updatedAt, range)
    ),
    countTable(
      governmentLicenses,
      dateWhere(governmentLicenses.updatedAt, range)
    ),
    countTable(
      governmentTaxInsurance,
      dateWhere(governmentTaxInsurance.createdAt, range)
    ),
    countTable(
      governmentSignagePermits,
      dateWhere(governmentSignagePermits.createdAt, range)
    ),
    countTable(
      governmentCivilDefense,
      dateWhere(governmentCivilDefense.createdAt, range)
    ),
    countTable(
      governmentMedicalWaste,
      dateWhere(governmentMedicalWaste.createdAt, range)
    ),
    countTable(
      governmentTaxFilings,
      dateWhere(governmentTaxFilings.createdAt, range)
    ),
    countTable(
      governmentTaxFileProfile,
      dateWhere(governmentTaxFileProfile.updatedAt, range)
    ),
    countTable(auditLogs, dateWhere(auditLogs.createdAt, range)),
    // Protected core tables
    countTable(users),
    countTable(doctors),
    countTable(specialties),
    countTable(services),
    countTable(safes),
    countTable(departments),
    countTable(deletedLogs),
    db
      .select({
        id: deletedLogs.id,
        deletedAt: deletedLogs.deletedAt,
        reason: deletedLogs.reason,
        snapshot: deletedLogs.snapshot,
        deletedByName: users.fullName,
      })
      .from(deletedLogs)
      .leftJoin(users, eq(deletedLogs.userId, users.id))
      .where(eq(deletedLogs.entity, 'BULK_DATA_DELETION'))
      .orderBy(desc(deletedLogs.deletedAt))
      .limit(10),
  ]);

  // If date-filtered on invoices, approximate invoice items proportionally or show exact count only when unfiltered
  const effectiveInvoiceItemsCnt =
    range.fromObj || range.toObj ? 0 : invoiceItemsCnt;

  const categories: Record<DataDeletionCategoryId, DeletionCategorySummary> = {
    invoices_payments: {
      id: 'invoices_payments',
      count: invoicesCnt + effectiveInvoiceItemsCnt + paymentsCnt + refundsCnt,
      breakdown: [
        { label: 'الفواتير', count: invoicesCnt },
        { label: 'المدفوعات', count: paymentsCnt },
        { label: 'المرتجعات', count: refundsCnt },
        ...(effectiveInvoiceItemsCnt > 0
          ? [{ label: 'بنود الفواتير', count: effectiveInvoiceItemsCnt }]
          : []),
      ],
    },
    expenses: {
      id: 'expenses',
      count: expensesCnt,
      breakdown: [{ label: 'سندات المصروفات', count: expensesCnt }],
    },
    safe_transactions: {
      id: 'safe_transactions',
      count: safeTxCnt + safeClosingsCnt + shiftClosingsCnt + retroCnt,
      breakdown: [
        { label: 'حركات الخزائن', count: safeTxCnt },
        { label: 'إقفالات الخزائن', count: safeClosingsCnt },
        { label: 'إقفالات الورديات', count: shiftClosingsCnt },
        { label: 'طلبات الأثر الرجعي', count: retroCnt },
      ],
    },
    doctor_ledgers: {
      id: 'doctor_ledgers',
      count: doctorLedgersCnt,
      breakdown: [{ label: 'قيود الأطباء', count: doctorLedgersCnt }],
    },
    budgets_assets: {
      id: 'budgets_assets',
      count: budgetsCnt + fixedAssetsCnt,
      breakdown: [
        { label: 'الموازنات', count: budgetsCnt },
        { label: 'الأصول الثابتة', count: fixedAssetsCnt },
      ],
    },
    appointments_consultations: {
      id: 'appointments_consultations',
      count: appointmentsCnt + consultationsCnt + receptionTasksCnt,
      breakdown: [
        { label: 'المواعيد', count: appointmentsCnt },
        { label: 'الكشوفات', count: consultationsCnt },
        { label: 'مهام الاستقبال', count: receptionTasksCnt },
      ],
    },
    patient_medical_records: {
      id: 'patient_medical_records',
      count: medEntriesCnt + consentsCnt + loyaltyCnt,
      breakdown: [
        { label: 'المدخلات الطبية', count: medEntriesCnt },
        { label: 'الإقرارات', count: consentsCnt },
        { label: 'نقاط الولاء', count: loyaltyCnt },
      ],
    },
    patients: {
      id: 'patients',
      count: patientsCnt,
      breakdown: [{ label: 'ملفات المرضى', count: patientsCnt }],
    },
    inventory_transactions: {
      id: 'inventory_transactions',
      count:
        invMovementsCnt +
        invCustodyCnt +
        invDocDisbCnt +
        invPoCnt +
        invInvoicesCnt,
      breakdown: [
        { label: 'حركات المخزن', count: invMovementsCnt },
        { label: 'فواتير المشتريات', count: invInvoicesCnt },
        { label: 'أوامر الشراء', count: invPoCnt },
        { label: 'العُهد', count: invCustodyCnt },
        { label: 'صرفيات الأطباء', count: invDocDisbCnt },
      ],
    },
    inventory_master: {
      id: 'inventory_master',
      count: invItemsCnt + invSuppliersCnt,
      breakdown: [
        { label: 'أصناف المخزن', count: invItemsCnt },
        { label: 'الموردون', count: invSuppliersCnt },
      ],
    },
    equipment_operations: {
      id: 'equipment_operations',
      count:
        eqTicketsCnt +
        eqMaintCnt +
        eqRentalsCnt +
        eqWarrantiesCnt +
        eqContractsCnt,
      breakdown: [
        { label: 'بلاغات الأعطال', count: eqTicketsCnt },
        { label: 'جداول الصيانة', count: eqMaintCnt },
        { label: 'العقود', count: eqContractsCnt },
        { label: 'الضمانات', count: eqWarrantiesCnt },
        { label: 'الإيجارات', count: eqRentalsCnt },
      ],
    },
    equipment_master: {
      id: 'equipment_master',
      count: eqDevicesCnt + eqVendorsCnt,
      breakdown: [
        { label: 'الأجهزة الطبية', count: eqDevicesCnt },
        { label: 'موردو الصيانة', count: eqVendorsCnt },
      ],
    },
    hr_tasks_points: {
      id: 'hr_tasks_points',
      count: hrPointsCnt + hrDailyTasksCnt + hrIncentivesCnt,
      breakdown: [
        { label: 'المهام اليومية', count: hrDailyTasksCnt },
        { label: 'حركات النقاط', count: hrPointsCnt },
        { label: 'الحوافز والجزاءات', count: hrIncentivesCnt },
      ],
    },
    hr_attendance_biometric: {
      id: 'hr_attendance_biometric',
      count: hrAttendanceCnt + biometricLogsCnt,
      breakdown: [
        { label: 'سجلات الحضور', count: hrAttendanceCnt },
        { label: 'حركات البصمة', count: biometricLogsCnt },
      ],
    },
    hr_evaluations_training: {
      id: 'hr_evaluations_training',
      count: hrPerfCnt + hrTrainingsCnt + hrSchedulesCnt,
      breakdown: [
        { label: 'تقييمات الأداء', count: hrPerfCnt },
        { label: 'التدريب', count: hrTrainingsCnt },
        { label: 'جداول الورديات', count: hrSchedulesCnt },
      ],
    },
    government_records: {
      id: 'government_records',
      count:
        govLicensesCnt +
        govTaxInsCnt +
        govSignageCnt +
        govCivilCnt +
        govWasteCnt +
        govTaxFilingsCnt +
        govTaxProfileCnt,
      breakdown: [
        { label: 'التراخيص', count: govLicensesCnt },
        { label: 'الضرائب والتأمينات', count: govTaxInsCnt },
        { label: 'الإقرارات الضريبية', count: govTaxFilingsCnt },
        { label: 'الدفاع المدني واللافتات', count: govCivilCnt + govSignageCnt },
        { label: 'النفايات الطبية', count: govWasteCnt },
      ],
    },
    audit_logs_only: {
      id: 'audit_logs_only',
      count: auditLogsCnt,
      breakdown: [{ label: 'قيود سجل التدقيق', count: auditLogsCnt }],
    },
  };

  const totalRecords = Object.values(categories).reduce(
    (sum, item) => sum + item.count,
    0
  );

  const recentPurges = recentPurgeRows.map((row) => {
    const snap =
      row.snapshot && typeof row.snapshot === 'object'
        ? (row.snapshot as Record<string, unknown>)
        : {};
    const cats = Array.isArray(snap.categories) ? snap.categories : [];
    return {
      id: row.id,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : '',
      deletedByName: row.deletedByName || 'مدير النظام',
      reason: row.reason || '',
      totalDeleted: Number(snap.totalDeleted || 0),
      categoriesCount: cats.length,
    };
  });

  return {
    categories,
    totalRecords,
    protectedCounts: {
      users: usersCnt,
      doctors: doctorsCnt,
      specialties: specialtiesCnt,
      services: servicesCnt,
      safes: safesCnt,
      departments: departmentsCnt,
      deletedLogs: deletedLogsCnt,
    },
    dateRange: {
      fromDate: range.fromDate,
      toDate: range.toDate,
    },
    recentPurges,
  };
}

async function deleteWhereReturningCount(
  tx: any,
  table: any,
  whereClause?: SQL<unknown>
): Promise<number> {
  const q = whereClause
    ? tx.delete(table).where(whereClause).returning({ id: table.id })
    : tx.delete(table).returning({ id: table.id });
  const rows = await q;
  return Array.isArray(rows) ? rows.length : 0;
}

export async function executeBulkDataDeletion(params: {
  categories: DataDeletionCategoryId[];
  range: ParsedDateRange;
  resetSafeBalances: boolean;
  reason: string;
  actorId: string;
}): Promise<{
  batchId: string;
  totalDeleted: number;
  resetSafeBalancesApplied: boolean;
  deletedByCategory: Record<string, number>;
}> {
  const selected = new Set<DataDeletionCategoryId>(params.categories);
  const { range } = params;
  const hasDateFilter = Boolean(range.fromObj || range.toObj);
  const deletedByCategory: Record<string, number> = {};
  let resetSafeBalancesApplied = false;

  await db.transaction(async (tx) => {
    // 1. INVOICES & PAYMENTS (child-first: refunds -> payments -> invoice_items -> invoices)
    if (selected.has('invoices_payments')) {
      let deletedCount = 0;
      if (hasDateFilter) {
        const invRows = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(dateWhere(invoices.createdAt, range));
        const invIds = invRows.map((r) => r.id);

        if (invIds.length > 0) {
          deletedCount += await deleteWhereReturningCount(
            tx,
            refunds,
            inArray(refunds.invoiceId, invIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            payments,
            inArray(payments.invoiceId, invIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            invoiceItems,
            inArray(invoiceItems.invoiceId, invIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            invoices,
            inArray(invoices.id, invIds)
          );
        }
        // Also delete standalone refunds/payments inside date range if any remain
        deletedCount += await deleteWhereReturningCount(
          tx,
          refunds,
          dateWhere(refunds.createdAt, range)
        );
      } else {
        deletedCount += await deleteWhereReturningCount(tx, refunds);
        deletedCount += await deleteWhereReturningCount(tx, payments);
        deletedCount += await deleteWhereReturningCount(tx, invoiceItems);
        deletedCount += await deleteWhereReturningCount(tx, invoices);
      }
      deletedByCategory.invoices_payments = deletedCount;
    }

    // 2. EXPENSES (detach government_tax_insurance.expense_id & inventory_doctor_disbursements.center_expense_id first)
    if (selected.has('expenses')) {
      let deletedCount = 0;
      if (hasDateFilter) {
        const expRows = await tx
          .select({ id: expenses.id })
          .from(expenses)
          .where(dateWhere(expenses.expenseDate, range));
        const expIds = expRows.map((r) => r.id);
        if (expIds.length > 0) {
          await tx
            .update(governmentTaxInsurance)
            .set({ expenseId: null })
            .where(inArray(governmentTaxInsurance.expenseId, expIds));
          await tx
            .update(inventoryDoctorDisbursements)
            .set({ centerExpenseId: null })
            .where(inArray(inventoryDoctorDisbursements.centerExpenseId, expIds));
          deletedCount += await deleteWhereReturningCount(
            tx,
            expenses,
            inArray(expenses.id, expIds)
          );
        }
      } else {
        await tx
          .update(governmentTaxInsurance)
          .set({ expenseId: null })
          .where(isNotNull(governmentTaxInsurance.expenseId));
        await tx
          .update(inventoryDoctorDisbursements)
          .set({ centerExpenseId: null })
          .where(isNotNull(inventoryDoctorDisbursements.centerExpenseId));
        deletedCount += await deleteWhereReturningCount(tx, expenses);
      }
      deletedByCategory.expenses = deletedCount;
    }

    // 3. SAFE TRANSACTIONS & CLOSINGS
    if (selected.has('safe_transactions')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        safeTransactions,
        dateWhere(safeTransactions.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        safeClosings,
        dateWhere(safeClosings.closingDate, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        shiftClosings,
        dateWhere(shiftClosings.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        retroactiveRequests,
        dateWhere(retroactiveRequests.createdAt, range)
      );

      if (params.resetSafeBalances) {
        await tx.update(safes).set({ currentBalance: 0 });
        resetSafeBalancesApplied = true;
      }
      deletedByCategory.safe_transactions = deletedCount;
    }

    // 4. DOCTOR LEDGERS
    if (selected.has('doctor_ledgers')) {
      deletedByCategory.doctor_ledgers = await deleteWhereReturningCount(
        tx,
        doctorLedgers,
        dateWhere(doctorLedgers.createdAt, range)
      );
    }

    // 5. BUDGETS & FIXED ASSETS
    if (selected.has('budgets_assets')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        financialBudgets,
        dateWhere(financialBudgets.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        fixedAssets,
        dateWhere(fixedAssets.createdAt, range)
      );
      deletedByCategory.budgets_assets = deletedCount;
    }

    // 6. APPOINTMENTS & CONSULTATIONS (detach invoices.appointment_id first)
    if (selected.has('appointments_consultations')) {
      let deletedCount = 0;
      if (hasDateFilter) {
        const apptRows = await tx
          .select({ id: appointments.id })
          .from(appointments)
          .where(dateWhere(appointments.appointmentDate, range));
        const apptIds = apptRows.map((r) => r.id);
        if (apptIds.length > 0) {
          await tx
            .update(invoices)
            .set({ appointmentId: null })
            .where(inArray(invoices.appointmentId, apptIds));
          deletedCount += await deleteWhereReturningCount(
            tx,
            consultations,
            inArray(consultations.appointmentId, apptIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            appointments,
            inArray(appointments.id, apptIds)
          );
        }
        deletedCount += await deleteWhereReturningCount(
          tx,
          consultations,
          dateWhere(consultations.createdAt, range)
        );
        deletedCount += await deleteWhereReturningCount(
          tx,
          receptionTasks,
          dateWhere(receptionTasks.createdAt, range)
        );
      } else {
        await tx
          .update(invoices)
          .set({ appointmentId: null })
          .where(isNotNull(invoices.appointmentId));
        deletedCount += await deleteWhereReturningCount(tx, consultations);
        deletedCount += await deleteWhereReturningCount(tx, appointments);
        deletedCount += await deleteWhereReturningCount(tx, receptionTasks);
      }
      deletedByCategory.appointments_consultations = deletedCount;
    }

    // 7. PATIENT MEDICAL RECORDS, CONSENTS & LOYALTY
    if (selected.has('patient_medical_records')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        patientMedicalEntries,
        dateWhere(patientMedicalEntries.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        patientConsents,
        dateWhere(patientConsents.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        patientLoyaltyTransactions,
        dateWhere(patientLoyaltyTransactions.createdAt, range)
      );
      deletedByCategory.patient_medical_records = deletedCount;
    }

    // 8. PATIENTS (full safe cascade for matching patients)
    if (selected.has('patients')) {
      let deletedCount = 0;
      const patRows = hasDateFilter
        ? await tx
            .select({ id: patients.id })
            .from(patients)
            .where(dateWhere(patients.createdAt, range))
        : await tx.select({ id: patients.id }).from(patients);
      const patIds = patRows.map((r) => r.id);

      if (patIds.length > 0) {
        const patInvRows = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(inArray(invoices.patientId, patIds));
        const patInvIds = patInvRows.map((r) => r.id);

        if (patInvIds.length > 0) {
          deletedCount += await deleteWhereReturningCount(
            tx,
            refunds,
            inArray(refunds.invoiceId, patInvIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            payments,
            inArray(payments.invoiceId, patInvIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            invoiceItems,
            inArray(invoiceItems.invoiceId, patInvIds)
          );
          deletedCount += await deleteWhereReturningCount(
            tx,
            invoices,
            inArray(invoices.id, patInvIds)
          );
        }

        deletedCount += await deleteWhereReturningCount(
          tx,
          consultations,
          inArray(consultations.patientId, patIds)
        );
        deletedCount += await deleteWhereReturningCount(
          tx,
          appointments,
          inArray(appointments.patientId, patIds)
        );
        deletedCount += await deleteWhereReturningCount(
          tx,
          patientMedicalEntries,
          inArray(patientMedicalEntries.patientId, patIds)
        );
        deletedCount += await deleteWhereReturningCount(
          tx,
          patientConsents,
          inArray(patientConsents.patientId, patIds)
        );
        deletedCount += await deleteWhereReturningCount(
          tx,
          patientLoyaltyTransactions,
          inArray(patientLoyaltyTransactions.patientId, patIds)
        );
        await tx
          .update(receptionTasks)
          .set({ patientId: null })
          .where(inArray(receptionTasks.patientId, patIds));

        deletedCount += await deleteWhereReturningCount(
          tx,
          patients,
          inArray(patients.id, patIds)
        );
      }
      deletedByCategory.patients = deletedCount;
    }

    // 9. INVENTORY TRANSACTIONS
    if (
      selected.has('inventory_transactions') &&
      !selected.has('inventory_master')
    ) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryMovements,
        dateWhere(inventoryMovements.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryCustody,
        dateWhere(inventoryCustody.issuedAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryDoctorDisbursements,
        dateWhere(inventoryDoctorDisbursements.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryPurchaseOrders,
        dateWhere(inventoryPurchaseOrders.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryInvoices,
        dateWhere(inventoryInvoices.createdAt, range)
      );
      deletedByCategory.inventory_transactions = deletedCount;
    }

    // 10. INVENTORY MASTER (full child-first cascade)
    if (selected.has('inventory_master')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(tx, inventoryMovements);
      deletedCount += await deleteWhereReturningCount(tx, inventoryCustody);
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryDoctorDisbursements
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        inventoryPurchaseOrders
      );
      deletedCount += await deleteWhereReturningCount(tx, inventoryInvoices);
      deletedCount += await deleteWhereReturningCount(tx, inventoryItems);
      deletedCount += await deleteWhereReturningCount(tx, inventorySuppliers);
      deletedByCategory.inventory_master = deletedCount;
    }

    // 11. EQUIPMENT OPERATIONS
    if (
      selected.has('equipment_operations') &&
      !selected.has('equipment_master')
    ) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentTickets,
        dateWhere(equipmentTickets.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentMaintenanceSchedules,
        dateWhere(equipmentMaintenanceSchedules.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentRentals,
        dateWhere(equipmentRentals.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentWarranties,
        dateWhere(equipmentWarranties.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentContracts,
        dateWhere(equipmentContracts.createdAt, range)
      );
      deletedByCategory.equipment_operations = deletedCount;
    }

    // 12. EQUIPMENT MASTER (full child-first cascade)
    if (selected.has('equipment_master')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(tx, equipmentTickets);
      deletedCount += await deleteWhereReturningCount(
        tx,
        equipmentMaintenanceSchedules
      );
      deletedCount += await deleteWhereReturningCount(tx, equipmentRentals);
      deletedCount += await deleteWhereReturningCount(tx, equipmentWarranties);
      deletedCount += await deleteWhereReturningCount(tx, equipmentContracts);
      deletedCount += await deleteWhereReturningCount(tx, equipmentDevices);
      deletedCount += await deleteWhereReturningCount(tx, equipmentVendors);
      deletedByCategory.equipment_master = deletedCount;
    }

    // 13. HR TASKS, POINTS & INCENTIVES
    if (selected.has('hr_tasks_points')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrPointTransactions,
        dateWhere(hrPointTransactions.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrDailyTasks,
        dateWhere(hrDailyTasks.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrIncentives,
        dateWhere(hrIncentives.createdAt, range)
      );
      deletedByCategory.hr_tasks_points = deletedCount;
    }

    // 14. HR ATTENDANCE & BIOMETRIC PUNCH LOGS
    if (selected.has('hr_attendance_biometric')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrAttendanceRecords,
        dateWhere(hrAttendanceRecords.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        biometricPunchLogs,
        dateWhere(biometricPunchLogs.createdAt, range)
      );
      deletedByCategory.hr_attendance_biometric = deletedCount;
    }

    // 15. HR EVALUATIONS, TRAININGS & SCHEDULES
    if (selected.has('hr_evaluations_training')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrPerformanceMetrics,
        dateWhere(hrPerformanceMetrics.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrTrainings,
        dateWhere(hrTrainings.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        hrDepartmentSchedules,
        dateWhere(hrDepartmentSchedules.updatedAt, range)
      );
      deletedByCategory.hr_evaluations_training = deletedCount;
    }

    // 16. GOVERNMENT RECORDS
    if (selected.has('government_records')) {
      let deletedCount = 0;
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentTaxFilings,
        dateWhere(governmentTaxFilings.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentTaxInsurance,
        dateWhere(governmentTaxInsurance.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentMedicalWaste,
        dateWhere(governmentMedicalWaste.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentCivilDefense,
        dateWhere(governmentCivilDefense.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentSignagePermits,
        dateWhere(governmentSignagePermits.createdAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentLicenses,
        dateWhere(governmentLicenses.updatedAt, range)
      );
      deletedCount += await deleteWhereReturningCount(
        tx,
        governmentTaxFileProfile,
        dateWhere(governmentTaxFileProfile.updatedAt, range)
      );
      deletedByCategory.government_records = deletedCount;
    }

    // 17. AUDIT LOGS ONLY (deleted_logs is ALWAYS protected and never purged)
    if (selected.has('audit_logs_only')) {
      deletedByCategory.audit_logs_only = await deleteWhereReturningCount(
        tx,
        auditLogs,
        dateWhere(auditLogs.createdAt, range)
      );
    }
  });

  const totalDeleted = Object.values(deletedByCategory).reduce(
    (sum, n) => sum + n,
    0
  );
  const batchId = crypto.randomUUID();

  const snapshot = {
    batchId,
    categories: params.categories,
    dateRange: { fromDate: range.fromDate, toDate: range.toDate },
    resetSafeBalancesApplied,
    deletedByCategory,
    totalDeleted,
  };

  await logDeletion({
    userId: params.actorId,
    entity: 'BULK_DATA_DELETION',
    entityId: batchId,
    snapshot,
    reason: params.reason.slice(0, 500),
  });

  await logAudit({
    userId: params.actorId,
    action: 'BULK_DATA_DELETION',
    entity: 'SYSTEM_DATA',
    entityId: batchId,
    newData: snapshot,
  });

  return {
    batchId,
    totalDeleted,
    resetSafeBalancesApplied,
    deletedByCategory,
  };
}
