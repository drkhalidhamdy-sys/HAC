import crypto from 'crypto';
import { desc, eq, inArray, like, sql } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { createExpenseVoucherAllocator } from '@/lib/expense-voucher';
import {
  createInvoiceNumberAllocator,
  createPatientFileNumberAllocator,
} from '@/lib/numbering';
import { normalizeLeadSourceForStorage } from '@/lib/crm';
import {
  appointments,
  auditLogs,
  centerSettings,
  clinicRooms,
  consultations,
  deletedLogs,
  departments,
  doctorLedgers,
  doctors,
  doctorServiceRates,
  expenseCategories,
  expenses,
  financialBudgets,
  fixedAssets,
  governmentLicenses,
  hrDailyTasks,
  hrDepartmentSchedules,
  hrIncentives,
  hrPerformanceMetrics,
  hrPointTransactions,
  hrTrainings,
  inventoryItems,
  invoiceItems,
  invoices,
  packagesOffers,
  patientConsents,
  patientLoyaltyTransactions,
  patientMedicalEntries,
  patients,
  paymentMethods,
  payments,
  receptionTasks,
  refunds,
  safeClosings,
  safes,
  safeTransactions,
  services,
  shiftClosings,
  specialties,
  users,
} from '@/db/schema.ts';
import {
  checkDataManagementPermission,
  convertExternalRowEntry,
  DATA_MODULE_MAP,
  detectExternalModuleKey,
  normalizeArabicHeaderKey,
  normalizeExternalJsonRows,
  normalizePatientGender,
  normalizePatientNameForMatch,
  normalizePatientPhoneForImport,
  sanitizeBackupPolicy,
  type BackupPolicyConfig,
  type BackupValidationPayload,
  type DataManagementAuditEntry,
  type DataManagementDashboardPayload,
  type DataManagementTableStat,
  type DataModuleKey,
  type ImportableModuleKey,
  type ImportPreviewRow,
  type ImportResultPayload,
} from '@/lib/data-management';

export const BACKUP_SCHEMA_VERSION = '2.0';
export const MAX_IMPORT_ROWS = 5000;
export const MAX_RESTORE_TOTAL_ROWS = 50000;

interface BackupTableDescriptor {
  key: string;
  label: string;
  category: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any;
  dateColumns: string[];
  sensitiveAudit?: boolean;
  protectedFromReplace?: boolean;
}

// Strict parent -> child topological order for safe foreign-key restore
export const BACKUP_TABLES: BackupTableDescriptor[] = [
  { key: 'center_settings', label: 'إعدادات المركز', category: 'النظام', table: centerSettings, dateColumns: ['updatedAt'], protectedFromReplace: true },
  { key: 'users', label: 'المستخدمون والموظفون', category: 'الموارد البشرية', table: users, dateColumns: ['createdAt', 'updatedAt'], protectedFromReplace: true },
  { key: 'departments', label: 'الأقسام الإدارية', category: 'الموارد البشرية', table: departments, dateColumns: ['createdAt'] },
  { key: 'specialties', label: 'التخصصات الطبية', category: 'العيادات', table: specialties, dateColumns: [] },
  { key: 'clinic_rooms', label: 'غرف العيادات', category: 'العيادات', table: clinicRooms, dateColumns: ['createdAt'] },
  { key: 'services', label: 'الخدمات الطبية', category: 'العيادات', table: services, dateColumns: [] },
  { key: 'packages_offers', label: 'الباقات والعروض', category: 'العيادات', table: packagesOffers, dateColumns: ['startDate', 'endDate', 'createdAt', 'updatedAt'] },
  { key: 'doctors', label: 'الأطباء', category: 'العيادات', table: doctors, dateColumns: ['licenseExpiry'] },
  { key: 'doctor_service_rates', label: 'نسب خدمات الأطباء', category: 'العيادات', table: doctorServiceRates, dateColumns: [] },
  { key: 'patients', label: 'المرضى', category: 'المرضى', table: patients, dateColumns: ['birthDate', 'createdAt'] },
  { key: 'appointments', label: 'المواعيد', category: 'الاستقبال', table: appointments, dateColumns: ['appointmentDate', 'createdAt'] },
  { key: 'consultations', label: 'الكشوفات الطبية', category: 'العيادات', table: consultations, dateColumns: ['createdAt', 'updatedAt'] },
  { key: 'safes', label: 'الخزائن', category: 'المالية', table: safes, dateColumns: ['createdAt'] },
  { key: 'payment_methods', label: 'طرق الدفع', category: 'المالية', table: paymentMethods, dateColumns: [] },
  { key: 'expense_categories', label: 'بنود المصروفات', category: 'المالية', table: expenseCategories, dateColumns: [] },
  { key: 'invoices', label: 'الفواتير', category: 'المالية', table: invoices, dateColumns: ['createdAt'] },
  { key: 'invoice_items', label: 'بنود الفواتير', category: 'المالية', table: invoiceItems, dateColumns: [] },
  { key: 'payments', label: 'المدفوعات والإيصالات', category: 'المالية', table: payments, dateColumns: ['paidAt'] },
  { key: 'refunds', label: 'المرتجعات', category: 'المالية', table: refunds, dateColumns: ['createdAt'] },
  { key: 'expenses', label: 'المصروفات', category: 'المالية', table: expenses, dateColumns: ['expenseDate', 'createdAt'] },
  { key: 'doctor_ledgers', label: 'كشوف حساب الأطباء', category: 'المالية', table: doctorLedgers, dateColumns: ['createdAt'] },
  { key: 'safe_transactions', label: 'حركات الخزائن', category: 'المالية', table: safeTransactions, dateColumns: ['createdAt'] },
  { key: 'safe_closings', label: 'إقفال الخزائن', category: 'المالية', table: safeClosings, dateColumns: ['closingDate', 'reopenedAt'] },
  { key: 'shift_closings', label: 'إقفال الورديات', category: 'المالية', table: shiftClosings, dateColumns: ['createdAt'] },
  { key: 'inventory_items', label: 'أصناف المخزن', category: 'المخزن', table: inventoryItems, dateColumns: [] },
  { key: 'government_licenses', label: 'التراخيص الحكومية', category: 'الامتثال', table: governmentLicenses, dateColumns: ['issueDate', 'expiryDate'] },
  { key: 'fixed_assets', label: 'الأصول الثابتة', category: 'المالية', table: fixedAssets, dateColumns: ['purchaseDate', 'createdAt'] },
  { key: 'financial_budgets', label: 'الميزانيات التقديرية', category: 'المالية', table: financialBudgets, dateColumns: ['createdAt'] },
  { key: 'hr_incentives', label: 'الحوافز والجزاءات', category: 'الموارد البشرية', table: hrIncentives, dateColumns: ['createdAt'] },
  { key: 'hr_trainings', label: 'التدريب والتطوير', category: 'الموارد البشرية', table: hrTrainings, dateColumns: ['startDate', 'endDate', 'createdAt'] },
  { key: 'hr_performance_metrics', label: 'معدلات الأداء', category: 'الموارد البشرية', table: hrPerformanceMetrics, dateColumns: ['createdAt'] },
  { key: 'hr_department_schedules', label: 'جداول عمل الأقسام', category: 'الموارد البشرية', table: hrDepartmentSchedules, dateColumns: ['updatedAt'] },
  { key: 'hr_daily_tasks', label: 'المهام اليومية الخاصة', category: 'الموارد البشرية', table: hrDailyTasks, dateColumns: ['completedAt', 'createdAt', 'updatedAt'] },
  { key: 'hr_point_transactions', label: 'سجل نقاط الحوافز', category: 'الموارد البشرية', table: hrPointTransactions, dateColumns: ['createdAt'] },
  { key: 'reception_tasks', label: 'مهام الاستقبال', category: 'الاستقبال', table: receptionTasks, dateColumns: ['completedAt', 'createdAt', 'updatedAt'] },
  { key: 'patient_medical_entries', label: 'سجلات الملف الطبي', category: 'المرضى', table: patientMedicalEntries, dateColumns: ['recordDate', 'createdAt'] },
  { key: 'patient_loyalty_transactions', label: 'حركات نقاط الولاء', category: 'المرضى', table: patientLoyaltyTransactions, dateColumns: ['createdAt'] },
  { key: 'patient_consents', label: 'الموافقات والإقرارات', category: 'المرضى', table: patientConsents, dateColumns: ['signedAt', 'createdAt'] },
  { key: 'audit_logs', label: 'سجل التدقيق', category: 'الأمان', table: auditLogs, dateColumns: ['createdAt'], sensitiveAudit: true, protectedFromReplace: true },
  { key: 'deleted_logs', label: 'سجل الحذف', category: 'الأمان', table: deletedLogs, dateColumns: ['deletedAt'], sensitiveAudit: true, protectedFromReplace: true },
];

const BACKUP_TABLE_MAP = new Map(BACKUP_TABLES.map((t) => [t.key, t]));

export interface FullBackupDocument {
  schemaVersion: string;
  app: string;
  createdAt: string;
  centerName: string;
  createdBy: string;
  checksumAlgorithm: 'SHA-256';
  checksum: string;
  totalRecords: number;
  includedTables: string[];
  tables: Record<string, Record<string, unknown>[]>;
}

export function computeBackupChecksum(
  tables: Record<string, Record<string, unknown>[]>
): string {
  const orderedKeys = Object.keys(tables).sort();
  const canonical: Record<string, Record<string, unknown>[]> = {};
  for (const k of orderedKeys) {
    canonical[k] = tables[k];
  }
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex');
}

// ============================================================================
// BACKUP POLICY PERSISTENCE
// ============================================================================

export async function loadBackupPolicy(): Promise<{
  policy: BackupPolicyConfig;
  centerName: string;
}> {
  try {
    const [row] = await db
      .select({
        centerName: centerSettings.centerName,
        printTemplates: centerSettings.printTemplates,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === 'object' &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    return {
      policy: sanitizeBackupPolicy(templates.backupPolicy),
      centerName: row?.centerName || 'المركز الطبي المتكامل',
    };
  } catch (error) {
    console.error('loadBackupPolicy error:', error);
    return {
      policy: sanitizeBackupPolicy(null),
      centerName: 'المركز الطبي المتكامل',
    };
  }
}

export async function saveBackupPolicy(
  partial: Partial<BackupPolicyConfig>
): Promise<BackupPolicyConfig> {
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

  const prev = sanitizeBackupPolicy(existingTemplates.backupPolicy);
  const clean = sanitizeBackupPolicy({ ...prev, ...partial });

  const nextTemplates = {
    ...existingTemplates,
    backupPolicy: clean,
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

// ============================================================================
// LIVE DASHBOARD STATS & AUDIT LOGS
// ============================================================================

const DATA_AUDIT_ACTIONS = [
  'DOWNLOAD_BACKUP',
  'EXPORT_DATA',
  'IMPORT_DATA',
  'RESTORE_BACKUP',
  'UPDATE_BACKUP_POLICY',
];

export async function loadDataManagementDashboard(dbUser?: {
  role: string;
  permissions?: unknown;
}): Promise<DataManagementDashboardPayload> {
  const countPromises = BACKUP_TABLES.map(async (descItem) => {
    try {
      const [res] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(descItem.table);
      return {
        key: descItem.key,
        label: descItem.label,
        category: descItem.category,
        count: Number(res?.count || 0),
      };
    } catch {
      return {
        key: descItem.key,
        label: descItem.label,
        category: descItem.category,
        count: 0,
      };
    }
  });

  const [tableStats, policyWrap, recentAuditRows, userRows] = await Promise.all([
    Promise.all(countPromises),
    loadBackupPolicy(),
    db
      .select()
      .from(auditLogs)
      .where(inArray(auditLogs.action, DATA_AUDIT_ACTIONS))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25),
    db
      .select({ id: users.id, fullName: users.fullName })
      .from(users),
  ]);

  const userNameMap = new Map(userRows.map((u) => [u.id, u.fullName]));
  const tableCounts: Record<string, number> = {};
  let totalRecords = 0;
  let activeTablesCount = 0;

  for (const st of tableStats) {
    tableCounts[st.key] = st.count;
    totalRecords += st.count;
    if (st.count > 0) activeTablesCount += 1;
  }

  const recentLogs: DataManagementAuditEntry[] = recentAuditRows.map((log) => {
    const meta =
      log.newData && typeof log.newData === 'object' && !Array.isArray(log.newData)
        ? (log.newData as Record<string, unknown>)
        : {};
    let summary = log.entityId || '';
    if (log.action === 'DOWNLOAD_BACKUP') {
      summary = `نسخة احتياطية (${meta.totalRecords ?? 0} سجل في ${meta.tablesCount ?? 0} جدول)`;
    } else if (log.action === 'EXPORT_DATA') {
      summary = `تصدير ${meta.moduleLabel || log.entityId} (${meta.rowCount ?? 0} سجل · ${meta.format || 'CSV'})`;
    } else if (log.action === 'IMPORT_DATA') {
      summary = `استيراد ${meta.moduleLabel || log.entityId} (إضافة: ${meta.insertedCount ?? 0} · تحديث: ${meta.updatedCount ?? 0} · تخطي: ${meta.skippedCount ?? 0})`;
    } else if (log.action === 'RESTORE_BACKUP') {
      summary = `استعادة نسخة احتياطية (${meta.mode === 'REPLACE' ? 'استبدال' : 'دمج آمن'} · ${meta.restoredRecords ?? 0} سجل)`;
    } else if (log.action === 'UPDATE_BACKUP_POLICY') {
      summary = `تحديث سياسة النسخ الاحتياطي (${meta.frequency || ''})`;
    }

    return {
      id: log.id,
      action: log.action,
      entity: log.entity,
      actorName: userNameMap.get(log.userId) || 'مدير النظام',
      summary,
      createdAt: log.createdAt ? log.createdAt.toISOString() : '',
    };
  });

  const safeUser = dbUser || { role: 'SUPER_ADMIN' };

  return {
    totalRecords,
    totalTables: BACKUP_TABLES.length,
    activeTablesCount,
    tableCounts,
    tableStats: tableStats as DataManagementTableStat[],
    policy: policyWrap.policy,
    recentLogs,
    canRestore: checkDataManagementPermission(safeUser, 'restore'),
    canImport: checkDataManagementPermission(safeUser, 'import'),
    canBackup: checkDataManagementPermission(safeUser, 'backup'),
  };
}

// ============================================================================
// FULL / SELECTIVE BACKUP BUILDER (With SHA-256 Seal & Password Redaction)
// ============================================================================

export async function createFullBackupDocument(params: {
  actorName: string;
  selectedTables?: string[];
  includeAuditLogs?: boolean;
}): Promise<FullBackupDocument> {
  const { centerName } = await loadBackupPolicy();

  const chosen = BACKUP_TABLES.filter((t) => {
    if (params.selectedTables && params.selectedTables.length > 0) {
      return params.selectedTables.includes(t.key);
    }
    if (t.sensitiveAudit && !params.includeAuditLogs) return false;
    return true;
  });

  const tablesPayload: Record<string, Record<string, unknown>[]> = {};
  let totalRecords = 0;

  for (const descItem of chosen) {
    const rawRows = (await db.select().from(descItem.table)) as Record<
      string,
      unknown
    >[];

    const sanitizedRows = rawRows.map((row) => {
      const copy: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        // Never leak credential hashes into downloadable backup files
        if (descItem.key === 'users' && k === 'passwordHash') {
          copy[k] = '';
          continue;
        }
        copy[k] = v instanceof Date ? v.toISOString() : v;
      }
      return copy;
    });

    tablesPayload[descItem.key] = sanitizedRows;
    totalRecords += sanitizedRows.length;
  }

  const checksum = computeBackupChecksum(tablesPayload);

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'medical-center-erp',
    createdAt: new Date().toISOString(),
    centerName,
    createdBy: params.actorName,
    checksumAlgorithm: 'SHA-256',
    checksum,
    totalRecords,
    includedTables: chosen.map((t) => t.key),
    tables: tablesPayload,
  };
}

// ============================================================================
// SINGLE-MODULE EXPORTER (Enriched with Arabic-readable foreign labels)
// ============================================================================

function inDateRange(
  val: Date | string | null | undefined,
  fromDate?: string,
  toDate?: string
): boolean {
  if (!fromDate && !toDate) return true;
  if (!val) return false;
  const iso =
    val instanceof Date
      ? val.toISOString().slice(0, 10)
      : String(val).slice(0, 10);
  if (fromDate && iso < fromDate) return false;
  if (toDate && iso > toDate) return false;
  return true;
}

function fmtDate(val: Date | string | null | undefined): string {
  if (!val) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export async function exportModuleRows(params: {
  moduleKey: DataModuleKey;
  fromDate?: string;
  toDate?: string;
}): Promise<{
  columns: { key: string; label: string }[];
  rows: Record<string, unknown>[];
  label: string;
}> {
  const def = DATA_MODULE_MAP.get(params.moduleKey);
  if (!def) {
    throw new Error('القسم المطلوب غير مدعوم للتصدير');
  }

  const from =
    params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate)
      ? params.fromDate
      : undefined;
  const to =
    params.toDate && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate)
      ? params.toDate
      : undefined;

  let rows: Record<string, unknown>[] = [];

  switch (params.moduleKey) {
    case 'patients': {
      const list = await db
        .select()
        .from(patients)
        .orderBy(desc(patients.createdAt));
      rows = list
        .filter((p) => inDateRange(p.createdAt, from, to))
        .map((p) => ({
          fileNumber: p.fileNumber,
          fullName: p.fullName,
          phone: p.phone,
          gender: p.gender || '',
          birthDate: fmtDate(p.birthDate),
          nationalId: p.nationalId || '',
          address: p.address || '',
          allergies: p.allergies || '',
          chronicDiseases: p.chronicDiseases || '',
          leadSource: p.leadSource || '',
          loyaltyPoints: p.loyaltyPoints,
        }));
      break;
    }

    case 'specialties': {
      const list = await db.select().from(specialties);
      rows = list.map((s) => ({
        name: s.name,
        description: s.description || '',
        isDental: s.isDental,
        isActive: s.isActive,
      }));
      break;
    }

    case 'services': {
      const [list, specs] = await Promise.all([
        db.select().from(services),
        db.select().from(specialties),
      ]);
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list.map((s) => ({
        code: s.code || '',
        name: s.name,
        specialtyName: specMap.get(s.specialtyId) || '',
        price: s.price,
        type: s.type || 'CONSULTATION',
        isPackage: s.isPackage,
        sessionsCount: s.sessionsCount,
        isActive: s.isActive,
      }));
      break;
    }

    case 'doctors': {
      const [list, specs] = await Promise.all([
        db.select().from(doctors),
        db.select().from(specialties),
      ]);
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list.map((d) => ({
        fullName: d.fullName,
        phone: d.phone,
        specialtyName: specMap.get(d.specialtyId) || '',
        licenseNumber: d.licenseNumber || '',
        deductConsumables: d.deductConsumables,
        isActive: d.isActive,
      }));
      break;
    }

    case 'clinic_rooms': {
      const [list, specs] = await Promise.all([
        db.select().from(clinicRooms),
        db.select().from(specialties),
      ]);
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list.map((r) => ({
        name: r.name,
        roomNumber: r.roomNumber || '',
        floor: r.floor || '',
        specialtyName: r.specialtyId ? specMap.get(r.specialtyId) || '' : '',
        status: r.status,
        notes: r.notes || '',
      }));
      break;
    }

    case 'appointments': {
      const [list, pats, docs, specs] = await Promise.all([
        db.select().from(appointments).orderBy(desc(appointments.appointmentDate)),
        db.select({ id: patients.id, fullName: patients.fullName, phone: patients.phone }).from(patients),
        db.select({ id: doctors.id, fullName: doctors.fullName }).from(doctors),
        db.select({ id: specialties.id, name: specialties.name }).from(specialties),
      ]);
      const patMap = new Map(pats.map((p) => [p.id, p]));
      const docMap = new Map(docs.map((d) => [d.id, d.fullName]));
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list
        .filter((a) => inDateRange(a.appointmentDate, from, to))
        .map((a) => ({
          id: a.id,
          appointmentDate: fmtDate(a.appointmentDate),
          timeSlot: a.timeSlot,
          patientName: patMap.get(a.patientId)?.fullName || '',
          patientPhone: patMap.get(a.patientId)?.phone || '',
          doctorName: docMap.get(a.doctorId) || '',
          specialtyName: specMap.get(a.specialtyId) || '',
          type: a.type,
          status: a.status,
          notes: a.notes || '',
        }));
      break;
    }

    case 'invoices': {
      const [list, pats, docs, specs] = await Promise.all([
        db.select().from(invoices).orderBy(desc(invoices.createdAt)),
        db.select({ id: patients.id, fullName: patients.fullName, phone: patients.phone }).from(patients),
        db.select({ id: doctors.id, fullName: doctors.fullName }).from(doctors),
        db.select({ id: specialties.id, name: specialties.name }).from(specialties),
      ]);
      const patMap = new Map(pats.map((p) => [p.id, p]));
      const docMap = new Map(docs.map((d) => [d.id, d.fullName]));
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list
        .filter((inv) => inDateRange(inv.createdAt, from, to))
        .map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          createdAt: fmtDate(inv.createdAt),
          patientName: patMap.get(inv.patientId)?.fullName || '',
          patientPhone: patMap.get(inv.patientId)?.phone || '',
          doctorName: inv.doctorId ? docMap.get(inv.doctorId) || '' : '',
          specialtyName: inv.specialtyId ? specMap.get(inv.specialtyId) || '' : '',
          subtotal: inv.subtotal,
          discount: inv.discount,
          tax: inv.tax,
          totalAmount: inv.totalAmount,
          paidAmount: inv.paidAmount,
          status: inv.status,
          notes: inv.notes || '',
        }));
      break;
    }

    case 'patient_debts': {
      const [list, pats, docs, specs] = await Promise.all([
        db.select().from(invoices).orderBy(desc(invoices.createdAt)),
        db
          .select({
            id: patients.id,
            fileNumber: patients.fileNumber,
            fullName: patients.fullName,
            phone: patients.phone,
          })
          .from(patients),
        db.select({ id: doctors.id, fullName: doctors.fullName }).from(doctors),
        db.select({ id: specialties.id, name: specialties.name }).from(specialties),
      ]);
      const patMap = new Map(pats.map((p) => [p.id, p]));
      const docMap = new Map(docs.map((d) => [d.id, d.fullName]));
      const specMap = new Map(specs.map((s) => [s.id, s.name]));
      rows = list
        .filter((inv) => {
          if (inv.status === 'CANCELLED' || inv.status === 'REFUNDED') return false;
          const remaining = Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0);
          return remaining > 0.009 && inDateRange(inv.createdAt, from, to);
        })
        .map((inv) => {
          const remaining = Math.max(
            0,
            Math.round((Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0)) * 100) / 100
          );
          const pat = patMap.get(inv.patientId);
          return {
            referenceNumber: inv.invoiceNumber,
            patientFileNumber: pat?.fileNumber || '',
            patientName: pat?.fullName || '',
            patientPhone: pat?.phone || '',
            debtAmount: remaining,
            createdAt: fmtDate(inv.createdAt),
            doctorName: inv.doctorId ? docMap.get(inv.doctorId) || '' : '',
            specialtyName: inv.specialtyId ? specMap.get(inv.specialtyId) || '' : '',
            notes: inv.notes || '',
          };
        });
      break;
    }

    case 'payments': {
      const [list, invs, safeList, methods] = await Promise.all([
        db.select().from(payments).orderBy(desc(payments.paidAt)),
        db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber }).from(invoices),
        db.select({ id: safes.id, name: safes.name }).from(safes),
        db.select({ id: paymentMethods.id, name: paymentMethods.name }).from(paymentMethods),
      ]);
      const invMap = new Map(invs.map((i) => [i.id, i.invoiceNumber]));
      const safeMap = new Map(safeList.map((s) => [s.id, s.name]));
      const methodMap = new Map(methods.map((m) => [m.id, m.name]));
      rows = list
        .filter((p) => inDateRange(p.paidAt, from, to))
        .map((p) => ({
          receiptNumber: p.receiptNumber,
          paidAt: fmtDate(p.paidAt),
          invoiceNumber: invMap.get(p.invoiceId) || '',
          safeName: safeMap.get(p.safeId) || '',
          paymentMethodName: methodMap.get(p.paymentMethodId) || '',
          amount: p.amount,
        }));
      break;
    }

    case 'expenses': {
      const [list, cats, safeList] = await Promise.all([
        db.select().from(expenses).orderBy(desc(expenses.expenseDate)),
        db.select({ id: expenseCategories.id, name: expenseCategories.name }).from(expenseCategories),
        db.select({ id: safes.id, name: safes.name }).from(safes),
      ]);
      const catMap = new Map(cats.map((c) => [c.id, c.name]));
      const safeMap = new Map(safeList.map((s) => [s.id, s.name]));
      rows = list
        .filter((ex) => inDateRange(ex.expenseDate, from, to))
        .map((ex) => ({
          voucherNo: ex.voucherNo,
          expenseDate: fmtDate(ex.expenseDate),
          categoryName: catMap.get(ex.categoryId) || '',
          safeName: ex.safeId ? safeMap.get(ex.safeId) || '' : '',
          amount: ex.amount,
          description: ex.description || '',
        }));
      break;
    }

    case 'expense_categories': {
      const list = await db.select().from(expenseCategories);
      rows = list.map((c) => ({ name: c.name, isActive: c.isActive }));
      break;
    }

    case 'safes': {
      const list = await db.select().from(safes);
      rows = list.map((s) => ({
        name: s.name,
        type: s.type,
        currentBalance: s.currentBalance,
        isLinkedToAccounts: s.isLinkedToAccounts,
        isActive: s.isActive,
        notes: s.notes || '',
      }));
      break;
    }

    case 'fixed_assets': {
      const list = await db.select().from(fixedAssets);
      rows = list.map((a) => ({
        assetCode: a.assetCode || '',
        name: a.name,
        category: a.category,
        location: a.location || '',
        purchaseDate: fmtDate(a.purchaseDate),
        purchaseCost: a.purchaseCost,
        salvageValue: a.salvageValue,
        usefulLifeYears: a.usefulLifeYears,
        serialNumber: a.serialNumber || '',
        status: a.status,
        notes: a.notes || '',
      }));
      break;
    }

    case 'financial_budgets': {
      const list = await db.select().from(financialBudgets);
      rows = list.map((b) => ({
        title: b.title,
        period: b.period,
        type: b.type,
        plannedAmount: b.plannedAmount,
        manualActualAmount: b.manualActualAmount ?? '',
        status: b.status,
        notes: b.notes || '',
      }));
      break;
    }

    case 'inventory_items': {
      const list = await db.select().from(inventoryItems);
      rows = list.map((item) => ({
        sku: item.sku || '',
        name: item.name,
        unit: item.unit,
        minStockAlert: item.minStockAlert,
        mainStockQty: item.mainStockQty,
        unitCost: item.unitCost,
        isActive: item.isActive,
      }));
      break;
    }

    case 'packages_offers': {
      const list = await db.select().from(packagesOffers);
      rows = list.map((p) => ({
        code: p.code || '',
        name: p.name,
        kind: p.kind,
        originalPrice: p.originalPrice,
        finalPrice: p.finalPrice,
        sessionsCount: p.sessionsCount,
        isActive: p.isActive,
      }));
      break;
    }

    case 'departments': {
      const list = await db.select().from(departments);
      rows = list.map((d) => ({
        name: d.name,
        managerName: d.managerName || '',
        description: d.description || '',
      }));
      break;
    }

    case 'users': {
      // Strictly exclude passwordHash from exports
      const list = await db.select().from(users);
      rows = list.map((u) => ({
        fullName: u.fullName,
        email: u.email || '',
        phone: u.phone || '',
        role: u.role,
        department: u.department || '',
        jobTitle: u.jobTitle || '',
        biometricId: u.biometricId || '',
        baseSalary: u.baseSalary ?? 0,
        isActive: u.isActive,
      }));
      break;
    }

    case 'hr_payroll': {
      const [list, safeList] = await Promise.all([
        db
          .select()
          .from(expenses)
          .where(like(expenses.description, '%[HR_%'))
          .orderBy(desc(expenses.expenseDate)),
        db.select({ id: safes.id, name: safes.name }).from(safes),
      ]);
      const safeMap = new Map(safeList.map((s) => [s.id, s.name]));
      rows = list
        .filter((ex) => inDateRange(ex.expenseDate, from, to))
        .map((ex) => {
          const descStr = ex.description || '';
          const tagMatch = descStr.match(/\[HR_(SALARY|ADVANCE|BONUS):([^\]]+)\]/);
          const paymentType = tagMatch?.[1] || 'SALARY';
          const employeeName = tagMatch?.[2]?.trim() || '';
          const cleanNotes = descStr.replace(/\[HR_[^\]]+\]\s*/, '').trim();
          return {
            voucherNo: ex.voucherNo,
            expenseDate: fmtDate(ex.expenseDate),
            employeeName,
            paymentType,
            amount: ex.amount,
            safeName: ex.safeId ? safeMap.get(ex.safeId) || '' : '',
            notes: cleanNotes,
          };
        });
      break;
    }

    case 'doctor_ledgers': {
      const [list, docList, invList] = await Promise.all([
        db.select().from(doctorLedgers).orderBy(desc(doctorLedgers.createdAt)),
        db
          .select({ id: doctors.id, fullName: doctors.fullName, phone: doctors.phone })
          .from(doctors),
        db
          .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber })
          .from(invoices),
      ]);
      const docMap = new Map(docList.map((d) => [d.id, d]));
      const invMap = new Map(invList.map((i) => [i.id, i.invoiceNumber]));
      rows = list
        .filter((l) => inDateRange(l.createdAt, from, to))
        .map((l) => ({
          createdAt: fmtDate(l.createdAt),
          doctorName: docMap.get(l.doctorId)?.fullName || '',
          doctorPhone: docMap.get(l.doctorId)?.phone || '',
          invoiceNumber: l.invoiceId ? invMap.get(l.invoiceId) || '' : '',
          type: l.type,
          amount: l.amount,
          notes: l.notes || '',
        }));
      break;
    }

    case 'hr_incentives': {
      const [list, uList] = await Promise.all([
        db.select().from(hrIncentives).orderBy(desc(hrIncentives.createdAt)),
        db.select({ id: users.id, fullName: users.fullName }).from(users),
      ]);
      const uMap = new Map(uList.map((u) => [u.id, u.fullName]));
      rows = list.map((i) => ({
        month: i.month,
        employeeName: uMap.get(i.employeeId) || '',
        type: i.type,
        title: i.title,
        amount: i.amount,
        status: i.status,
        notes: i.notes || '',
      }));
      break;
    }

    case 'hr_daily_tasks': {
      const list = await db
        .select()
        .from(hrDailyTasks)
        .orderBy(desc(hrDailyTasks.taskDate));
      rows = list
        .filter((t) => inDateRange(t.taskDate, from, to))
        .map((t) => ({
          taskDate: t.taskDate,
          title: t.title,
          targetType: t.targetType,
          departmentName: t.departmentName || '',
          priority: t.priority,
          points: t.points,
          status: t.status,
        }));
      break;
    }

    case 'hr_point_transactions': {
      const [list, uList] = await Promise.all([
        db.select().from(hrPointTransactions).orderBy(desc(hrPointTransactions.createdAt)),
        db.select({ id: users.id, fullName: users.fullName }).from(users),
      ]);
      const uMap = new Map(uList.map((u) => [u.id, u.fullName]));
      rows = list.map((tx) => ({
        month: tx.month,
        employeeName: uMap.get(tx.employeeId) || '',
        sourceType: tx.sourceType,
        title: tx.title,
        points: tx.points,
        pointValueSnapshot: tx.pointValueSnapshot,
        notes: tx.notes || '',
      }));
      break;
    }

    case 'hr_department_schedules': {
      const [list, uList] = await Promise.all([
        db.select().from(hrDepartmentSchedules),
        db.select({ id: users.id, fullName: users.fullName }).from(users),
      ]);
      const uMap = new Map(uList.map((u) => [u.id, u.fullName]));
      rows = list.map((s) => ({
        departmentName: s.departmentName,
        staffName: uMap.get(s.staffId) || '',
        day: s.day,
        shiftType: s.shiftType,
        startTime: s.startTime,
        endTime: s.endTime,
        location: s.location,
      }));
      break;
    }

    case 'government_licenses': {
      const list = await db.select().from(governmentLicenses);
      rows = list.map((g) => ({
        title: g.title,
        category: g.category,
        licenseNumber: g.licenseNumber || '',
        issueDate: fmtDate(g.issueDate),
        expiryDate: fmtDate(g.expiryDate),
        renewalCost: g.renewalCost ?? '',
        status: g.status,
      }));
      break;
    }
  }

  return {
    columns: def.columns.map((c) => ({ key: c.key, label: c.label })),
    rows,
    label: def.label,
  };
}

// ============================================================================
// SMART MODULE IMPORTER (With Dry-Run Preview & Bilingual Header Normalization)
// ============================================================================

const MODULE_HEADER_ALIASES: Record<
  ImportableModuleKey,
  Record<string, string[]>
> = {
  doctors: {
    fullName: [
      'الاسم',
      'اسم الطبيب',
      'الاسم الكامل',
      'الطبيب',
      'اسم',
      'name',
      'full_name',
      'doctor_name',
      'doctorname',
    ],
    specialtyName: [
      'التخصص',
      'اسم التخصص',
      'التخصص الطبي',
      'القسم',
      'specialty',
      'specialty_name',
      'speciality',
      'department',
    ],
    phone: [
      'الهاتف',
      'رقم الهاتف',
      'الموبايل',
      'الجوال',
      'رقم الجوال',
      'رقم الموبايل',
      'التليفون',
      'phone',
      'mobile',
      'tel',
      'phone_number',
    ],
    licenseNumber: [
      'رقم الترخيص',
      'الترخيص',
      'رقم النقابة',
      'license',
      'license_number',
      'licenseno',
    ],
    deductConsumables: ['خصم المستلزمات', 'deduct_consumables'],
    isActive: ['نشط', 'الحالة', 'مفعل', 'فعال', 'active', 'is_active', 'status'],
  },
  patients: {
    fileNumber: ['رقم الملف', 'الملف', 'الكود', 'file_number', 'fileno', 'code'],
    fullName: [
      'الاسم',
      'الاسم الكامل',
      'اسم المريض',
      'المريض',
      'name',
      'full_name',
      'patient_name',
    ],
    phone: [
      'الهاتف',
      'رقم الهاتف',
      'الموبايل',
      'الجوال',
      'التليفون',
      'phone',
      'mobile',
      'tel',
      'phone_number',
    ],
    gender: ['النوع', 'الجنس', 'gender', 'sex'],
    birthDate: ['تاريخ الميلاد', 'الميلاد', 'birth_date', 'dob', 'date_of_birth'],
    nationalId: ['الرقم القومي', 'رقم الهوية', 'الهوية', 'national_id', 'id_number'],
    address: ['العنوان', 'address'],
    allergies: ['الحساسية', 'allergies'],
    chronicDiseases: [
      'الأمراض المزمنة',
      'التاريخ المرضي',
      'التاريخ الطبي',
      'chronic_diseases',
      'medical_history',
    ],
    leadSource: [
      'مصدر المريض',
      'مصدر المعرفة',
      'المصدر',
      'كيف عرفتنا',
      'lead_source',
      'referral_source',
      'source',
    ],
    loyaltyPoints: ['نقاط الولاء', 'النقاط', 'loyalty_points', 'points'],
    createdAt: ['تاريخ التسجيل', 'تاريخ الإضافة', 'created_at', 'registered_at'],
  },
  specialties: {
    name: ['الاسم', 'اسم التخصص', 'التخصص', 'name', 'specialty_name'],
    description: ['الوصف', 'ملاحظات', 'description', 'notes'],
    isDental: ['عيادة أسنان', 'أسنان', 'اسنان', 'is_dental', 'dental'],
    isActive: ['نشط', 'مفعل', 'active', 'is_active'],
  },
  services: {
    code: ['الكود', 'كود الخدمة', 'الرمز', 'code', 'service_code'],
    name: ['الاسم', 'اسم الخدمة', 'الخدمة', 'name', 'service_name'],
    specialtyName: ['التخصص', 'اسم التخصص', 'specialty', 'specialty_name'],
    price: ['السعر', 'سعر الخدمة', 'التكلفة', 'price', 'cost', 'fee'],
    type: ['النوع', 'نوع الخدمة', 'type', 'service_type'],
    isPackage: ['باقة', 'is_package', 'package'],
    sessionsCount: ['عدد الجلسات', 'الجلسات', 'sessions_count', 'sessions'],
    isActive: ['نشط', 'مفعل', 'active', 'is_active'],
  },
  inventory_items: {
    name: ['اسم الصنف', 'الصنف', 'الاسم', 'اسم المنتج', 'المنتج', 'اسم المستلزم', 'المستلزم', 'اسم الدواء', 'الدواء', 'name', 'item_name', 'product_name', 'item', 'product'],
    sku: ['كود الصنف', 'الكود', 'الباركود', 'رمز الصنف', 'رقم الصنف', 'sku', 'code', 'barcode', 'item_code'],
    category: ['التصنيف', 'الفئة', 'القسم', 'category'],
    unit: ['الوحدة', 'وحدة القياس', 'العبوة', 'نوع الوحدة', 'unit', 'uom'],
    mainStockQty: ['الرصيد الحالي', 'الرصيد', 'الكمية', 'الكمية الحالية', 'الكمية المتاحة', 'رصيد المخزن', 'المخزون', 'الرصيد الافتتاحي', 'العدد', 'كمية', 'رصيد', 'main_stock_qty', 'mainstockqty', 'qty', 'quantity', 'stock', 'balance', 'count'],
    minStockAlert: ['حد التنبيه الأدنى', 'الحد الأدنى', 'حد الطلب', 'حد التنبيه', 'أقل كمية', 'min_stock_alert', 'minstockalert', 'min_stock', 'min_qty', 'reorder_level'],
    unitCost: [
      'تكلفة الوحدة',
      'سعر الوحدة',
      'سعر الشراء',
      'سعر التكلفة',
      'سعر الصنف',
      'السعر',
      'سعر البيع',
      'سعر القطعة',
      'سعر العبوة',
      'سعر العلبة',
      'سعر',
      'التكلفة',
      'تكلفة الصنف',
      'تكلفة الشراء',
      'تكلفة',
      'ثمن الوحدة',
      'الثمن',
      'القيمة',
      'unit_cost',
      'unitcost',
      'unit_price',
      'unitprice',
      'purchase_price',
      'purchaseprice',
      'selling_price',
      'sellingprice',
      'buy_price',
      'sale_price',
      'item_price',
      'cost',
      'price',
    ],
    expiryDate: ['تاريخ الصلاحية', 'الصلاحية', 'expiry_date', 'expiry'],
    isActive: ['نشط', 'مفعل', 'active', 'is_active'],
  },
  departments: {
    name: ['الاسم', 'اسم القسم', 'القسم', 'name', 'department_name'],
    code: ['الكود', 'كود القسم', 'code'],
    description: ['الوصف', 'ملاحظات', 'description', 'notes'],
    isActive: ['نشط', 'مفعل', 'active', 'is_active'],
  },
  clinic_rooms: {
    name: ['الاسم', 'اسم الغرفة', 'الغرفة', 'name', 'room_name'],
    roomNumber: ['رقم الغرفة', 'الرقم', 'room_number', 'number'],
    floor: ['الدور', 'الطابق', 'floor'],
    specialtyName: ['التخصص', 'اسم التخصص', 'specialty', 'specialty_name'],
    status: ['الحالة', 'status'],
    notes: ['ملاحظات', 'notes'],
  },
  expense_categories: {
    name: ['الاسم', 'اسم البند', 'البند', 'name', 'category_name'],
    isActive: ['نشط', 'مفعل', 'active', 'is_active'],
  },
  fixed_assets: {
    assetCode: ['الكود', 'كود الأصل', 'asset_code', 'code'],
    name: ['الاسم', 'اسم الأصل', 'الأصل', 'name', 'asset_name'],
    category: ['التصنيف', 'الفئة', 'category'],
    location: ['الموقع', 'المكان', 'location'],
    purchaseDate: ['تاريخ الشراء', 'purchase_date'],
    purchaseCost: ['تكلفة الشراء', 'التكلفة', 'السعر', 'purchase_cost', 'cost'],
    salvageValue: ['القيمة التخريدية', 'salvage_value'],
    usefulLifeYears: ['العمر الإنتاجي', 'useful_life_years'],
    serialNumber: ['الرقم التسلسلي', 'serial_number', 'serial'],
    status: ['الحالة', 'status'],
    notes: ['ملاحظات', 'notes'],
  },
  invoices: {
    invoiceNumber: ['رقم الفاتورة', 'الفاتورة', 'رقم', 'invoice_number', 'invoiceno', 'invoice_no', 'number'],
    createdAt: ['التاريخ', 'تاريخ الفاتورة', 'date', 'invoice_date', 'created_at'],
    patientName: ['المريض', 'اسم المريض', 'العميل', 'patient', 'patient_name', 'full_name', 'name'],
    patientPhone: ['هاتف المريض', 'الهاتف', 'الموبايل', 'الجوال', 'patient_phone', 'phone', 'mobile'],
    doctorName: ['الطبيب', 'اسم الطبيب', 'الدكتور', 'doctor', 'doctor_name'],
    specialtyName: ['التخصص', 'اسم التخصص', 'العيادة', 'specialty', 'specialty_name'],
    subtotal: ['قبل الخصم', 'المجموع الفرعي', 'الإجمالي قبل الخصم', 'sub_total', 'subtotal'],
    discount: ['الخصم', 'خصم', 'discount'],
    tax: ['الضريبة', 'ضريبة', 'tax', 'vat'],
    totalAmount: ['الإجمالي', 'الصافي', 'إجمالي الفاتورة', 'المبلغ الإجمالي', 'المبلغ', 'total', 'total_amount', 'net_total', 'amount'],
    paidAmount: ['المدفوع', 'المبلغ المدفوع', 'المحصل', 'paid', 'paid_amount'],
    status: ['الحالة', 'حالة الفاتورة', 'status'],
    notes: ['ملاحظات', 'البيان', 'notes', 'description'],
  },
  patient_debts: {
    referenceNumber: [
      'رقم المديونية',
      'كود المديونية',
      'رقم المرجع',
      'المرجع',
      'رقم الفاتورة',
      'الفاتورة',
      'رقم السند',
      'reference_number',
      'debt_number',
      'debt_code',
      'invoice_number',
      'invoice_no',
      'reference',
      'code',
    ],
    patientFileNumber: [
      'رقم ملف المريض',
      'رقم الملف',
      'ملف المريض',
      'كود المريض',
      'الملف',
      'patient_file_number',
      'file_number',
      'fileno',
      'file_no',
    ],
    patientName: [
      'اسم المريض',
      'المريض',
      'الاسم الكامل',
      'الاسم',
      'العميل',
      'patient_name',
      'patient',
      'full_name',
      'name',
    ],
    patientPhone: [
      'هاتف المريض',
      'رقم الهاتف',
      'الهاتف',
      'الموبايل',
      'الجوال',
      'التليفون',
      'patient_phone',
      'phone',
      'mobile',
      'tel',
    ],
    debtAmount: [
      'مبلغ المديونية',
      'قيمة المديونية',
      'إجمالي المديونية',
      'صافي المديونية',
      'المديونية',
      'مديونية',
      'المبلغ المتبقي',
      'الرصيد المتبقي',
      'المتبقي',
      'الرصيد المستحق',
      'المبلغ المستحق',
      'المستحق',
      'الرصيد',
      'المبلغ',
      'القيمة',
      'debt_amount',
      'debt',
      'balance_due',
      'due_amount',
      'remaining_amount',
      'remaining',
      'unpaid_amount',
      'unpaid',
      'total_debt',
      'balance',
      'owed',
      'amount',
      'due',
    ],
    totalAmount: [
      'إجمالي الفاتورة',
      'الإجمالي',
      'المبلغ الإجمالي',
      'total_amount',
      'total',
    ],
    paidAmount: ['المدفوع', 'المبلغ المدفوع', 'المحصل', 'paid_amount', 'paid'],
    createdAt: [
      'تاريخ المديونية',
      'تاريخ الاستحقاق',
      'التاريخ',
      'تاريخ الفاتورة',
      'تاريخ آخر زيارة',
      'debt_date',
      'due_date',
      'date',
      'created_at',
    ],
    doctorName: ['الطبيب', 'اسم الطبيب', 'الدكتور', 'doctor_name', 'doctor'],
    specialtyName: ['التخصص', 'اسم التخصص', 'العيادة', 'specialty_name', 'specialty'],
    notes: [
      'ملاحظات / البيان',
      'ملاحظات',
      'البيان',
      'الوصف',
      'السبب',
      'التفاصيل',
      'notes',
      'description',
      'reason',
      'memo',
    ],
  },
  payments: {
    receiptNumber: ['رقم الإيصال', 'الإيصال', 'رقم الدفعة', 'رقم السند', 'receipt_number', 'receipt_no', 'number'],
    paidAt: ['تاريخ السداد', 'التاريخ', 'تاريخ الدفع', 'paid_at', 'payment_date', 'date'],
    invoiceNumber: ['رقم الفاتورة', 'الفاتورة', 'invoice_number', 'invoice_no', 'invoice'],
    safeName: ['الخزينة', 'اسم الخزينة', 'الصندوق', 'safe', 'safe_name', 'treasury'],
    paymentMethodName: ['طريقة الدفع', 'وسيلة الدفع', 'الدفع', 'payment_method', 'payment_method_name', 'method'],
    amount: ['المبلغ', 'القيمة', 'المبلغ المدفوع', 'amount', 'paid_amount', 'value'],
  },
  expenses: {
    voucherNo: [
      'رقم السند',
      'رقم الإيصال',
      'رقم القيد',
      'السند',
      'الرقم',
      'voucher_no',
      'voucherno',
      'voucher',
      'receipt_no',
      'number',
    ],
    expenseDate: [
      'تاريخ المصروف',
      'تاريخ الصرف',
      'تاريخ السند',
      'التاريخ',
      'expense_date',
      'expensedate',
      'date',
      'paid_at',
      'created_at',
    ],
    categoryName: [
      'بند المصروف',
      'نوع المصروف',
      'البند',
      'التصنيف',
      'الفئة',
      'القسم',
      'category_name',
      'categoryname',
      'expense_category',
      'category',
      'type',
    ],
    safeName: [
      'اسم الخزينة',
      'الخزينة',
      'الصندوق',
      'الحساب',
      'طريقة الدفع',
      'safe_name',
      'safename',
      'safe',
      'treasury',
      'account',
    ],
    amount: [
      'المبلغ',
      'قيمة المصروف',
      'القيمة',
      'التكلفة',
      'الإجمالي',
      'المصروف',
      'amount',
      'value',
      'total',
      'cost',
    ],
    description: [
      'البيان',
      'الوصف',
      'تفاصيل المصروف',
      'التفاصيل',
      'ملاحظات',
      'السبب',
      'العنوان',
      'description',
      'notes',
      'details',
      'title',
      'memo',
    ],
  },
  doctor_ledgers: {
    createdAt: [
      'تاريخ الحركة',
      'التاريخ',
      'تاريخ الصرف',
      'تاريخ الدفع',
      'تاريخ السداد',
      'تاريخ التسوية',
      'تاريخ الاستحقاق',
      'تاريخ الفاتورة',
      'الشهر',
      'الفترة',
      'created_at',
      'date',
      'paid_at',
      'payout_date',
      'due_date',
      'month',
    ],
    doctorName: [
      'اسم الطبيب',
      'الطبيب',
      'اسم الدكتور',
      'الدكتور',
      'طبيب',
      'الاسم الكامل',
      'الاسم',
      'doctor_name',
      'doctorname',
      'doctor',
      'full_name',
      'name',
    ],
    doctorPhone: [
      'هاتف الطبيب',
      'رقم هاتف الطبيب',
      'رقم الهاتف',
      'الهاتف',
      'الموبايل',
      'الجوال',
      'doctor_phone',
      'doctorphone',
      'phone',
      'mobile',
    ],
    specialtyName: [
      'اسم التخصص',
      'التخصص',
      'التخصص الطبي',
      'specialty_name',
      'specialtyname',
      'specialty',
    ],
    invoiceNumber: [
      'رقم الفاتورة',
      'الفاتورة',
      'رقم الإيصال',
      'رقم السند',
      'invoice_number',
      'invoicenumber',
      'invoice_no',
      'voucher_no',
      'receipt_no',
    ],
    type: [
      'نوع الحركة',
      'نوع العملية',
      'النوع',
      'الحركة',
      'حالة الصرف',
      'حالة الدفع',
      'الحالة',
      'التصنيف',
      'type',
      'entry_type',
      'ledger_type',
      'status',
      'kind',
      'category',
    ],
    amount: [
      'المبلغ',
      'المبلغ المستحق',
      'صافي المستحق',
      'المستحق للطبيب',
      'قيمة المستحق',
      'المستحق',
      'نصيب الطبيب',
      'حصة الطبيب',
      'قيمة العمولة',
      'العمولة',
      'مبلغ الدفعة',
      'قيمة الدفعة',
      'الصافي',
      'القيمة',
      'المتبقي',
      'الرصيد',
      'الإجمالي',
      'amount',
      'net_amount',
      'due_amount',
      'dues',
      'commission',
      'doctor_share',
      'payout',
      'balance',
      'value',
      'total',
    ],
    earnedAmount: [
      'إجمالي المستحقات',
      'إجمالي المستحق',
      'إجمالي العمولات',
      'المستحقات',
      'total_earnings',
      'total_due',
      'earned',
      'earnings',
    ],
    paidAmount: [
      'إجمالي المدفوع',
      'الدفعات المسددة',
      'إجمالي المنصرف',
      'المبلغ المدفوع',
      'المدفوع',
      'المنصرف',
      'المصروف',
      'المسدد',
      'total_paid',
      'paid_out',
      'paid_amount',
    ],
    deductionAmount: [
      'إجمالي الخصومات',
      'الخصومات',
      'الخصم',
      'المستلزمات',
      'مصروفات محملة',
      'deductions',
      'deduction',
      'discount',
    ],
    notes: [
      'البيان / ملاحظات',
      'البيان',
      'ملاحظات',
      'الوصف',
      'التفاصيل',
      'اسم الخدمة',
      'الخدمة',
      'notes',
      'description',
      'details',
      'service',
      'memo',
    ],
  },
  users: {
    fullName: ['الاسم الكامل', 'الاسم', 'اسم الموظف', 'الموظف', 'name', 'full_name', 'employee_name'],
    email: ['البريد الإلكتروني', 'البريد', 'الإيميل', 'email', 'mail'],
    phone: ['الهاتف', 'رقم الهاتف', 'الموبايل', 'الجوال', 'phone', 'mobile', 'tel'],
    role: ['الدور', 'الصلاحية', 'الوظيفة', 'role'],
    department: ['القسم', 'الإدارة', 'department', 'dept'],
    jobTitle: ['المسمى الوظيفي', 'المسمى', 'الوظيفة', 'job_title', 'title', 'position'],
    biometricId: ['رقم البصمة', 'البصمة', 'كود البصمة', 'biometric_id', 'pin', 'finger_id'],
    baseSalary: ['الراتب الأساسي', 'الراتب', 'المرتب', 'الراتب الشهري', 'base_salary', 'salary'],
    isActive: ['نشط', 'الحالة', 'مفعل', 'active', 'is_active', 'status'],
  },
  hr_payroll: {
    voucherNo: ['رقم السند', 'رقم الإيصال', 'الرقم', 'voucher_no', 'voucher', 'number', 'id'],
    expenseDate: ['تاريخ الصرف', 'التاريخ', 'تاريخ الدفع', 'expense_date', 'date', 'paid_at', 'created_at'],
    employeeName: ['اسم الموظف', 'الموظف', 'الاسم', 'employee', 'employee_name', 'staff_name', 'full_name', 'name'],
    paymentType: ['النوع', 'نوع الصرف', 'نوع الحركة', 'البند', 'payment_type', 'type', 'category'],
    amount: ['المبلغ', 'القيمة', 'الراتب', 'السلفة', 'الصافي', 'amount', 'value', 'salary'],
    safeName: ['الخزينة', 'اسم الخزينة', 'الصندوق', 'safe', 'safe_name'],
    notes: ['ملاحظات', 'البيان', 'الوصف', 'الشهر', 'notes', 'description'],
  },
};

const DIGIT_NORMALIZED_IMPORT_KEYS = new Set([
  'phone',
  'patientPhone',
  'doctorPhone',
  'secondaryPhone',
  'nationalId',
  'fileNumber',
  'patientFileNumber',
  'code',
  'sku',
  'barcode',
  'biometricId',
  'licenseNumber',
  'roomNumber',
  'invoiceNumber',
  'receiptNumber',
  'serialNumber',
  'referenceNumber',
  'taxNumber',
  'month',
  'periodMonth',
  'workDate',
  'birthDate',
  'createdAt',
  'paidAt',
  'purchaseDate',
  'expenseDate',
  'expiryDate',
  'appointmentDate',
  'timeSlot',
  'age',
]);

function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

function normalizeImportRow(
  moduleKey: ImportableModuleKey,
  rawInput: unknown
): Record<string, string> {
  const raw = convertExternalRowEntry(rawInput) || {};
  const def = DATA_MODULE_MAP.get(moduleKey);
  const labelToTarget = new Map<string, { key: string; priority: number }>();

  const registerTarget = (header: string, key: string, priority: number) => {
    const norm = normalizeArabicHeaderKey(header);
    if (!norm) return;
    const prev = labelToTarget.get(norm);
    if (!prev || priority > prev.priority) {
      labelToTarget.set(norm, { key, priority });
    }
  };

  if (def) {
    for (const col of def.columns) {
      registerTarget(col.key, col.key, 1000);
      registerTarget(col.label, col.key, 900);
      // Also match label without parenthetical hints like "(true/false)"
      const baseLabel = col.label.replace(/\([^)]*\)/g, '').trim();
      if (baseLabel) {
        registerTarget(baseLabel, col.key, 850);
      }
    }
  }

  const aliases = MODULE_HEADER_ALIASES[moduleKey];
  if (aliases) {
    for (const [targetKey, candidateList] of Object.entries(aliases)) {
      candidateList.forEach((candidate, idx) => {
        // Earlier aliases in the list carry higher precedence (e.g. "اسم الطبيب" > "الاسم")
        registerTarget(candidate, targetKey, Math.max(100, 700 - idx * 10));
      });
    }
  }

  const normalized: Record<string, string> = {};
  const assignedPriority = new Map<string, number>();

  for (const [rawKey, rawVal] of Object.entries(raw)) {
    const cleanKey = normalizeArabicHeaderKey(rawKey);
    const strippedParenKey = cleanKey
      .replace(/\([^)]*\)/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const spaceKey = strippedParenKey.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const match =
      labelToTarget.get(cleanKey) ||
      (strippedParenKey ? labelToTarget.get(strippedParenKey) : undefined) ||
      (spaceKey ? labelToTarget.get(spaceKey) : undefined);
    const mapped = match?.key || rawKey.trim();
    const priority = match?.priority ?? 50;
    const rawStr =
      rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
    const valStr = DIGIT_NORMALIZED_IMPORT_KEYS.has(mapped)
      ? normalizeArabicDigits(rawStr)
      : rawStr;

    if (!(mapped in normalized)) {
      normalized[mapped] = valStr;
      assignedPriority.set(mapped, valStr !== '' ? priority : -1);
    } else if (valStr !== '') {
      const prevPriority = assignedPriority.get(mapped) ?? -1;
      if (normalized[mapped] === '' || priority > prevPriority) {
        normalized[mapped] = valStr;
        assignedPriority.set(mapped, priority);
      }
    }
  }
  return normalized;
}

function normalizeDoctorNameForMatch(name: string): string {
  const cleaned = normalizeArabicHeaderKey(name)
    .replace(/^(ا\.?د\.?\s*\/?\s*|استاذ دكتور\s+|الدكتوره?\s+|دكتوره?\s+|د\s*[./\\-]\s*|د\s+|dr\.?\s*|prof\.?\s*)+/u, '')
    .trim();
  return cleaned;
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (!val) return fallback;
  const v = normalizeArabicDigits(val).trim().toLowerCase();
  if (['true', '1', 'yes', 'نعم', 'نشط', 'صح'].includes(v)) return true;
  if (['false', '0', 'no', 'لا', 'غير نشط', 'خطأ'].includes(v)) return false;
  return fallback;
}

function parseNum(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  let cleaned = normalizeArabicDigits(val)
    .replace(/[,،\u00a0]/g, '')
    .replace(
      /ج\.?\s*م\.?|جنيه\s*مصري|جنيهاً|جنيها|جنيه|ر\.?\s*س\.?|ريال|درهم|دينار|دولار|e\.?g\.?p\.?|l\.?e\.?|sar|aed|usd|[$€£%]/gi,
      ''
    )
    .replace(/\s+/g, '')
    .trim();
  // Support accounting negative format like (500)
  if (/^\(\d+(\.\d+)?\)$/.test(cleaned)) {
    cleaned = `-${cleaned.slice(1, -1)}`;
  }
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function parseOptionalDate(val: string | undefined): Date | null {
  if (!val || !val.trim()) return null;
  const trimmed = normalizeArabicDigits(val).trim();

  // Numeric Excel serial date (roughly 1954 to 2064)
  if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 20000 && serial < 70000) {
      const excelEpoch = Date.UTC(1899, 11, 30);
      const d = new Date(excelEpoch + Math.round(serial * 86400 * 1000));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // YYYY-MM (month only)
  const ymMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymMatch) {
    const y = Number(ymMatch[1]);
    const m = Number(ymMatch[2]);
    if (m >= 1 && m <= 12) {
      return new Date(Date.UTC(y, m - 1, 1));
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (very common in Arabic exports)
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hh = dmyMatch[4] ? Number(dmyMatch[4]) : 0;
    const mm = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
    const ss = dmyMatch[6] ? Number(dmyMatch[6]) : 0;
    // Interpret as DD/MM/YYYY unless second > 12 (then MM/DD/YYYY)
    const day = second > 12 ? second : first;
    const month = second > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day, hh, mm, ss));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // YYYY/MM/DD
  const ymdSlash = trimmed.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(.*)$/);
  if (ymdSlash) {
    const isoLike = `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}${ymdSlash[4] || ''}`;
    const d = new Date(isoLike);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function runModuleImport(params: {
  moduleKey: ImportableModuleKey;
  rawRows: Record<string, unknown>[];
  dryRun: boolean;
  duplicatePolicy: 'SKIP' | 'UPDATE';
  actorUserId: string;
}): Promise<ImportResultPayload> {
  if (params.rawRows.length > MAX_IMPORT_ROWS) {
    throw new Error(`الحد الأقصى للاستيراد في المرة الواحدة هو ${MAX_IMPORT_ROWS} سجل`);
  }

  const normalizedRows = params.rawRows.map((r) =>
    normalizeImportRow(params.moduleKey, r)
  );

  const previewRows: ImportPreviewRow[] = [];
  let validNewCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;
  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  // Helper to resolve or lazily create specialty by name
  const existingSpecialties = await db.select().from(specialties);
  const specByName = new Map<string, string>(
    existingSpecialties.map((s) => [s.name.trim().toLowerCase(), s.id])
  );

  const resolveSpecialtyId = async (
    nameRaw: string,
    allowCreate: boolean
  ): Promise<string | null> => {
    const clean = nameRaw.trim();
    if (!clean) return null;
    const found = specByName.get(clean.toLowerCase());
    if (found) return found;
    if (!allowCreate || params.dryRun) {
      return allowCreate ? '__WILL_CREATE__' : null;
    }
    const [created] = await db
      .insert(specialties)
      .values({ name: clean, isDental: false, isActive: true })
      .returning();
    specByName.set(clean.toLowerCase(), created.id);
    return created.id;
  };

  if (params.moduleKey === 'patients') {
    const existing = await db.select().from(patients);
    const byFile = new Map(existing.map((p) => [p.fileNumber.trim().toLowerCase(), p]));
    const byNamePhone = new Map<string, (typeof existing)[number]>();
    for (const p of existing) {
      const pPhone = normalizePatientPhoneForImport(p.phone);
      const pName = normalizePatientNameForMatch(p.fullName);
      if (pName && pPhone.matchKey) {
        byNamePhone.set(`${pName}::${pPhone.matchKey}`, p);
      }
    }

    type PendingPatientInsert = {
      fileNumber: string;
      fullName: string;
      phone: string;
      gender: string | null;
      birthDate: Date | null;
      nationalId: string | null;
      address: string | null;
      allergies: string | null;
      chronicDiseases: string | null;
      leadSource: string | null;
      loyaltyPoints: number;
      createdAt?: Date;
    };

    const pendingInserts: PendingPatientInsert[] = [];
    const pendingDbUpdates = new Map<
      string,
      {
        fullName: string;
        phone: string;
        gender: string | null;
        birthDate: Date | null;
        nationalId: string | null;
        address: string | null;
        allergies: string | null;
        chronicDiseases: string | null;
        leadSource: string | null;
        loyaltyPoints: number;
      }
    >();
    const queuedByFile = new Map<string, number>();
    const queuedByNamePhone = new Map<string, number>();
    const allocatePatientFile = await createPatientFileNumberAllocator(db);

    const allocateUniqueFileNumber = (): string => {
      let candidate = allocatePatientFile();
      while (
        byFile.has(candidate.toLowerCase()) ||
        queuedByFile.has(candidate.toLowerCase())
      ) {
        candidate = allocatePatientFile();
      }
      return candidate;
    };

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const fullName = (row.fullName || '').replace(/\s+/g, ' ').trim();
      const phoneInfo = normalizePatientPhoneForImport(row.phone);
      const phone = phoneInfo.stored;
      const rawFileNumber = (row.fileNumber || '').trim();

      if (!fullName) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'الاسم الكامل حقل إجباري',
          preview: { fullName, phone, fileNumber: rawFileNumber },
        });
        continue;
      }

      const normName = normalizePatientNameForMatch(fullName);
      const fileKey = rawFileNumber ? rawFileNumber.toLowerCase() : '';
      const namePhoneKey =
        normName && phoneInfo.matchKey ? `${normName}::${phoneInfo.matchKey}` : null;

      const parsedGender = normalizePatientGender(row.gender);
      const parsedBirthDate = parseOptionalDate(row.birthDate);
      const parsedCreatedAt = parseOptionalDate(row.createdAt);
      const parsedLeadSource = row.leadSource
        ? normalizeLeadSourceForStorage(row.leadSource)
        : null;

      const dbMatch =
        (fileKey ? byFile.get(fileKey) : undefined) ||
        (namePhoneKey ? byNamePhone.get(namePhoneKey) : undefined) ||
        null;

      const queuedIdx =
        !dbMatch
          ? (fileKey ? queuedByFile.get(fileKey) : undefined) ??
            (namePhoneKey ? queuedByNamePhone.get(namePhoneKey) : undefined)
          : undefined;

      if (dbMatch) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `موجود مسبقاً (${dbMatch.fullName} · ${dbMatch.fileNumber}) — سيتم التخطي`,
            preview: { fullName, phone, fileNumber: dbMatch.fileNumber },
          });
          continue;
        }

        const merged = {
          fullName,
          phone: phoneInfo.isPlaceholder ? dbMatch.phone : phone,
          gender: parsedGender || dbMatch.gender,
          birthDate: parsedBirthDate ?? dbMatch.birthDate,
          nationalId: row.nationalId || dbMatch.nationalId,
          address: row.address || dbMatch.address,
          allergies: row.allergies || dbMatch.allergies,
          chronicDiseases: row.chronicDiseases || dbMatch.chronicDiseases,
          leadSource: parsedLeadSource || dbMatch.leadSource,
          loyaltyPoints: row.loyaltyPoints
            ? Math.max(0, Math.round(parseNum(row.loyaltyPoints, dbMatch.loyaltyPoints)))
            : dbMatch.loyaltyPoints,
        };
        Object.assign(dbMatch, merged);
        pendingDbUpdates.set(dbMatch.id, merged);

        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `موجود مسبقاً (${dbMatch.fullName} · ${dbMatch.fileNumber}) — سيتم تحديث بياناته`,
          preview: { fullName, phone, fileNumber: dbMatch.fileNumber },
        });
      } else if (queuedIdx !== undefined) {
        const prev = pendingInserts[queuedIdx];
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `مكرر داخل الملف (${prev.fullName} · ${prev.fileNumber}) — سيتم التخطي`,
            preview: { fullName, phone, fileNumber: rawFileNumber || prev.fileNumber },
          });
          continue;
        }

        if (!phoneInfo.isPlaceholder) prev.phone = phone;
        if (parsedGender) prev.gender = parsedGender;
        if (parsedBirthDate) prev.birthDate = parsedBirthDate;
        if (row.nationalId) prev.nationalId = row.nationalId;
        if (row.address) prev.address = row.address;
        if (row.allergies) prev.allergies = row.allergies;
        if (row.chronicDiseases) prev.chronicDiseases = row.chronicDiseases;
        if (parsedLeadSource) prev.leadSource = parsedLeadSource;
        if (row.loyaltyPoints) {
          prev.loyaltyPoints = Math.max(
            0,
            Math.round(parseNum(row.loyaltyPoints, prev.loyaltyPoints))
          );
        }
        if (!params.dryRun) {
          updatedCount += 1;
        }

        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `مكرر داخل الملف (${prev.fullName} · ${prev.fileNumber}) — سيتم دمج وتحديث بياناته`,
          preview: { fullName, phone, fileNumber: prev.fileNumber },
        });
      } else {
        const fileNumber = rawFileNumber || allocateUniqueFileNumber();
        validNewCount += 1;
        const newIdx = pendingInserts.length;
        pendingInserts.push({
          fileNumber,
          fullName,
          phone,
          gender: parsedGender,
          birthDate: parsedBirthDate,
          nationalId: row.nationalId || null,
          address: row.address || null,
          allergies: row.allergies || null,
          chronicDiseases: row.chronicDiseases || null,
          leadSource: parsedLeadSource,
          loyaltyPoints: Math.max(0, Math.round(parseNum(row.loyaltyPoints, 0))),
          ...(parsedCreatedAt ? { createdAt: parsedCreatedAt } : {}),
        });
        queuedByFile.set(fileNumber.toLowerCase(), newIdx);
        if (namePhoneKey) {
          queuedByNamePhone.set(namePhoneKey, newIdx);
        }

        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'سجل مريض جديد جاهز للإضافة',
          preview: { fullName, phone, fileNumber },
        });
      }
    }

    if (!params.dryRun) {
      const CHUNK_SIZE = 200;
      for (let start = 0; start < pendingInserts.length; start += CHUNK_SIZE) {
        const chunk = pendingInserts.slice(start, start + CHUNK_SIZE);
        await db.insert(patients).values(chunk);
        insertedCount += chunk.length;
      }

      for (const [patientId, updates] of pendingDbUpdates.entries()) {
        await db
          .update(patients)
          .set(updates)
          .where(eq(patients.id, patientId));
        updatedCount += 1;
      }
    }
  } else if (params.moduleKey === 'specialties') {
    const byName = new Map(
      existingSpecialties.map((s) => [s.name.trim().toLowerCase(), s])
    );

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      if (!name) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم التخصص إجباري',
          preview: { name },
        });
        continue;
      }

      const match = byName.get(name.toLowerCase());
      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: 'التخصص موجود مسبقاً — سيتم التخطي',
            preview: { name },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(specialties)
            .set({
              description: row.description || match.description,
              isDental: row.isDental ? parseBool(row.isDental, match.isDental) : match.isDental,
              isActive: row.isActive ? parseBool(row.isActive, match.isActive) : match.isActive,
            })
            .where(eq(specialties.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: 'التخصص موجود مسبقاً — سيتم تحديثه',
          preview: { name },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(specialties)
            .values({
              name,
              description: row.description || null,
              isDental: parseBool(row.isDental, false),
              isActive: parseBool(row.isActive, true),
            })
            .returning();
          byName.set(name.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'تخصص جديد جاهز للإضافة',
          preview: { name },
        });
      }
    }
  } else if (params.moduleKey === 'services') {
    const existing = await db.select().from(services);
    const byCode = new Map(
      existing.filter((s) => s.code).map((s) => [s.code!.trim().toLowerCase(), s])
    );
    const byNameSpec = new Map(
      existing.map((s) => [`${s.name.trim().toLowerCase()}::${s.specialtyId}`, s])
    );

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      const specName = row.specialtyName || '';
      const price = parseNum(row.price, -1);

      if (!name || !specName || price < 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الخدمة، اسم التخصص، وسعر صحيح (≥ 0) حقول إجبارية',
          preview: { name, specialtyName: specName, price: row.price || '' },
        });
        continue;
      }

      const specId = await resolveSpecialtyId(specName, true);
      const code = row.code || null;
      const match =
        (code ? byCode.get(code.toLowerCase()) : undefined) ||
        (specId && specId !== '__WILL_CREATE__'
          ? byNameSpec.get(`${name.toLowerCase()}::${specId}`)
          : undefined) ||
        null;

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الخدمة موجودة مسبقاً (${match.name}) — سيتم التخطي`,
            preview: { name, specialtyName: specName, price: String(price) },
          });
          continue;
        }
        if (!params.dryRun && specId && specId !== '__WILL_CREATE__') {
          await db
            .update(services)
            .set({
              name,
              price,
              specialtyId: specId,
              type: row.type || match.type,
              isPackage: row.isPackage ? parseBool(row.isPackage, match.isPackage) : match.isPackage,
              sessionsCount: Math.max(1, Math.round(parseNum(row.sessionsCount, match.sessionsCount))),
              isActive: row.isActive ? parseBool(row.isActive, match.isActive) : match.isActive,
            })
            .where(eq(services.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الخدمة موجودة مسبقاً — سيتم تحديث السعر والبيانات`,
          preview: { name, specialtyName: specName, price: String(price) },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun && specId && specId !== '__WILL_CREATE__') {
          const [created] = await db
            .insert(services)
            .values({
              name,
              code,
              price,
              specialtyId: specId,
              type: row.type || 'CONSULTATION',
              isPackage: parseBool(row.isPackage, false),
              sessionsCount: Math.max(1, Math.round(parseNum(row.sessionsCount, 1))),
              isActive: parseBool(row.isActive, true),
            })
            .returning();
          if (created.code) byCode.set(created.code.toLowerCase(), created);
          byNameSpec.set(`${name.toLowerCase()}::${specId}`, created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message:
            specId === '__WILL_CREATE__'
              ? `خدمة جديدة (سيتم إنشاء تخصص "${specName}" تلقائياً)`
              : 'خدمة جديدة جاهزة للإضافة',
          preview: { name, specialtyName: specName, price: String(price) },
        });
      }
    }
  } else if (params.moduleKey === 'doctors') {
    const existing = await db.select().from(doctors);
    const byPhone = new Map(
      existing.filter((d) => d.phone).map((d) => [d.phone.trim(), d])
    );
    const byName = new Map(
      existing.map((d) => [d.fullName.trim().toLowerCase(), d])
    );

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const fullName = row.fullName || '';
      const specName = row.specialtyName || '';

      if (!fullName || !specName) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الطبيب واسم التخصص حقول إجبارية',
          preview: { fullName, specialtyName: specName },
        });
        continue;
      }

      const specId = await resolveSpecialtyId(specName, true);
      const match =
        (row.phone ? byPhone.get(row.phone) : undefined) ||
        byName.get(fullName.toLowerCase()) ||
        null;

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الطبيب مسجل مسبقاً (${match.fullName}) — سيتم التخطي`,
            preview: { fullName, specialtyName: specName, phone: row.phone || '' },
          });
          continue;
        }
        if (!params.dryRun && specId && specId !== '__WILL_CREATE__') {
          await db
            .update(doctors)
            .set({
              fullName,
              phone: row.phone || match.phone,
              specialtyId: specId,
              licenseNumber: row.licenseNumber || match.licenseNumber,
              deductConsumables: row.deductConsumables
                ? parseBool(row.deductConsumables, match.deductConsumables)
                : match.deductConsumables,
              isActive: row.isActive ? parseBool(row.isActive, match.isActive) : match.isActive,
            })
            .where(eq(doctors.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الطبيب مسجل مسبقاً — سيتم تحديث بياناته`,
          preview: { fullName, specialtyName: specName, phone: row.phone || '' },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun && specId && specId !== '__WILL_CREATE__') {
          const [created] = await db
            .insert(doctors)
            .values({
              fullName,
              phone: row.phone || '',
              specialtyId: specId,
              licenseNumber: row.licenseNumber || null,
              deductConsumables: parseBool(row.deductConsumables, false),
              isActive: parseBool(row.isActive, true),
            })
            .returning();
          if (created.phone) byPhone.set(created.phone, created);
          byName.set(created.fullName.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'طبيب جديد جاهز للإضافة',
          preview: { fullName, specialtyName: specName, phone: row.phone || '' },
        });
      }
    }
  } else if (params.moduleKey === 'inventory_items') {
    const existing = await db.select().from(inventoryItems);
    const bySku = new Map(
      existing.filter((x) => x.sku).map((x) => [x.sku!.trim().toLowerCase(), x])
    );
    const byName = new Map(
      existing.map((x) => [x.name.trim().toLowerCase(), x])
    );

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      const sku = row.sku || null;

      if (!name) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الصنف إجباري',
          preview: { sku: sku || '', name },
        });
        continue;
      }

      const match =
        (sku ? bySku.get(sku.toLowerCase()) : undefined) ||
        byName.get(name.toLowerCase()) ||
        null;

      const qty = Math.max(0, parseNum(row.mainStockQty, 0));
      const cost = Math.max(0, parseNum(row.unitCost, 0));
      const minAlert = Math.max(0, Math.round(parseNum(row.minStockAlert, 5)));

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الصنف موجود مسبقاً (${match.name}) — سيتم التخطي`,
            preview: {
              sku: sku || match.sku ? `الكود: ${sku || match.sku}` : '',
              name,
              unit: row.unit ? `الوحدة: ${row.unit}` : '',
              mainStockQty: `الكمية: ${qty}`,
              unitCost: `السعر: ${cost}`,
            },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(inventoryItems)
            .set({
              name,
              unit: row.unit || match.unit,
              minStockAlert: row.minStockAlert ? minAlert : match.minStockAlert,
              mainStockQty: row.mainStockQty ? qty : match.mainStockQty,
              unitCost: row.unitCost !== undefined && row.unitCost !== '' ? cost : match.unitCost,
              isActive: row.isActive ? parseBool(row.isActive, match.isActive) : match.isActive,
            })
            .where(eq(inventoryItems.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الصنف موجود مسبقاً — سيتم تحديث الرصيد (${qty}) والسعر (${cost})`,
          preview: {
            sku: sku || match.sku ? `الكود: ${sku || match.sku}` : '',
            name,
            unit: row.unit ? `الوحدة: ${row.unit}` : '',
            mainStockQty: `الكمية: ${qty}`,
            unitCost: `السعر: ${cost}`,
          },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(inventoryItems)
            .values({
              name,
              sku,
              unit: row.unit || 'قطعة',
              minStockAlert: minAlert,
              mainStockQty: qty,
              unitCost: cost,
              isActive: parseBool(row.isActive, true),
            })
            .returning();
          if (created.sku) bySku.set(created.sku.toLowerCase(), created);
          byName.set(created.name.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'صنف مخزن جديد جاهز للإضافة',
          preview: {
            sku: sku ? `الكود: ${sku}` : '',
            name,
            unit: row.unit ? `الوحدة: ${row.unit}` : '',
            mainStockQty: `الكمية: ${qty}`,
            unitCost: `السعر: ${cost}`,
          },
        });
      }
    }
  } else if (params.moduleKey === 'departments') {
    const existing = await db.select().from(departments);
    const byName = new Map(existing.map((d) => [d.name.trim().toLowerCase(), d]));

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      if (!name) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم القسم إجباري',
          preview: { name },
        });
        continue;
      }

      const match = byName.get(name.toLowerCase());
      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: 'القسم موجود مسبقاً — سيتم التخطي',
            preview: { name, managerName: row.managerName || '' },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(departments)
            .set({
              managerName: row.managerName || match.managerName,
              description: row.description || match.description,
            })
            .where(eq(departments.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: 'القسم موجود مسبقاً — سيتم تحديث بياناته',
          preview: { name, managerName: row.managerName || '' },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(departments)
            .values({
              name,
              managerName: row.managerName || null,
              description: row.description || null,
            })
            .returning();
          byName.set(created.name.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'قسم إداري جديد جاهز للإضافة',
          preview: { name, managerName: row.managerName || '' },
        });
      }
    }
  } else if (params.moduleKey === 'clinic_rooms') {
    const existing = await db.select().from(clinicRooms);
    const byKey = new Map(
      existing.map((r) => [
        `${r.name.trim().toLowerCase()}::${(r.roomNumber || '').trim().toLowerCase()}`,
        r,
      ])
    );

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      if (!name) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الغرفة إجباري',
          preview: { name },
        });
        continue;
      }

      const specId = row.specialtyName
        ? await resolveSpecialtyId(row.specialtyName, true)
        : null;
      const key = `${name.toLowerCase()}::${(row.roomNumber || '').toLowerCase()}`;
      const match = byKey.get(key);

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: 'الغرفة موجودة مسبقاً — سيتم التخطي',
            preview: { name, roomNumber: row.roomNumber || '', floor: row.floor || '' },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(clinicRooms)
            .set({
              floor: row.floor || match.floor,
              specialtyId:
                specId && specId !== '__WILL_CREATE__' ? specId : match.specialtyId,
              status: row.status || match.status,
              notes: row.notes || match.notes,
            })
            .where(eq(clinicRooms.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: 'الغرفة موجودة مسبقاً — سيتم تحديث بياناتها',
          preview: { name, roomNumber: row.roomNumber || '', floor: row.floor || '' },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(clinicRooms)
            .values({
              name,
              roomNumber: row.roomNumber || null,
              floor: row.floor || null,
              specialtyId: specId && specId !== '__WILL_CREATE__' ? specId : null,
              status: row.status || 'AVAILABLE',
              notes: row.notes || null,
            })
            .returning();
          byKey.set(key, created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'غرفة عيادة جديدة جاهزة للإضافة',
          preview: { name, roomNumber: row.roomNumber || '', floor: row.floor || '' },
        });
      }
    }
  } else if (params.moduleKey === 'expense_categories') {
    const existing = await db.select().from(expenseCategories);
    const byName = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c]));

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      if (!name) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم بند المصروف إجباري',
          preview: { name },
        });
        continue;
      }

      const match = byName.get(name.toLowerCase());
      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: 'البند موجود مسبقاً — سيتم التخطي',
            preview: { name },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(expenseCategories)
            .set({ isActive: parseBool(row.isActive, match.isActive) })
            .where(eq(expenseCategories.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: 'البند موجود مسبقاً — سيتم تحديث حالته',
          preview: { name },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(expenseCategories)
            .values({ name, isActive: parseBool(row.isActive, true) })
            .returning();
          byName.set(created.name.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'بند مصروف جديد جاهز للإضافة',
          preview: { name },
        });
      }
    }
  } else if (params.moduleKey === 'fixed_assets') {
    const existing = await db.select().from(fixedAssets);
    const byCode = new Map(
      existing
        .filter((a) => a.assetCode)
        .map((a) => [a.assetCode!.trim().toLowerCase(), a])
    );
    const byName = new Map(existing.map((a) => [a.name.trim().toLowerCase(), a]));

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const name = row.name || '';
      const purchaseCost = parseNum(row.purchaseCost, -1);

      if (!name || purchaseCost < 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الأصل وتكلفة شراء صحيحة (≥ 0) حقول إجبارية',
          preview: { assetCode: row.assetCode || '', name, purchaseCost: row.purchaseCost || '' },
        });
        continue;
      }

      const assetCode = row.assetCode || null;
      const match =
        (assetCode ? byCode.get(assetCode.toLowerCase()) : undefined) ||
        byName.get(name.toLowerCase()) ||
        null;

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الأصل موجود مسبقاً (${match.name}) — سيتم التخطي`,
            preview: { assetCode: assetCode || '', name, purchaseCost: String(purchaseCost) },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(fixedAssets)
            .set({
              name,
              category: row.category || match.category,
              location: row.location || match.location,
              purchaseDate: parseOptionalDate(row.purchaseDate) ?? match.purchaseDate,
              purchaseCost,
              salvageValue: Math.max(0, parseNum(row.salvageValue, match.salvageValue)),
              usefulLifeYears: Math.max(
                1,
                Math.round(parseNum(row.usefulLifeYears, match.usefulLifeYears))
              ),
              serialNumber: row.serialNumber || match.serialNumber,
              status: row.status || match.status,
              notes: row.notes || match.notes,
            })
            .where(eq(fixedAssets.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: 'الأصل موجود مسبقاً — سيتم تحديث بياناته',
          preview: { assetCode: assetCode || '', name, purchaseCost: String(purchaseCost) },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(fixedAssets)
            .values({
              assetCode,
              name,
              category: row.category || 'MEDICAL_EQUIPMENT',
              location: row.location || null,
              purchaseDate: parseOptionalDate(row.purchaseDate) || new Date(),
              purchaseCost,
              salvageValue: Math.max(0, parseNum(row.salvageValue, 0)),
              usefulLifeYears: Math.max(1, Math.round(parseNum(row.usefulLifeYears, 5))),
              serialNumber: row.serialNumber || null,
              status: row.status || 'ACTIVE',
              notes: row.notes || null,
              createdById: params.actorUserId,
            })
            .returning();
          if (created.assetCode) byCode.set(created.assetCode.toLowerCase(), created);
          byName.set(created.name.toLowerCase(), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'أصل ثابت جديد جاهز للإضافة',
          preview: { assetCode: assetCode || '', name, purchaseCost: String(purchaseCost) },
        });
      }
    }
  } else if (params.moduleKey === 'invoices') {
    const [existingInvs, existingPats, existingDocs] = await Promise.all([
      db.select().from(invoices),
      db.select().from(patients),
      db.select().from(doctors),
    ]);
    const invByNumber = new Map(
      existingInvs.map((inv) => [inv.invoiceNumber.trim().toLowerCase(), inv])
    );
    const patByPhone = new Map(
      existingPats.filter((p) => p.phone).map((p) => [p.phone.trim(), p])
    );
    const patByName = new Map(
      existingPats.map((p) => [normalizeArabicHeaderKey(p.fullName), p])
    );
    const docByName = new Map(
      existingDocs.map((d) => [normalizeArabicHeaderKey(d.fullName), d])
    );
    const docByStrippedName = new Map(
      existingDocs.map((d) => [
        normalizeArabicHeaderKey(d.fullName.replace(/^د\.?\s*/u, '')),
        d,
      ])
    );

    const normalizeInvoiceStatus = (
      rawStatus: string,
      total: number,
      paid: number
    ): string => {
      const s = normalizeArabicHeaderKey(rawStatus);
      if (['cancelled', 'canceled', 'ملغاه', 'ملغي', 'ملغيه'].includes(s)) {
        return 'CANCELLED';
      }
      if (['paid', 'مدفوعه', 'مسدده', 'مكتمله', 'خالصه'].includes(s)) {
        return 'PAID';
      }
      if (['partial', 'جزئي', 'مدفوعه جزئيا', 'مسدد جزئيا'].includes(s)) {
        return 'PARTIAL';
      }
      if (['new', 'unpaid', 'open', 'جديده', 'غير مدفوعه', 'مفتوحه', 'معلقه'].includes(s)) {
        return 'NEW';
      }
      if (paid >= total && total > 0) return 'PAID';
      if (paid > 0) return 'PARTIAL';
      return 'NEW';
    };

    const allocateInvoiceNumber = await createInvoiceNumberAllocator(db);
    const allocatePatientFile = await createPatientFileNumberAllocator(db);

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const patientName = row.patientName || '';
      const patientPhone = row.patientPhone || '';
      const totalAmount = parseNum(row.totalAmount, -1);

      if (!patientName || totalAmount < 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم المريض وإجمالي الفاتورة (≥ 0) حقول إجبارية',
          preview: {
            invoiceNumber: row.invoiceNumber || '',
            patientName,
            totalAmount: row.totalAmount || '',
          },
        });
        continue;
      }

      const invoiceNumber = row.invoiceNumber || allocateInvoiceNumber();
      const discount = Math.max(0, parseNum(row.discount, 0));
      const tax = Math.max(0, parseNum(row.tax, 0));
      const subtotal = row.subtotal
        ? Math.max(0, parseNum(row.subtotal, totalAmount))
        : Math.max(0, Number((totalAmount + discount - tax).toFixed(2)));
      const rawStatusNorm = normalizeArabicHeaderKey(row.status || '');
      const paidAmount = row.paidAmount
        ? Math.max(0, parseNum(row.paidAmount, 0))
        : ['paid', 'مدفوعه', 'مسدده', 'مكتمله'].includes(rawStatusNorm)
        ? totalAmount
        : 0;
      const status = normalizeInvoiceStatus(row.status || '', totalAmount, paidAmount);
      const createdAt = parseOptionalDate(row.createdAt) || new Date();

      // Resolve patient (or lazily create if missing)
      let matchedPatient =
        (patientPhone ? patByPhone.get(patientPhone) : undefined) ||
        patByName.get(normalizeArabicHeaderKey(patientName)) ||
        null;
      let willCreatePatient = false;
      if (!matchedPatient) {
        willCreatePatient = true;
        if (!params.dryRun) {
          const autoPhone =
            patientPhone || `IMP-${Date.now().toString().slice(-6)}-${i + 1}`;
          const [createdPat] = await db
            .insert(patients)
            .values({
              fileNumber: allocatePatientFile(),
              fullName: patientName,
              phone: autoPhone,
            })
            .returning();
          matchedPatient = createdPat;
          patByPhone.set(createdPat.phone, createdPat);
          patByName.set(normalizeArabicHeaderKey(createdPat.fullName), createdPat);
        }
      }

      // Resolve optional doctor & specialty
      const docKey = normalizeArabicHeaderKey(row.doctorName || '');
      const matchedDoc = docKey
        ? docByName.get(docKey) ||
          docByStrippedName.get(
            normalizeArabicHeaderKey((row.doctorName || '').replace(/^د\.?\s*/u, ''))
          ) ||
          null
        : null;
      const specId = row.specialtyName
        ? await resolveSpecialtyId(row.specialtyName, true)
        : matchedDoc?.specialtyId || null;

      const existingInv = invByNumber.get(invoiceNumber.toLowerCase()) || null;
      if (existingInv) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الفاتورة (${existingInv.invoiceNumber}) موجودة مسبقاً — سيتم التخطي`,
            preview: { invoiceNumber, patientName, totalAmount: String(totalAmount), status },
          });
          continue;
        }
        if (!params.dryRun && matchedPatient) {
          await db
            .update(invoices)
            .set({
              patientId: matchedPatient.id,
              doctorId: matchedDoc ? matchedDoc.id : existingInv.doctorId,
              specialtyId:
                specId && specId !== '__WILL_CREATE__'
                  ? specId
                  : existingInv.specialtyId,
              subtotal,
              discount,
              tax,
              totalAmount,
              paidAmount,
              status,
              notes: row.notes || existingInv.notes,
            })
            .where(eq(invoices.id, existingInv.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الفاتورة (${existingInv.invoiceNumber}) موجودة مسبقاً — سيتم تحديث بياناتها`,
          preview: { invoiceNumber, patientName, totalAmount: String(totalAmount), status },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun && matchedPatient) {
          const [createdInv] = await db
            .insert(invoices)
            .values({
              invoiceNumber,
              patientId: matchedPatient.id,
              doctorId: matchedDoc ? matchedDoc.id : null,
              specialtyId: specId && specId !== '__WILL_CREATE__' ? specId : null,
              createdById: params.actorUserId,
              subtotal,
              discount,
              tax,
              totalAmount,
              paidAmount,
              status,
              notes: row.notes || null,
              isLocked: true,
              createdAt,
            })
            .returning();
          invByNumber.set(createdInv.invoiceNumber.toLowerCase(), createdInv);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: willCreatePatient
            ? `فاتورة جديدة جاهزة للإضافة (سيتم إنشاء ملف للمريض "${patientName}" تلقائياً)`
            : 'فاتورة جديدة جاهزة للإضافة',
          preview: { invoiceNumber, patientName, totalAmount: String(totalAmount), status },
        });
      }
    }
  } else if (params.moduleKey === 'patient_debts') {
    const [existingInvs, existingPats, existingDocs] = await Promise.all([
      db.select().from(invoices),
      db.select().from(patients),
      db.select().from(doctors),
    ]);

    const invByNumber = new Map(
      existingInvs.map((inv) => [inv.invoiceNumber.trim().toLowerCase(), inv])
    );

    // Track existing imported/open debt invoices per patient to prevent accidental double-import
    const existingDebtsByPatient = new Map<string, (typeof existingInvs)[number][]>();
    let maxDebtSeq = 0;
    for (const inv of existingInvs) {
      const m = inv.invoiceNumber.trim().match(/^DEBT-(\d+)$/i);
      if (m) {
        maxDebtSeq = Math.max(maxDebtSeq, Number(m[1]));
      }
      if (inv.status !== 'CANCELLED' && inv.status !== 'REFUNDED') {
        const rem = Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0);
        if (rem > 0.009) {
          const arr = existingDebtsByPatient.get(inv.patientId) || [];
          arr.push(inv);
          existingDebtsByPatient.set(inv.patientId, arr);
        }
      }
    }

    const allocateDebtRef = (): string => {
      maxDebtSeq += 1;
      let candidate = `DEBT-${String(maxDebtSeq).padStart(4, '0')}`;
      while (invByNumber.has(candidate.toLowerCase())) {
        maxDebtSeq += 1;
        candidate = `DEBT-${String(maxDebtSeq).padStart(4, '0')}`;
      }
      return candidate;
    };

    const patByFile = new Map(
      existingPats.map((p) => [p.fileNumber.trim().toLowerCase(), p])
    );
    const patByNamePhone = new Map<string, (typeof existingPats)[number]>();
    const patByName = new Map<string, (typeof existingPats)[number]>();
    const patByPhone = new Map<string, (typeof existingPats)[number]>();
    for (const p of existingPats) {
      const pName = normalizePatientNameForMatch(p.fullName);
      const pPhone = normalizePatientPhoneForImport(p.phone);
      if (pName && !patByName.has(pName)) patByName.set(pName, p);
      if (pPhone.matchKey && !patByPhone.has(pPhone.matchKey)) {
        patByPhone.set(pPhone.matchKey, p);
      }
      if (pName && pPhone.matchKey) {
        patByNamePhone.set(`${pName}::${pPhone.matchKey}`, p);
      }
    }

    const docByName = new Map(
      existingDocs.map((d) => [normalizeArabicHeaderKey(d.fullName), d])
    );
    const docByStrippedName = new Map(
      existingDocs.map((d) => [
        normalizeArabicHeaderKey(d.fullName.replace(/^د\.?\s*/u, '')),
        d,
      ])
    );

    const allocatePatientFile = await createPatientFileNumberAllocator(db);
    const seenDebtKeys = new Set<string>();

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const patientName = (row.patientName || '').replace(/\s+/g, ' ').trim();
      const patientFileNumber = (row.patientFileNumber || '').trim();
      const phoneInfo = normalizePatientPhoneForImport(row.patientPhone);
      const rawRef = (row.referenceNumber || '').trim();

      let debtAmount = row.debtAmount ? parseNum(row.debtAmount, Number.NaN) : Number.NaN;
      if (Number.isNaN(debtAmount) && row.totalAmount) {
        const totalVal = parseNum(row.totalAmount, Number.NaN);
        const paidVal = row.paidAmount ? Math.max(0, parseNum(row.paidAmount, 0)) : 0;
        if (Number.isFinite(totalVal)) {
          debtAmount = Math.max(0, Number((totalVal - paidVal).toFixed(2)));
        }
      }

      if (!patientName) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم المريض حقل إجباري',
          preview: {
            patientName,
            debtAmount: row.debtAmount || '',
            referenceNumber: rawRef,
          },
        });
        continue;
      }

      if (!Number.isFinite(debtAmount) || debtAmount < 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'يرجى إدخال قيمة مديونية صحيحة (رقم ≥ 0)',
          preview: {
            patientName,
            patientPhone: phoneInfo.isPlaceholder ? '' : phoneInfo.stored,
            debtAmount: row.debtAmount || '',
          },
        });
        continue;
      }

      const roundedDebt = Math.round(debtAmount * 100) / 100;
      if (roundedDebt <= 0.009) {
        duplicateCount += 1;
        skippedCount += 1;
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_SKIP',
          message: 'لا توجد مديونية مستحقة (المبلغ = 0) — سيتم التخطي',
          preview: {
            patientName,
            debtAmount: '0',
            referenceNumber: rawRef,
          },
        });
        continue;
      }

      const normName = normalizePatientNameForMatch(patientName);
      let matchedPatient =
        (patientFileNumber ? patByFile.get(patientFileNumber.toLowerCase()) : undefined) ||
        (normName && phoneInfo.matchKey
          ? patByNamePhone.get(`${normName}::${phoneInfo.matchKey}`)
          : undefined) ||
        (normName ? patByName.get(normName) : undefined) ||
        (phoneInfo.matchKey ? patByPhone.get(phoneInfo.matchKey) : undefined) ||
        null;

      let willCreatePatient = false;
      if (!matchedPatient) {
        willCreatePatient = true;
        if (!params.dryRun) {
          let newFileNum = patientFileNumber || allocatePatientFile();
          while (patByFile.has(newFileNum.toLowerCase())) {
            newFileNum = allocatePatientFile();
          }
          const [createdPat] = await db
            .insert(patients)
            .values({
              fileNumber: newFileNum,
              fullName: patientName,
              phone: phoneInfo.stored,
            })
            .returning();
          matchedPatient = createdPat;
          patByFile.set(createdPat.fileNumber.toLowerCase(), createdPat);
          if (normName && !patByName.has(normName)) patByName.set(normName, createdPat);
          if (phoneInfo.matchKey) {
            patByNamePhone.set(`${normName}::${phoneInfo.matchKey}`, createdPat);
            if (!patByPhone.has(phoneInfo.matchKey)) {
              patByPhone.set(phoneInfo.matchKey, createdPat);
            }
          }
        }
      }

      const docKey = normalizeArabicHeaderKey(row.doctorName || '');
      const matchedDoc = docKey
        ? docByName.get(docKey) ||
          docByStrippedName.get(
            normalizeArabicHeaderKey((row.doctorName || '').replace(/^د\.?\s*/u, ''))
          ) ||
          null
        : null;
      const specId = row.specialtyName
        ? await resolveSpecialtyId(row.specialtyName, true)
        : matchedDoc?.specialtyId || null;

      const createdAt = parseOptionalDate(row.createdAt) || new Date();
      const debtNotes = row.notes
        ? row.notes.includes('مديونية')
          ? row.notes
          : `مديونية مرحلة — ${row.notes}`
        : 'مديونية مرحلة (استيراد مديونيات المرضى)';

      // Detect duplicates: explicit referenceNumber OR existing imported debt for the same patient
      let existingDebtInv = rawRef ? invByNumber.get(rawRef.toLowerCase()) || null : null;
      if (!existingDebtInv && matchedPatient) {
        const patOpenDebts = existingDebtsByPatient.get(matchedPatient.id) || [];
        existingDebtInv =
          patOpenDebts.find((inv) => {
            const isImportedDebt =
              inv.invoiceNumber.toUpperCase().startsWith('DEBT-') ||
              (inv.notes || '').includes('مديونية مرحلة');
            const rem = Math.round((Number(inv.totalAmount ?? 0) - Number(inv.paidAmount ?? 0)) * 100) / 100;
            if (params.duplicatePolicy === 'UPDATE' && isImportedDebt) {
              return true;
            }
            return isImportedDebt && Math.abs(rem - roundedDebt) < 0.01;
          }) || null;
      }

      const intraFileKey = rawRef
        ? `ref::${rawRef.toLowerCase()}`
        : `pat::${matchedPatient?.id || normName}::${roundedDebt.toFixed(2)}::${normalizeArabicHeaderKey(row.notes || '')}`;

      if (!existingDebtInv && seenDebtKeys.has(intraFileKey)) {
        duplicateCount += 1;
        skippedCount += 1;
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_SKIP',
          message: `مديونية مكررة داخل الملف (${patientName} · ${roundedDebt}) — سيتم التخطي`,
          preview: {
            patientName,
            debtAmount: String(roundedDebt),
            referenceNumber: rawRef,
          },
        });
        continue;
      }
      seenDebtKeys.add(intraFileKey);

      if (existingDebtInv) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `المديونية (${existingDebtInv.invoiceNumber}) مسجلة مسبقاً للمريض — سيتم التخطي`,
            preview: {
              referenceNumber: existingDebtInv.invoiceNumber,
              patientName,
              debtAmount: String(roundedDebt),
            },
          });
          continue;
        }

        if (!params.dryRun && matchedPatient) {
          const updatedTotal = Math.round((Number(existingDebtInv.paidAmount ?? 0) + roundedDebt) * 100) / 100;
          await db
            .update(invoices)
            .set({
              patientId: matchedPatient.id,
              doctorId: matchedDoc ? matchedDoc.id : existingDebtInv.doctorId,
              specialtyId:
                specId && specId !== '__WILL_CREATE__'
                  ? specId
                  : existingDebtInv.specialtyId,
              subtotal: updatedTotal,
              discount: 0,
              tax: 0,
              totalAmount: updatedTotal,
              status: Number(existingDebtInv.paidAmount ?? 0) > 0 ? 'PARTIAL' : 'NEW',
              notes: debtNotes,
            })
            .where(eq(invoices.id, existingDebtInv.id));
          updatedCount += 1;
        }

        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `المديونية (${existingDebtInv.invoiceNumber}) مسجلة مسبقاً — سيتم تحديث قيمتها إلى ${roundedDebt}`,
          preview: {
            referenceNumber: existingDebtInv.invoiceNumber,
            patientName,
            debtAmount: String(roundedDebt),
          },
        });
      } else {
        const refNumber = rawRef || allocateDebtRef();
        validNewCount += 1;

        if (!params.dryRun && matchedPatient) {
          const [createdInv] = await db
            .insert(invoices)
            .values({
              invoiceNumber: refNumber,
              patientId: matchedPatient.id,
              doctorId: matchedDoc ? matchedDoc.id : null,
              specialtyId: specId && specId !== '__WILL_CREATE__' ? specId : null,
              createdById: params.actorUserId,
              subtotal: roundedDebt,
              discount: 0,
              tax: 0,
              totalAmount: roundedDebt,
              paidAmount: 0,
              status: 'NEW',
              notes: debtNotes,
              isLocked: true,
              createdAt,
            })
            .returning();
          invByNumber.set(createdInv.invoiceNumber.toLowerCase(), createdInv);
          const arr = existingDebtsByPatient.get(matchedPatient.id) || [];
          arr.push(createdInv);
          existingDebtsByPatient.set(matchedPatient.id, arr);
          insertedCount += 1;
        } else {
          invByNumber.set(refNumber.toLowerCase(), {
            invoiceNumber: refNumber,
          } as (typeof existingInvs)[number]);
        }

        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: willCreatePatient
            ? `مديونية جاهزة للاستيراد (${roundedDebt}) — سيتم إنشاء ملف للمريض «${patientName}» تلقائياً`
            : `مديونية جاهزة للاستيراد (${roundedDebt}) ومرتبطة بملف المريض (${matchedPatient?.fileNumber || ''})`,
          preview: {
            referenceNumber: refNumber,
            patientName,
            patientPhone: phoneInfo.isPlaceholder ? matchedPatient?.phone || 'غير متوفر' : phoneInfo.stored,
            debtAmount: String(roundedDebt),
          },
        });
      }
    }
  } else if (params.moduleKey === 'payments') {
    const [existingPays, existingInvs, existingSafes, existingMethods] =
      await Promise.all([
        db.select().from(payments),
        db.select().from(invoices),
        db.select().from(safes),
        db.select().from(paymentMethods),
      ]);

    const payByReceipt = new Map(
      existingPays.map((p) => [p.receiptNumber.trim().toLowerCase(), p])
    );
    const invByNumber = new Map(
      existingInvs.map((i) => [i.invoiceNumber.trim().toLowerCase(), i])
    );
    const safeByName = new Map(
      existingSafes.map((s) => [normalizeArabicHeaderKey(s.name), s])
    );
    const methodByName = new Map(
      existingMethods.map((m) => [normalizeArabicHeaderKey(m.name), m])
    );
    let defaultSafe = existingSafes.find((s) => s.isActive) || existingSafes[0] || null;
    let defaultMethod =
      existingMethods.find((m) => m.isActive) || existingMethods[0] || null;

    const paidSumByInvoice = new Map<string, number>();
    for (const p of existingPays) {
      paidSumByInvoice.set(
        p.invoiceId,
        Number(((paidSumByInvoice.get(p.invoiceId) || 0) + Number(p.amount || 0)).toFixed(2))
      );
    }

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const invoiceNumber = row.invoiceNumber || '';
      const amount = parseNum(row.amount, -1);

      if (!invoiceNumber || amount <= 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'رقم الفاتورة ومبلغ الدفعة (> 0) حقول إجبارية',
          preview: {
            receiptNumber: row.receiptNumber || '',
            invoiceNumber,
            amount: row.amount || '',
          },
        });
        continue;
      }

      const matchedInv = invByNumber.get(invoiceNumber.toLowerCase()) || null;
      if (!matchedInv) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: `الفاتورة رقم (${invoiceNumber}) غير موجودة — يرجى استيراد الفواتير أولاً`,
          preview: {
            receiptNumber: row.receiptNumber || '',
            invoiceNumber,
            amount: String(amount),
          },
        });
        continue;
      }

      const receiptNumber =
        row.receiptNumber || `REC-IMP-${Date.now().toString().slice(-6)}-${i + 1}`;
      const paidAt = parseOptionalDate(row.paidAt) || new Date();

      // Resolve safe
      let safeObj = row.safeName
        ? safeByName.get(normalizeArabicHeaderKey(row.safeName)) || null
        : defaultSafe;
      if (!safeObj && !params.dryRun) {
        const safeTitle = row.safeName || 'الخزينة الرئيسية';
        const [createdSafe] = await db
          .insert(safes)
          .values({ name: safeTitle, type: 'CASH', currentBalance: 0, isActive: true })
          .returning();
        safeObj = createdSafe;
        safeByName.set(normalizeArabicHeaderKey(createdSafe.name), createdSafe);
        if (!defaultSafe) defaultSafe = createdSafe;
      }

      // Resolve payment method
      let methodObj = row.paymentMethodName
        ? methodByName.get(normalizeArabicHeaderKey(row.paymentMethodName)) || null
        : defaultMethod;
      if (!methodObj && !params.dryRun) {
        const methodTitle = row.paymentMethodName || 'نقدي';
        const [createdMethod] = await db
          .insert(paymentMethods)
          .values({ name: methodTitle, isActive: true })
          .returning();
        methodObj = createdMethod;
        methodByName.set(normalizeArabicHeaderKey(createdMethod.name), createdMethod);
        if (!defaultMethod) defaultMethod = createdMethod;
      }

      const existingPay = payByReceipt.get(receiptNumber.toLowerCase()) || null;
      if (existingPay) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الإيصال (${existingPay.receiptNumber}) مسجل مسبقاً — سيتم التخطي`,
            preview: { receiptNumber, invoiceNumber, amount: String(amount) },
          });
          continue;
        }
        if (!params.dryRun && safeObj && methodObj) {
          await db
            .update(payments)
            .set({
              invoiceId: matchedInv.id,
              safeId: safeObj.id,
              paymentMethodId: methodObj.id,
              amount,
              paidAt,
            })
            .where(eq(payments.id, existingPay.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الإيصال (${existingPay.receiptNumber}) مسجل مسبقاً — سيتم تحديثه`,
          preview: { receiptNumber, invoiceNumber, amount: String(amount) },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun && safeObj && methodObj) {
          const [createdPay] = await db
            .insert(payments)
            .values({
              receiptNumber,
              invoiceId: matchedInv.id,
              safeId: safeObj.id,
              paymentMethodId: methodObj.id,
              amount,
              paidAt,
            })
            .returning();
          payByReceipt.set(createdPay.receiptNumber.toLowerCase(), createdPay);
          const nextSum = Number(
            ((paidSumByInvoice.get(matchedInv.id) || 0) + amount).toFixed(2)
          );
          paidSumByInvoice.set(matchedInv.id, nextSum);
          // Sync invoice paidAmount safely if payments exceed stored paidAmount
          if (nextSum > matchedInv.paidAmount) {
            const cappedPaid = Math.min(nextSum, matchedInv.totalAmount || nextSum);
            const nextStatus =
              matchedInv.status === 'CANCELLED'
                ? 'CANCELLED'
                : cappedPaid >= matchedInv.totalAmount && matchedInv.totalAmount > 0
                ? 'PAID'
                : cappedPaid > 0
                ? 'PARTIAL'
                : matchedInv.status;
            await db
              .update(invoices)
              .set({ paidAmount: nextSum, status: nextStatus })
              .where(eq(invoices.id, matchedInv.id));
            matchedInv.paidAmount = nextSum;
            matchedInv.status = nextStatus;
          }
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'إيصال دفعة جديد جاهز للإضافة',
          preview: {
            receiptNumber,
            invoiceNumber,
            safeName: row.safeName || safeObj?.name || 'الخزينة الرئيسية',
            amount: String(amount),
          },
        });
      }
    }
  } else if (params.moduleKey === 'expenses') {
    const [existingExpenses, existingCats, existingSafes] = await Promise.all([
      db.select().from(expenses),
      db.select().from(expenseCategories),
      db.select().from(safes),
    ]);

    const catByName = new Map(
      existingCats.map((c) => [normalizeArabicHeaderKey(c.name), c])
    );
    const safeByName = new Map(
      existingSafes.map((s) => [normalizeArabicHeaderKey(s.name), s])
    );
    const defaultSafe =
      existingSafes.find((s) => s.isActive) || existingSafes[0] || null;

    const byVoucherNo = new Map(
      existingExpenses.map((e) => [e.voucherNo.trim().toLowerCase(), e])
    );
    const usedVoucherNos = new Set(byVoucherNo.keys());
    const catIdToNorm = new Map(
      existingCats.map((c) => [c.id, normalizeArabicHeaderKey(c.name)])
    );

    const expenseSig = (
      catNorm: string,
      amt: number,
      dateIso: string,
      descStr: string
    ) => `${catNorm}::${amt.toFixed(2)}::${dateIso}::${normalizeArabicHeaderKey(descStr)}`;

    const bySig = new Map(
      existingExpenses.map((e) => [
        expenseSig(
          catIdToNorm.get(e.categoryId) || '',
          Number(e.amount || 0),
          fmtDate(e.expenseDate),
          e.description || ''
        ),
        e,
      ])
    );

    const resolveCategory = async (
      rawName: string
    ): Promise<{ id: string; name: string; willCreate: boolean }> => {
      const cleanName = (rawName || '').trim().slice(0, 120) || 'مصروفات نثرية وتشغيلية';
      const norm = normalizeArabicHeaderKey(cleanName);
      const found = catByName.get(norm);
      if (found) return { id: found.id, name: found.name, willCreate: false };
      if (params.dryRun) {
        return { id: '__WILL_CREATE__', name: cleanName, willCreate: true };
      }
      const [createdCat] = await db
        .insert(expenseCategories)
        .values({ name: cleanName, isActive: true })
        .returning();
      catByName.set(norm, createdCat);
      catIdToNorm.set(createdCat.id, norm);
      return { id: createdCat.id, name: createdCat.name, willCreate: true };
    };

    const allocateExpenseVoucher = await createExpenseVoucherAllocator(db);

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const rawAmount = parseNum(row.amount, Number.NaN);
      const amount = Number.isFinite(rawAmount) ? Math.abs(rawAmount) : 0;

      if (!Number.isFinite(rawAmount) || amount <= 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'مبلغ المصروف (> 0) حقل إجباري',
          preview: {
            voucherNo: row.voucherNo || '',
            categoryName: row.categoryName || '',
            amount: row.amount || '',
            description: row.description || '',
          },
        });
        continue;
      }

      const categoryInfo = await resolveCategory(row.categoryName || '');
      const expenseDate = parseOptionalDate(row.expenseDate) || new Date();
      const dateStr = fmtDate(expenseDate);
      const description = (row.description || '').trim().slice(0, 500);
      const matchedSafe = row.safeName
        ? safeByName.get(normalizeArabicHeaderKey(row.safeName)) || defaultSafe
        : defaultSafe;

      const explicitVoucher = (row.voucherNo || '').trim().slice(0, 80);
      const sig = expenseSig(
        normalizeArabicHeaderKey(categoryInfo.name),
        amount,
        dateStr,
        description
      );

      const match =
        (explicitVoucher ? byVoucherNo.get(explicitVoucher.toLowerCase()) : undefined) ||
        bySig.get(sig) ||
        null;

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `المصروف (${match.voucherNo}) مسجل مسبقاً — سيتم التخطي`,
            preview: {
              voucherNo: match.voucherNo,
              categoryName: categoryInfo.name,
              amount: String(amount),
              expenseDate: dateStr,
            },
          });
          continue;
        }
        if (!params.dryRun && categoryInfo.id !== '__WILL_CREATE__') {
          await db
            .update(expenses)
            .set({
              categoryId: categoryInfo.id,
              safeId: matchedSafe ? matchedSafe.id : match.safeId,
              amount,
              description: description || match.description,
              expenseDate,
            })
            .where(eq(expenses.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `المصروف (${match.voucherNo}) مسجل مسبقاً — سيتم تحديثه`,
          preview: {
            voucherNo: match.voucherNo,
            categoryName: categoryInfo.name,
            amount: String(amount),
            expenseDate: dateStr,
          },
        });
      } else {
        let voucherNo = explicitVoucher || allocateExpenseVoucher();
        while (usedVoucherNos.has(voucherNo.toLowerCase())) {
          voucherNo = allocateExpenseVoucher();
        }
        usedVoucherNos.add(voucherNo.toLowerCase());

        validNewCount += 1;
        if (!params.dryRun && categoryInfo.id !== '__WILL_CREATE__') {
          const [created] = await db
            .insert(expenses)
            .values({
              voucherNo,
              categoryId: categoryInfo.id,
              safeId: matchedSafe ? matchedSafe.id : null,
              amount,
              description: description || null,
              expenseDate,
              recordedById: params.actorUserId || null,
            })
            .returning();
          byVoucherNo.set(created.voucherNo.toLowerCase(), created);
          bySig.set(sig, created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: categoryInfo.willCreate
            ? `مصروف جديد جاهز للإضافة (سيتم إنشاء بند "${categoryInfo.name}" تلقائياً)`
            : 'مصروف جديد جاهز للإضافة',
          preview: {
            voucherNo,
            categoryName: categoryInfo.name,
            safeName: row.safeName || matchedSafe?.name || '',
            amount: String(amount),
            expenseDate: dateStr,
          },
        });
      }
    }
  } else if (params.moduleKey === 'doctor_ledgers') {
    const [existingLedgers, existingDocs, existingInvs] = await Promise.all([
      db.select().from(doctorLedgers),
      db.select().from(doctors),
      db.select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber }).from(invoices),
    ]);

    const docByPhone = new Map(
      existingDocs
        .filter((d) => d.phone)
        .map((d) => [normalizeArabicDigits(d.phone).replace(/\s+/g, ''), d])
    );
    const docByName = new Map(
      existingDocs.map((d) => [normalizeArabicHeaderKey(d.fullName), d])
    );
    const docByStripped = new Map(
      existingDocs.map((d) => [normalizeDoctorNameForMatch(d.fullName), d])
    );
    const invByNumber = new Map(
      existingInvs.map((i) => [i.invoiceNumber.trim().toLowerCase(), i.id])
    );

    const ledgerSig = (
      doctorId: string,
      type: string,
      amount: number,
      dateIso: string,
      notesStr: string,
      invoiceIdStr: string
    ) =>
      `${doctorId}::${type}::${amount.toFixed(2)}::${dateIso}::${invoiceIdStr}::${normalizeArabicHeaderKey(notesStr)}`;

    const existingBySig = new Map(
      existingLedgers.map((l) => [
        ledgerSig(
          l.doctorId,
          l.type.toUpperCase(),
          Number(l.amount || 0),
          fmtDate(l.createdAt),
          l.notes || '',
          l.invoiceId || ''
        ),
        l,
      ])
    );

    const normalizeLedgerType = (rawType: string): 'EARNING' | 'PAYOUT' | 'DEDUCTION' => {
      const t = normalizeArabicHeaderKey(rawType);
      if (!t) return 'EARNING';
      // Check unpaid / pending / due BEFORE paid / settled so "غير مسدد" / "unpaid" isn't misclassified as PAYOUT
      if (
        [
          'unpaid',
          'not paid',
          'pending',
          'due',
          'earning',
          'credit',
          'commission',
          'غير مسدد',
          'غير مدفوع',
          'لم يصرف',
          'معلق',
          'مستحق',
          'عموله',
          'نصيب',
          'حصه',
          'كشف',
          'نسبه',
          'دائن',
          'رصيد',
        ].some((k) => t.includes(k))
      ) {
        return 'EARNING';
      }
      if (
        [
          'deduct',
          'deduction',
          'refund',
          'supplies_deduction',
          'خصم',
          'مستلزمات',
          'استقطاع',
          'مرتجع',
          'مصروف',
          'محمل',
          'عجز',
        ].some((k) => t.includes(k))
      ) {
        return 'DEDUCTION';
      }
      if (
        [
          'payout',
          'payment',
          'paid',
          'settle',
          'settlement',
          'withdraw',
          'debit',
          'صرف',
          'تم الصرف',
          'دفعه',
          'مسدد',
          'سداد',
          'تسويه',
          'مسحوبات',
          'مدفوع',
          'منصرف',
          'تحويل',
        ].some((k) => t.includes(k))
      ) {
        return 'PAYOUT';
      }
      return 'EARNING';
    };

    const resolveOrCreateDoctor = async (
      rawName: string,
      rawPhone: string,
      rawSpecialty: string
    ): Promise<{
      doc: typeof doctors.$inferSelect | null;
      displayName: string;
      willCreate: boolean;
    }> => {
      const cleanName = rawName.trim();
      const cleanPhone = normalizeArabicDigits(rawPhone).replace(/\s+/g, '');

      const matched =
        (cleanPhone ? docByPhone.get(cleanPhone) : undefined) ||
        (cleanName ? docByName.get(normalizeArabicHeaderKey(cleanName)) : undefined) ||
        (cleanName ? docByStripped.get(normalizeDoctorNameForMatch(cleanName)) : undefined) ||
        null;

      if (matched) {
        return { doc: matched, displayName: matched.fullName, willCreate: false };
      }

      const fallbackName = cleanName || (cleanPhone ? `طبيب (${cleanPhone})` : '');
      if (!fallbackName) {
        return { doc: null, displayName: '', willCreate: false };
      }

      if (params.dryRun) {
        return { doc: null, displayName: fallbackName, willCreate: true };
      }

      const specId = await resolveSpecialtyId(rawSpecialty || 'عام', true);
      if (!specId || specId === '__WILL_CREATE__') {
        return { doc: null, displayName: fallbackName, willCreate: false };
      }

      const [createdDoc] = await db
        .insert(doctors)
        .values({
          fullName: fallbackName.slice(0, 160),
          phone: cleanPhone || '',
          specialtyId: specId,
          isActive: true,
        })
        .returning();

      if (createdDoc.phone) {
        docByPhone.set(normalizeArabicDigits(createdDoc.phone).replace(/\s+/g, ''), createdDoc);
      }
      docByName.set(normalizeArabicHeaderKey(createdDoc.fullName), createdDoc);
      docByStripped.set(normalizeDoctorNameForMatch(createdDoc.fullName), createdDoc);

      return { doc: createdDoc, displayName: createdDoc.fullName, willCreate: true };
    };

    const typeArabicLabel: Record<'EARNING' | 'PAYOUT' | 'DEDUCTION', string> = {
      EARNING: 'مستحق / عمولة',
      PAYOUT: 'دفعة مسددة',
      DEDUCTION: 'خصم / مستلزمات',
    };

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const doctorName = (row.doctorName || '').trim();
      const doctorPhone = (row.doctorPhone || '').trim();

      if (!doctorName && !doctorPhone) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الطبيب (أو رقم هاتفه) حقل إجباري',
          preview: { doctorName, amount: row.amount || '' },
        });
        continue;
      }

      // Build ledger entries from the row: supports both single-entry ledger rows
      // and summary rows containing separate earned / paid / deduction columns.
      const entriesToImport: {
        type: 'EARNING' | 'PAYOUT' | 'DEDUCTION';
        amount: number;
        notes: string;
      }[] = [];

      const rawAmount = parseNum(row.amount, Number.NaN);
      const earnedAmt = parseNum(row.earnedAmount, 0);
      const paidAmt = parseNum(row.paidAmount, 0);
      const deductAmt = parseNum(row.deductionAmount, 0);
      const baseNotes = (row.notes || '').trim().slice(0, 500);

      const hasSummaryBreakdown =
        (row.earnedAmount !== undefined && row.earnedAmount !== '') ||
        (row.paidAmount !== undefined && row.paidAmount !== '') ||
        (row.deductionAmount !== undefined && row.deductionAmount !== '');

      if (Number.isFinite(rawAmount) && rawAmount !== 0 && !hasSummaryBreakdown) {
        let resolvedType = normalizeLedgerType(row.type || '');
        if (rawAmount < 0 && !row.type) {
          resolvedType = 'DEDUCTION';
        }
        entriesToImport.push({
          type: resolvedType,
          amount: Math.abs(rawAmount),
          notes: baseNotes,
        });
      } else if (hasSummaryBreakdown) {
        if (earnedAmt > 0) {
          entriesToImport.push({
            type: 'EARNING',
            amount: Math.abs(earnedAmt),
            notes: baseNotes || 'إجمالي مستحقات مستوردة',
          });
        }
        if (deductAmt > 0) {
          entriesToImport.push({
            type: 'DEDUCTION',
            amount: Math.abs(deductAmt),
            notes: baseNotes ? `${baseNotes} (خصومات)` : 'خصومات مستوردة',
          });
        }
        if (paidAmt > 0) {
          entriesToImport.push({
            type: 'PAYOUT',
            amount: Math.abs(paidAmt),
            notes: baseNotes ? `${baseNotes} (مسدد)` : 'دفعات مسددة مستوردة',
          });
        }
        // If summary columns were all 0, fall back to rawAmount if non-zero
        if (entriesToImport.length === 0 && Number.isFinite(rawAmount) && rawAmount !== 0) {
          entriesToImport.push({
            type: rawAmount < 0 && !row.type ? 'DEDUCTION' : normalizeLedgerType(row.type || ''),
            amount: Math.abs(rawAmount),
            notes: baseNotes,
          });
        } else if (
          entriesToImport.length === 0 &&
          earnedAmt === 0 &&
          paidAmt === 0 &&
          deductAmt === 0 &&
          (!Number.isFinite(rawAmount) || rawAmount === 0)
        ) {
          duplicateCount += 1;
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `تم تخطي صف الطبيب (${doctorName || doctorPhone}) لأن جميع المبالغ تساوي 0`,
            preview: { doctorName: doctorName || doctorPhone, amount: '0' },
          });
          continue;
        }
      } else if (Number.isFinite(rawAmount) && rawAmount === 0) {
        // Zero-value row in external summary report: skip gracefully rather than failing
        duplicateCount += 1;
        skippedCount += 1;
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_SKIP',
          message: `تم تخطي صف الطبيب (${doctorName || doctorPhone}) لأن المبلغ يساوي 0`,
          preview: { doctorName: doctorName || doctorPhone, amount: '0' },
        });
        continue;
      }

      if (entriesToImport.length === 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'تعذر قراءة مبلغ الحركة (يجب أن يكون رقماً أكبر من صفر)',
          preview: { doctorName: doctorName || doctorPhone, amount: row.amount || '' },
        });
        continue;
      }

      const docResolved = await resolveOrCreateDoctor(
        doctorName,
        doctorPhone,
        row.specialtyName || ''
      );
      if (!docResolved.displayName || (!params.dryRun && !docResolved.doc)) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: `تعذر مطابقة أو إنشاء ملف الطبيب (${doctorName || doctorPhone})`,
          preview: { doctorName, amount: String(entriesToImport[0].amount) },
        });
        continue;
      }

      const createdAt = parseOptionalDate(row.createdAt) || new Date();
      const dateStr = fmtDate(createdAt);
      const invoiceId = row.invoiceNumber
        ? invByNumber.get(row.invoiceNumber.trim().toLowerCase()) || null
        : null;

      for (const entry of entriesToImport) {
        const docKeyForSig = docResolved.doc?.id || `NEW_DOC:${normalizeDoctorNameForMatch(docResolved.displayName)}`;
        const sig = ledgerSig(
          docKeyForSig,
          entry.type,
          entry.amount,
          dateStr,
          entry.notes,
          invoiceId || ''
        );
        const match = existingBySig.get(sig) || null;

        if (match) {
          duplicateCount += 1;
          if (params.duplicatePolicy === 'SKIP') {
            skippedCount += 1;
            previewRows.push({
              rowNumber,
              status: 'DUPLICATE_SKIP',
              message: `الحركة مسجلة مسبقاً للطبيب (${docResolved.displayName}) — سيتم التخطي`,
              preview: {
                doctorName: docResolved.displayName,
                type: typeArabicLabel[entry.type],
                amount: String(entry.amount),
                createdAt: dateStr,
              },
            });
            continue;
          }
          if (!params.dryRun) {
            await db
              .update(doctorLedgers)
              .set({
                invoiceId: invoiceId ?? match.invoiceId,
                notes: entry.notes || match.notes,
              })
              .where(eq(doctorLedgers.id, match.id));
            updatedCount += 1;
          }
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_UPDATE',
            message: `الحركة مسجلة مسبقاً للطبيب (${docResolved.displayName}) — سيتم تحديثها`,
            preview: {
              doctorName: docResolved.displayName,
              type: typeArabicLabel[entry.type],
              amount: String(entry.amount),
              createdAt: dateStr,
            },
          });
        } else {
          validNewCount += 1;
          if (!params.dryRun && docResolved.doc) {
            const [created] = await db
              .insert(doctorLedgers)
              .values({
                doctorId: docResolved.doc.id,
                invoiceId,
                type: entry.type,
                amount: entry.amount,
                notes: entry.notes || null,
                createdAt,
              })
              .returning();
            existingBySig.set(sig, created);
            insertedCount += 1;
          }
          previewRows.push({
            rowNumber,
            status: 'NEW',
            message: docResolved.willCreate
              ? `${typeArabicLabel[entry.type]} جاهز للإضافة (سيتم إنشاء ملف للطبيب "${docResolved.displayName}" تلقائياً)`
              : `${typeArabicLabel[entry.type]} جاهز للإضافة`,
            preview: {
              doctorName: docResolved.displayName,
              type: typeArabicLabel[entry.type],
              amount: String(entry.amount),
              createdAt: dateStr,
            },
          });
        }
      }
    }
  } else if (params.moduleKey === 'users') {
    const existing = await db.select().from(users);
    const byEmail = new Map(
      existing
        .filter((u) => u.email)
        .map((u) => [u.email!.trim().toLowerCase(), u])
    );
    const byPhone = new Map(
      existing.filter((u) => u.phone).map((u) => [u.phone!.trim(), u])
    );
    const byName = new Map(
      existing.map((u) => [normalizeArabicHeaderKey(u.fullName), u])
    );

    const ALLOWED_IMPORT_ROLES = new Set([
      'MANAGER',
      'RECEPTIONIST',
      'ACCOUNTANT',
      'DOCTOR',
      'INVENTORY',
      'HR',
      'NURSE',
      'STAFF',
    ]);

    const normalizeRole = (rawRole: string): string => {
      const upper = rawRole.trim().toUpperCase();
      if (ALLOWED_IMPORT_ROLES.has(upper)) return upper;
      const ar = normalizeArabicHeaderKey(rawRole);
      if (ar.includes('مدير') || ar.includes('manager')) return 'MANAGER';
      if (ar.includes('محاسب') || ar.includes('حسابات') || ar.includes('account')) return 'ACCOUNTANT';
      if (ar.includes('استقبال') || ar.includes('recept')) return 'RECEPTIONIST';
      if (ar.includes('طبيب') || ar.includes('دكتور') || ar.includes('doctor')) return 'DOCTOR';
      if (ar.includes('مخزن') || ar.includes('مشتريات') || ar.includes('invent')) return 'INVENTORY';
      if (ar.includes('بشريه') || ar.includes('hr')) return 'HR';
      if (ar.includes('تمريض') || ar.includes('ممرض') || ar.includes('nurse')) return 'NURSE';
      return 'RECEPTIONIST';
    };

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const fullName = row.fullName || '';

      if (!fullName) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'الاسم الكامل للموظف حقل إجباري',
          preview: { fullName, email: row.email || '', phone: row.phone || '' },
        });
        continue;
      }

      const email = row.email ? row.email.trim().toLowerCase() : null;
      const phone = row.phone ? row.phone.trim() : null;
      const role = normalizeRole(row.role || 'RECEPTIONIST');
      const baseSalary = Math.max(0, parseNum(row.baseSalary, 0));

      const match =
        (email ? byEmail.get(email) : undefined) ||
        (phone ? byPhone.get(phone) : undefined) ||
        byName.get(normalizeArabicHeaderKey(fullName)) ||
        null;

      if (match) {
        duplicateCount += 1;
        // Security safeguard: never overwrite active actor or SUPER_ADMIN role via bulk import
        if (
          params.duplicatePolicy === 'SKIP' ||
          match.id === params.actorUserId
        ) {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message:
              match.id === params.actorUserId
                ? 'حسابك الحالي محمي من التعديل الجماعي — سيتم التخطي'
                : `الموظف (${match.fullName}) مسجل مسبقاً — سيتم التخطي`,
            preview: { fullName, email: email || '', phone: phone || '', role: match.role },
          });
          continue;
        }
        if (!params.dryRun) {
          await db
            .update(users)
            .set({
              fullName,
              email: email || match.email,
              phone: phone || match.phone,
              role: match.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : role,
              department: row.department || match.department,
              jobTitle: row.jobTitle || match.jobTitle,
              biometricId: row.biometricId || match.biometricId,
              baseSalary: row.baseSalary ? baseSalary : match.baseSalary,
              isActive: row.isActive
                ? parseBool(row.isActive, match.isActive)
                : match.isActive,
              updatedAt: new Date(),
            })
            .where(eq(users.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الموظف (${match.fullName}) مسجل مسبقاً — سيتم تحديث بياناته`,
          preview: { fullName, email: email || '', phone: phone || '', baseSalary: String(baseSalary) },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun) {
          const [created] = await db
            .insert(users)
            .values({
              fullName,
              email,
              phone,
              role,
              department: row.department || null,
              jobTitle: row.jobTitle || null,
              biometricId: row.biometricId || null,
              baseSalary,
              isActive: parseBool(row.isActive, true),
            })
            .returning();
          if (created.email) byEmail.set(created.email.toLowerCase(), created);
          if (created.phone) byPhone.set(created.phone, created);
          byName.set(normalizeArabicHeaderKey(created.fullName), created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: 'موظف جديد جاهز للإضافة',
          preview: { fullName, department: row.department || '', role, baseSalary: String(baseSalary) },
        });
      }
    }
  } else if (params.moduleKey === 'hr_payroll') {
    const [existingHrExpenses, existingSafes, existingCats] = await Promise.all([
      db.select().from(expenses).where(like(expenses.description, '%[HR_%')),
      db.select().from(safes),
      db.select().from(expenseCategories),
    ]);

    let payrollCategory =
      existingCats.find((c) => c.name === 'الرواتب والسلف والمكافآت') || null;
    if (!payrollCategory && !params.dryRun) {
      const [createdCat] = await db
        .insert(expenseCategories)
        .values({ name: 'الرواتب والسلف والمكافآت', isActive: true })
        .returning();
      payrollCategory = createdCat;
    }

    const safeByName = new Map(
      existingSafes.map((s) => [normalizeArabicHeaderKey(s.name), s])
    );
    const defaultSafe =
      existingSafes.find((s) => s.isActive) || existingSafes[0] || null;

    const byVoucherNo = new Map(
      existingHrExpenses.map((e) => [e.voucherNo.trim().toLowerCase(), e])
    );
    const payrollSig = (
      emp: string,
      pType: string,
      amt: number,
      dateIso: string
    ) => `${normalizeArabicHeaderKey(emp)}::${pType}::${amt.toFixed(2)}::${dateIso}`;
    const bySig = new Map<string, typeof expenses.$inferSelect>();
    for (const ex of existingHrExpenses) {
      const m = (ex.description || '').match(/\[HR_(SALARY|ADVANCE|BONUS):([^\]]+)\]/);
      if (m) {
        bySig.set(payrollSig(m[2], m[1], Number(ex.amount || 0), fmtDate(ex.expenseDate)), ex);
      }
    }

    const normalizePayrollType = (rawType: string): 'SALARY' | 'ADVANCE' | 'BONUS' => {
      const t = normalizeArabicHeaderKey(rawType);
      if (t.includes('advance') || t.includes('سلف')) return 'ADVANCE';
      if (t.includes('bonus') || t.includes('مكاف') || t.includes('حافز') || t.includes('بدل')) {
        return 'BONUS';
      }
      return 'SALARY';
    };

    const typeLabels: Record<'SALARY' | 'ADVANCE' | 'BONUS', string> = {
      ADVANCE: 'سلفة موظف',
      SALARY: 'صرف راتب',
      BONUS: 'حافز ومكافأة',
    };

    const allocatePayrollVoucher = await createExpenseVoucherAllocator(db);

    for (let i = 0; i < normalizedRows.length; i++) {
      const row = normalizedRows[i];
      const rowNumber = i + 2;
      const employeeName = row.employeeName || '';
      const amount = parseNum(row.amount, -1);

      if (!employeeName || amount <= 0) {
        errorCount += 1;
        previewRows.push({
          rowNumber,
          status: 'ERROR',
          message: 'اسم الموظف والمبلغ (> 0) حقول إجبارية',
          preview: { employeeName, amount: row.amount || '' },
        });
        continue;
      }

      const paymentType = normalizePayrollType(row.paymentType || 'SALARY');
      const expenseDate = parseOptionalDate(row.expenseDate) || new Date();
      const dateStr = fmtDate(expenseDate);
      const voucherNo = row.voucherNo || allocatePayrollVoucher();
      const matchedSafe = row.safeName
        ? safeByName.get(normalizeArabicHeaderKey(row.safeName)) || defaultSafe
        : defaultSafe;

      const tag = `[HR_${paymentType}:${employeeName}]`;
      const description = `${tag} ${typeLabels[paymentType]}: ${employeeName}${
        row.notes ? ` - ${row.notes}` : ''
      }`;
      const sig = payrollSig(employeeName, paymentType, amount, dateStr);

      const match =
        (row.voucherNo ? byVoucherNo.get(row.voucherNo.toLowerCase()) : undefined) ||
        bySig.get(sig) ||
        null;

      if (match) {
        duplicateCount += 1;
        if (params.duplicatePolicy === 'SKIP') {
          skippedCount += 1;
          previewRows.push({
            rowNumber,
            status: 'DUPLICATE_SKIP',
            message: `الحركة مسجلة مسبقاً للموظف (${employeeName}) — سيتم التخطي`,
            preview: { employeeName, paymentType, amount: String(amount), expenseDate: dateStr },
          });
          continue;
        }
        if (!params.dryRun && payrollCategory) {
          await db
            .update(expenses)
            .set({
              amount,
              description,
              expenseDate,
              categoryId: payrollCategory.id,
              safeId: matchedSafe ? matchedSafe.id : match.safeId,
            })
            .where(eq(expenses.id, match.id));
          updatedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'DUPLICATE_UPDATE',
          message: `الحركة مسجلة مسبقاً للموظف (${employeeName}) — سيتم تحديثها`,
          preview: { employeeName, paymentType, amount: String(amount), expenseDate: dateStr },
        });
      } else {
        validNewCount += 1;
        if (!params.dryRun && payrollCategory) {
          const [created] = await db
            .insert(expenses)
            .values({
              voucherNo,
              categoryId: payrollCategory.id,
              safeId: matchedSafe ? matchedSafe.id : null,
              amount,
              description,
              expenseDate,
              recordedById: params.actorUserId || null,
            })
            .returning();
          byVoucherNo.set(created.voucherNo.toLowerCase(), created);
          bySig.set(sig, created);
          insertedCount += 1;
        }
        previewRows.push({
          rowNumber,
          status: 'NEW',
          message: `${typeLabels[paymentType]} جديد جاهز للإضافة`,
          preview: { employeeName, paymentType, amount: String(amount), expenseDate: dateStr },
        });
      }
    }
  }

  return {
    module: params.moduleKey,
    dryRun: params.dryRun,
    duplicatePolicy: params.duplicatePolicy,
    totalRows: normalizedRows.length,
    validNewCount,
    duplicateCount,
    errorCount,
    insertedCount,
    updatedCount,
    skippedCount,
    rows: previewRows.slice(0, 200),
  };
}

// ============================================================================
// BACKUP VALIDATOR & TRANSACTIONAL RESTORER
// ============================================================================

const IMPORTABLE_TABLE_KEYS = new Set<ImportableModuleKey>([
  'patients',
  'patient_debts',
  'specialties',
  'services',
  'doctors',
  'invoices',
  'payments',
  'expenses',
  'doctor_ledgers',
  'users',
  'hr_payroll',
  'inventory_items',
  'departments',
  'clinic_rooms',
  'expense_categories',
  'fixed_assets',
]);

const EXTERNAL_TABLE_KEY_ALIASES: Record<string, string> = {
  items: 'inventory_items',
  inventory: 'inventory_items',
  rooms: 'clinic_rooms',
  assets: 'fixed_assets',
  employees: 'users',
  staff: 'users',
  payroll: 'hr_payroll',
  salaries: 'hr_payroll',
  advances: 'hr_payroll',
  dues: 'doctor_ledgers',
  doctor_dues: 'doctor_ledgers',
  doctor_payouts: 'doctor_ledgers',
  commissions: 'doctor_ledgers',
  debts: 'patient_debts',
  receivables: 'patient_debts',
  patient_receivables: 'patient_debts',
  expense: 'expenses',
  vouchers: 'expenses',
  disbursements: 'expenses',
};

function extractNormalizedBackupTables(
  rawBackup: unknown,
  fileName?: string
): {
  docMeta: Record<string, unknown>;
  normalizedTables: Record<string, Record<string, unknown>[]>;
  isExternalFormat: boolean;
  warnings: string[];
  rawTablesForChecksum: Record<string, Record<string, unknown>[]> | null;
} {
  const warnings: string[] = [];

  if (!rawBackup || typeof rawBackup !== 'object') {
    throw new Error('ملف النسخة الاحتياطية غير صالح (يجب أن يكون ملف JSON صحيح)');
  }

  // Case 1: Root JSON Array (external program export — objects OR [[key, val], ...] tuples)
  if (Array.isArray(rawBackup)) {
    const rows = normalizeExternalJsonRows(rawBackup);
    if (rows.length === 0) {
      throw new Error('الملف لا يحتوي على أي سجلات بيانات صالحة');
    }
    const detected = detectExternalModuleKey(rows, fileName);
    if (!detected) {
      throw new Error(
        'تعذر التعرف تلقائياً على نوع بيانات هذا الملف الخارجي. يرجى استخدام تبويب "استيراد بيانات" وتحديد القسم المستهدف يدوياً.'
      );
    }
    const tableLabel =
      BACKUP_TABLES.find((t) => t.key === detected)?.label || detected;
    warnings.push(
      `تم اكتشاف ملف تصدير خارجي (قسم: ${tableLabel}) وتم تحويل تنسيقه تلقائياً ليتوافق مع قاعدة بيانات النظام.`
    );
    return {
      docMeta: {
        schemaVersion: 'external-json',
        centerName: 'ملف خارجي',
        createdBy: 'استيراد خارجي',
      },
      normalizedTables: { [detected]: rows },
      isExternalFormat: true,
      warnings,
      rawTablesForChecksum: null,
    };
  }

  const doc = rawBackup as Record<string, unknown>;

  // Case 2: Native ERP backup with doc.tables
  if (doc.tables && typeof doc.tables === 'object' && !Array.isArray(doc.tables)) {
    const rawTables = doc.tables as Record<string, unknown>;
    const normalizedTables: Record<string, Record<string, unknown>[]> = {};
    for (const [k, v] of Object.entries(rawTables)) {
      if (!Array.isArray(v)) {
        warnings.push(`تم تجاهل الجدول (${k}) لعدم صلاحية تنسيقه`);
        continue;
      }
      // Preserve native objects directly for SHA-256 checksum; convert tuple entries if any
      const hasTupleRows = v.some((item) => Array.isArray(item));
      normalizedTables[k] = hasTupleRows
        ? normalizeExternalJsonRows(v)
        : (v as Record<string, unknown>[]);
    }
    return {
      docMeta: doc,
      normalizedTables,
      isExternalFormat: false,
      warnings,
      rawTablesForChecksum: normalizedTables,
    };
  }

  // Case 3: Multi-table external object ({ doctors: [...], patients: [...] } or { data: { ... } })
  const container =
    doc.data && typeof doc.data === 'object' && !Array.isArray(doc.data)
      ? (doc.data as Record<string, unknown>)
      : doc;

  const validTableKeySet = new Set([
    ...BACKUP_TABLES.map((t) => t.key),
    'hr_payroll',
  ]);
  const normalizedTables: Record<string, Record<string, unknown>[]> = {};

  for (const [rawKey, val] of Object.entries(container)) {
    if (!Array.isArray(val)) continue;
    const mappedKey =
      EXTERNAL_TABLE_KEY_ALIASES[rawKey.toLowerCase()] || rawKey;
    if (validTableKeySet.has(mappedKey)) {
      normalizedTables[mappedKey] = normalizeExternalJsonRows(val);
    }
  }

  if (Object.keys(normalizedTables).length > 0) {
    warnings.push(
      'تم اكتشاف ملف نسخة خارجية بصيغة JSON وتم تهيئة جداوله تلقائياً للاستعادة.'
    );
    return {
      docMeta: {
        ...doc,
        schemaVersion: String(doc.schemaVersion || 'external-json'),
        centerName:
          typeof doc.centerName === 'string' ? doc.centerName : 'ملف خارجي',
        createdBy:
          typeof doc.createdBy === 'string' ? doc.createdBy : 'استيراد خارجي',
      },
      normalizedTables,
      isExternalFormat: true,
      warnings,
      rawTablesForChecksum: null,
    };
  }

  // Case 4: Single-module wrapped payload like { rows: [...] } or { data: [...] }
  const wrappedRows = normalizeExternalJsonRows(doc);
  if (wrappedRows.length > 0) {
    const detected = detectExternalModuleKey(wrappedRows, fileName);
    if (detected) {
      const tableLabel =
        BACKUP_TABLES.find((t) => t.key === detected)?.label || detected;
      warnings.push(
        `تم اكتشاف ملف تصدير خارجي (قسم: ${tableLabel}) وتم تحويل تنسيقه تلقائياً ليتوافق مع قاعدة بيانات النظام.`
      );
      return {
        docMeta: {
          ...doc,
          schemaVersion: 'external-json',
          centerName:
            typeof doc.centerName === 'string' ? doc.centerName : 'ملف خارجي',
          createdBy:
            typeof doc.createdBy === 'string' ? doc.createdBy : 'استيراد خارجي',
        },
        normalizedTables: { [detected]: wrappedRows },
        isExternalFormat: true,
        warnings,
        rawTablesForChecksum: null,
      };
    }
  }

  throw new Error(
    'ملف النسخة الاحتياطية لا يحتوي على قسم الجداول (tables) أو بيانات متوافقة مع النظام'
  );
}

function shouldRestoreViaSmartImporter(
  tableKey: string,
  rows: Record<string, unknown>[]
): tableKey is ImportableModuleKey {
  if (!IMPORTABLE_TABLE_KEYS.has(tableKey as ImportableModuleKey)) {
    return false;
  }
  if (rows.length === 0) return false;
  // External exports typically omit internal UUID `id` or use Arabic / external column headers
  const sample = rows.slice(0, 10);
  const missingIdCount = sample.filter(
    (r) => !r || typeof r !== 'object' || !r.id
  ).length;
  return missingIdCount > 0;
}

export async function validateBackupDocument(
  rawBackup: unknown,
  fileName?: string
): Promise<BackupValidationPayload> {
  const extracted = extractNormalizedBackupTables(rawBackup, fileName);
  const { docMeta, normalizedTables, warnings, rawTablesForChecksum } = extracted;

  let totalRecords = 0;
  for (const rows of Object.values(normalizedTables)) {
    totalRecords += rows.length;
  }

  if (totalRecords > MAX_RESTORE_TOTAL_ROWS) {
    throw new Error(
      `حجم النسخة الاحتياطية يتجاوز الحد الأقصى المسموح (${MAX_RESTORE_TOTAL_ROWS} سجل)`
    );
  }

  let checksumVerified = false;
  if (
    rawTablesForChecksum &&
    typeof docMeta.checksum === 'string' &&
    docMeta.checksum.trim()
  ) {
    const computed = computeBackupChecksum(rawTablesForChecksum);
    checksumVerified = computed === docMeta.checksum.trim();
    if (!checksumVerified) {
      warnings.push(
        'تحذير أمني: بصمة التحقق الرقمية (SHA-256) غير مطابقة — ربما تم تعديل الملف يدوياً بعد التصدير.'
      );
    }
  } else {
    warnings.push(
      'ملف النسخة لا يحتوي على بصمة تحقق SHA-256 (ملف من برنامج خارجي أو نسخة يدوية).'
    );
  }

  const tableSummaries: BackupValidationPayload['tables'] = [];
  for (const descItem of BACKUP_TABLES) {
    if (!(descItem.key in normalizedTables)) continue;
    const backupRows = normalizedTables[descItem.key] || [];
    let currentCount = 0;
    try {
      const [c] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(descItem.table);
      currentCount = Number(c?.count || 0);
    } catch {
      currentCount = 0;
    }
    tableSummaries.push({
      key: descItem.key,
      label: descItem.label,
      backupCount: backupRows.length,
      currentCount,
    });
  }

  if ('hr_payroll' in normalizedTables) {
    let currentCount = 0;
    try {
      const [c] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(expenses)
        .where(like(expenses.description, '%[HR_%'));
      currentCount = Number(c?.count || 0);
    } catch {
      currentCount = 0;
    }
    tableSummaries.push({
      key: 'hr_payroll',
      label: 'السلف والمرتبات',
      backupCount: normalizedTables.hr_payroll.length,
      currentCount,
    });
  }

  if (tableSummaries.length === 0) {
    throw new Error('لم يتم العثور على أي جداول متوافقة مع قاعدة بيانات النظام داخل الملف');
  }

  return {
    valid: true,
    checksumVerified,
    version: String(docMeta.schemaVersion || '1.0'),
    createdAt: typeof docMeta.createdAt === 'string' ? docMeta.createdAt : '',
    centerName: typeof docMeta.centerName === 'string' ? docMeta.centerName : 'غير محدد',
    createdBy: typeof docMeta.createdBy === 'string' ? docMeta.createdBy : 'غير محدد',
    totalRecords,
    tables: tableSummaries,
    warnings,
  };
}

function hydrateRowDates(
  descItem: BackupTableDescriptor,
  rawRow: Record<string, unknown>
): Record<string, unknown> {
  const validColumnNames = new Set(Object.keys(descItem.table));
  const clean: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(rawRow)) {
    if (!validColumnNames.has(k)) continue;
    if (descItem.key === 'users' && k === 'passwordHash') {
      // Never overwrite or inject password hashes during restore
      continue;
    }
    if (descItem.dateColumns.includes(k)) {
      if (v === null || v === undefined || v === '') {
        clean[k] = null;
      } else {
        const d = new Date(String(v));
        clean[k] = Number.isNaN(d.getTime()) ? null : d;
      }
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export async function restoreFromBackupDocument(params: {
  rawBackup: unknown;
  fileName?: string;
  mode: 'MERGE' | 'REPLACE';
  selectedTables?: string[];
  allowUnverifiedChecksum?: boolean;
  actorUserId: string;
}): Promise<{
  mode: 'MERGE' | 'REPLACE';
  restoredTables: number;
  restoredRecords: number;
  skippedRecords: number;
}> {
  const validation = await validateBackupDocument(
    params.rawBackup,
    params.fileName
  );
  if (!validation.checksumVerified && !params.allowUnverifiedChecksum) {
    throw new Error(
      'فشل التحقق من بصمة النسخة الاحتياطية (SHA-256). يرجى تفعيل خيار السماح بالاستعادة لملفات النسخ الخارجية أو استخدام ملف أصلي.'
    );
  }

  const { normalizedTables } = extractNormalizedBackupTables(
    params.rawBackup,
    params.fileName
  );

  const tablesToRestore = BACKUP_TABLES.filter((t) => {
    if (!(t.key in normalizedTables)) return false;
    if (params.selectedTables && params.selectedTables.length > 0) {
      return params.selectedTables.includes(t.key);
    }
    return true;
  });

  let restoredRecords = 0;
  let skippedRecords = 0;

  // Separate external-format importable tables (without internal UUIDs/FKs)
  // from native DB-snapshot tables so foreign keys like specialtyId resolve cleanly.
  const externalTables: {
    descItem: BackupTableDescriptor | null;
    moduleKey: ImportableModuleKey;
    rows: Record<string, unknown>[];
  }[] = [];
  const nativeTables: BackupTableDescriptor[] = [];

  for (const descItem of tablesToRestore) {
    const rows = Array.isArray(normalizedTables[descItem.key])
      ? normalizedTables[descItem.key]
      : [];
    if (shouldRestoreViaSmartImporter(descItem.key, rows)) {
      externalTables.push({
        descItem,
        moduleKey: descItem.key as ImportableModuleKey,
        rows,
      });
    } else {
      nativeTables.push(descItem);
    }
  }

  const includeHrPayroll =
    'hr_payroll' in normalizedTables &&
    (!params.selectedTables ||
      params.selectedTables.length === 0 ||
      params.selectedTables.includes('hr_payroll'));
  if (includeHrPayroll && Array.isArray(normalizedTables.hr_payroll)) {
    externalTables.push({
      descItem: null,
      moduleKey: 'hr_payroll',
      rows: normalizedTables.hr_payroll,
    });
  }

  // 1. Restore native ERP backup tables transactionally
  if (nativeTables.length > 0) {
    await db.transaction(async (tx) => {
      if (params.mode === 'REPLACE') {
        const reverseOrder = [...nativeTables].reverse();
        for (const descItem of reverseOrder) {
          if (descItem.protectedFromReplace) continue;
          await tx.delete(descItem.table);
        }
      }

      for (const descItem of nativeTables) {
        const rows = Array.isArray(normalizedTables[descItem.key])
          ? normalizedTables[descItem.key]
          : [];
        if (rows.length === 0) continue;

        for (const rawRow of rows) {
          const objRow = convertExternalRowEntry(rawRow);
          if (!objRow) {
            skippedRecords += 1;
            continue;
          }
          const hydrated = hydrateRowDates(descItem, objRow);
          if (!hydrated.id) {
            skippedRecords += 1;
            continue;
          }

          // Protect currently signed-in admin from accidental overwrite/lockout
          if (descItem.key === 'users' && hydrated.id === params.actorUserId) {
            skippedRecords += 1;
            continue;
          }

          try {
            await tx.transaction(async (sp) => {
              if (params.mode === 'MERGE') {
                const updateCols: Record<string, unknown> = { ...hydrated };
                delete updateCols.id;
                if (Object.keys(updateCols).length > 0) {
                  await sp
                    .insert(descItem.table)
                    .values(hydrated)
                    .onConflictDoUpdate({
                      target: descItem.table.id,
                      set: updateCols,
                    });
                } else {
                  await sp
                    .insert(descItem.table)
                    .values(hydrated)
                    .onConflictDoNothing();
                }
              } else {
                await sp
                  .insert(descItem.table)
                  .values(hydrated)
                  .onConflictDoNothing();
              }
            });
            restoredRecords += 1;
          } catch {
            skippedRecords += 1;
          }
        }
      }
    });
  }

  // 2. Restore external-format tables via Smart Module Importer (auto-maps Arabic headers & FKs)
  for (const ext of externalTables) {
    if (
      params.mode === 'REPLACE' &&
      ext.descItem &&
      !ext.descItem.protectedFromReplace
    ) {
      try {
        await db.delete(ext.descItem.table);
      } catch {
        // Table may have referencing child rows; fall back to MERGE/UPDATE cleanly
      }
    }
    const importRes = await runModuleImport({
      moduleKey: ext.moduleKey,
      rawRows: ext.rows,
      dryRun: false,
      duplicatePolicy: 'UPDATE',
      actorUserId: params.actorUserId,
    });
    restoredRecords += importRes.insertedCount + importRes.updatedCount;
    skippedRecords += importRes.skippedCount + importRes.errorCount;
  }

  return {
    mode: params.mode,
    restoredTables: tablesToRestore.length + (includeHrPayroll ? 1 : 0),
    restoredRecords,
    skippedRecords,
  };
}
