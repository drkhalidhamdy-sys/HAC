import { NextResponse } from 'next/server';
import { desc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  appointments,
  auditLogs,
  centerSettings,
  deletedLogs,
  doctors,
  expenses,
  governmentCivilDefense,
  governmentLicenses,
  governmentMedicalWaste,
  governmentSignagePermits,
  governmentTaxFilings,
  governmentTaxInsurance,
  inventoryItems,
  invoices,
  patientConsents,
  patientMedicalEntries,
  patients,
  refunds,
  retroactiveRequests,
  safes,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { SYSTEM_NAVIGATION } from '@/lib/navigation';
import { sanitizeAnnouncements } from '@/lib/announcements';

export type NotificationSeverity = 'urgent' | 'warning' | 'info';

export interface NotificationItem {
  id: string;
  moduleId: string;
  moduleLabel: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  createdAt: string;
  actionHref?: string;
  actionLabel?: string;
  source: 'system' | 'custom' | 'announcement';
  createdBy?: string;
  isRead: boolean;
}

interface CustomNotificationRecord {
  id: string;
  moduleId: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  actionHref?: string;
  createdBy: string;
  createdAt: string;
}

const MODULE_LABELS = new Map(
  SYSTEM_NAVIGATION.map((m) => [m.id, m.label])
);

function getModuleLabel(modId: string): string {
  if (modId === 'all') return 'جميع الأقسام';
  return MODULE_LABELS.get(modId) || modId;
}

function sanitizeCustomNotifications(raw: unknown): CustomNotificationRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomNotificationRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const message = typeof obj.message === 'string' ? obj.message.trim() : '';
    const moduleId =
      typeof obj.moduleId === 'string' ? obj.moduleId.trim() : 'all';
    const severity: NotificationSeverity =
      obj.severity === 'urgent' || obj.severity === 'warning'
        ? obj.severity
        : 'info';
    if (!id || !title || !message) continue;
    out.push({
      id,
      moduleId,
      title,
      message,
      severity,
      actionHref:
        typeof obj.actionHref === 'string' && obj.actionHref.startsWith('/')
          ? obj.actionHref
          : undefined,
      createdBy:
        typeof obj.createdBy === 'string' && obj.createdBy.trim()
          ? obj.createdBy.trim()
          : 'الإدارة',
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return out;
}

function formatMoney(val: number): string {
  return `EGP ${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const requestedModule = (searchParams.get('module') || 'all').trim();

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0
    );
    const soonThreshold = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);

    const [
      appointmentRows,
      invoiceRows,
      inventoryRows,
      licenseRows,
      doctorRows,
      patientRows,
      safeRows,
      expenseRows,
      refundRows,
      auditRows,
      deletedRows,
      settingsRow,
      pendingConsentRows,
      pendingMedicalRows,
      govTaxInsuranceRows,
      govSignageRows,
      govCivilDefenseRows,
      govMedicalWasteRows,
      govTaxFilingRows,
      pendingRetroRows,
      blockedPeriodAuditRows,
    ] = await Promise.all([
      db.query.appointments.findMany({
        with: { patient: true, doctor: true, specialty: true },
        orderBy: [desc(appointments.appointmentDate)],
        limit: 40,
      }),
      db.query.invoices.findMany({
        with: { patient: true },
        orderBy: [desc(invoices.createdAt)],
        limit: 60,
      }),
      db.select().from(inventoryItems).where(eq(inventoryItems.isActive, true)),
      db.select().from(governmentLicenses),
      db.query.doctors.findMany({
        where: eq(doctors.isActive, true),
        with: { specialty: true },
      }),
      db
        .select()
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(40),
      db.select().from(safes).where(eq(safes.isActive, true)),
      db.select().from(expenses).orderBy(desc(expenses.expenseDate)).limit(20),
      db.select().from(refunds).orderBy(desc(refunds.createdAt)).limit(15),
      db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(15),
      db
        .select()
        .from(deletedLogs)
        .orderBy(desc(deletedLogs.deletedAt))
        .limit(10),
      db
        .select()
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          id: patientConsents.id,
          title: patientConsents.title,
          patientName: patients.fullName,
          createdAt: patientConsents.createdAt,
        })
        .from(patientConsents)
        .leftJoin(patients, eq(patientConsents.patientId, patients.id))
        .where(eq(patientConsents.status, 'PENDING'))
        .orderBy(desc(patientConsents.createdAt))
        .limit(10),
      db
        .select({
          id: patientMedicalEntries.id,
          title: patientMedicalEntries.title,
          category: patientMedicalEntries.category,
          patientName: patients.fullName,
          createdAt: patientMedicalEntries.createdAt,
        })
        .from(patientMedicalEntries)
        .leftJoin(patients, eq(patientMedicalEntries.patientId, patients.id))
        .where(eq(patientMedicalEntries.status, 'PENDING'))
        .orderBy(desc(patientMedicalEntries.createdAt))
        .limit(10),
      db.select().from(governmentTaxInsurance),
      db.select().from(governmentSignagePermits),
      db.select().from(governmentCivilDefense),
      db.select().from(governmentMedicalWaste),
      db.select().from(governmentTaxFilings),
      db
        .select({
          id: retroactiveRequests.id,
          requestNumber: retroactiveRequests.requestNumber,
          entityType: retroactiveRequests.entityType,
          effectiveDate: retroactiveRequests.effectiveDate,
          amount: retroactiveRequests.amount,
          reason: retroactiveRequests.reason,
          createdAt: retroactiveRequests.createdAt,
          requesterName: users.fullName,
        })
        .from(retroactiveRequests)
        .leftJoin(users, eq(retroactiveRequests.requestedById, users.id))
        .where(eq(retroactiveRequests.status, 'PENDING'))
        .orderBy(desc(retroactiveRequests.createdAt))
        .limit(15),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          entity: auditLogs.entity,
          createdAt: auditLogs.createdAt,
          userName: users.fullName,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.userId, users.id))
        .where(
          inArray(auditLogs.action, [
            'BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE',
            'BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE',
            'BLOCKED_LOCKED_PERIOD_INVOICE_CREATE',
            'BLOCKED_LOCKED_PERIOD_INVOICE_EDIT',
          ])
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(10),
    ]);

    const widgets =
      auth.dbUser.dashboardWidgets &&
      typeof auth.dbUser.dashboardWidgets === 'object' &&
      !Array.isArray(auth.dbUser.dashboardWidgets)
        ? (auth.dbUser.dashboardWidgets as Record<string, unknown>)
        : {};

    const readSet = new Set<string>(
      Array.isArray(widgets.readNotificationIds)
        ? widgets.readNotificationIds.filter(
            (x): x is string => typeof x === 'string'
          )
        : []
    );
    const dismissedSet = new Set<string>(
      Array.isArray(widgets.dismissedNotificationIds)
        ? widgets.dismissedNotificationIds.filter(
            (x): x is string => typeof x === 'string'
          )
        : []
    );

    const templates =
      settingsRow[0]?.printTemplates &&
      typeof settingsRow[0].printTemplates === 'object' &&
      !Array.isArray(settingsRow[0].printTemplates)
        ? (settingsRow[0].printTemplates as Record<string, unknown>)
        : {};

    const customList = sanitizeCustomNotifications(templates.centerNotifications);
    const announcementList = sanitizeAnnouncements(templates.centerAnnouncements);
    const receptionSchedule = Array.isArray(templates.receptionSchedule)
      ? templates.receptionSchedule
      : [];

    const allItems: Omit<NotificationItem, 'isRead'>[] = [];

    // 0. Management Announcements linked to Notifications
    for (const ann of announcementList) {
      allItems.push({
        id: `ann_${ann.id}`,
        moduleId: ann.targetModuleId,
        moduleLabel: getModuleLabel(ann.targetModuleId),
        title: `تعميم إداري: ${ann.title}`,
        message: ann.body,
        severity: ann.severity,
        createdAt: ann.createdAt,
        actionHref: '/dashboard/management/announcements',
        actionLabel: 'فتح التعميمات',
        source: 'announcement',
        createdBy: ann.createdBy,
      });
    }

    // 1. Custom Notifications created by staff
    for (const c of customList) {
      allItems.push({
        id: `custom_${c.id}`,
        moduleId: c.moduleId,
        moduleLabel: getModuleLabel(c.moduleId),
        title: c.title,
        message: c.message,
        severity: c.severity,
        createdAt: c.createdAt,
        actionHref: c.actionHref,
        actionLabel: c.actionHref ? 'فتح الشاشة المرتبطة' : undefined,
        source: 'custom',
        createdBy: c.createdBy,
      });
    }

    // 2. Appointments & Reception Alerts
    for (const apt of appointmentRows) {
      const aptDate = new Date(apt.appointmentDate);
      if (
        aptDate >= startOfToday &&
        (apt.status === 'SCHEDULED' ||
          apt.status === 'ARRIVED' ||
          apt.status === 'IN_PROGRESS')
      ) {
        const patientName = apt.patient?.fullName || 'مريض';
        const docName = apt.doctor?.fullName || 'طبيب';
        const statusLabel =
          apt.status === 'ARRIVED'
            ? 'وصل المريض وفي الانتظار'
            : apt.status === 'IN_PROGRESS'
            ? 'داخل العيادة الآن'
            : `موعد محجوز الساعة ${apt.timeSlot}`;
        allItems.push({
          id: `apt_${apt.id}_${apt.status}`,
          moduleId: 'appointments',
          moduleLabel: getModuleLabel('appointments'),
          title: `متابعة استقبال: ${patientName}`,
          message: `${statusLabel} — د. ${docName} (${apt.specialty?.name || 'عيادة'})`,
          severity: apt.status === 'ARRIVED' ? 'warning' : 'info',
          createdAt: apt.createdAt.toISOString(),
          actionHref: '/dashboard/appointments/waiting-list',
          actionLabel: 'قائمة الانتظار',
          source: 'system',
        });
      }
    }

    if (receptionSchedule.length === 0) {
      allItems.push({
        id: 'apt_schedule_empty',
        moduleId: 'appointments',
        moduleLabel: getModuleLabel('appointments'),
        title: 'جدول ورديات الاستقبال غير مكتمل',
        message: 'لم يتم تعيين ورديات الأسبوع لموظفي الاستقبال بعد.',
        severity: 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/appointments/schedule',
        actionLabel: 'فتح جدول الاستقبال',
        source: 'system',
      });
    }

    // 3. Invoices / Receivables / Finance Alerts
    let totalReceivables = 0;
    let unpaidCount = 0;
    for (const inv of invoiceRows) {
      const remaining = Math.max(
        0,
        Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0)
      );
      if (remaining > 0.01 && inv.status !== 'CANCELLED') {
        totalReceivables += remaining;
        unpaidCount += 1;
        const patientName = inv.patient?.fullName || 'مريض';
        allItems.push({
          id: `inv_due_${inv.id}`,
          moduleId: 'invoices',
          moduleLabel: getModuleLabel('invoices'),
          title: `مديونية متبقية على الفاتورة ${inv.invoiceNumber}`,
          message: `المريض ${patientName} — المتبقي ${formatMoney(remaining)} من إجمالي ${formatMoney(inv.totalAmount)}`,
          severity: remaining >= 1000 ? 'urgent' : 'warning',
          createdAt: inv.createdAt.toISOString(),
          actionHref: '/dashboard/invoices/list',
          actionLabel: 'فتح الفواتير',
          source: 'system',
        });
      }
    }

    if (unpaidCount > 0) {
      allItems.push({
        id: `fin_receivables_summary_${unpaidCount}`,
        moduleId: 'finance',
        moduleLabel: getModuleLabel('finance'),
        title: 'ملخص المديونيات والمستحقات المالية',
        message: `يوجد ${unpaidCount} فاتورة غير مكتملة السداد بإجمالي متبقٍ ${formatMoney(totalReceivables)}.`,
        severity: totalReceivables >= 5000 ? 'urgent' : 'warning',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/invoices/receivables',
        actionLabel: 'المديونيات المستحقة',
        source: 'system',
      });
    }

    for (const safe of safeRows) {
      if (Number(safe.currentBalance || 0) < 500) {
        allItems.push({
          id: `safe_low_${safe.id}`,
          moduleId: 'finance',
          moduleLabel: getModuleLabel('finance'),
          title: `تنبيه رصيد منخفض: ${safe.name}`,
          message: `الرصيد الحالي في الخزينة هو ${formatMoney(safe.currentBalance)}.`,
          severity: Number(safe.currentBalance || 0) <= 0 ? 'urgent' : 'warning',
          createdAt: now.toISOString(),
          actionHref: '/dashboard/treasury',
          actionLabel: 'إدارة الخزائن',
          source: 'system',
        });
      }
    }

    for (const ref of refundRows.slice(0, 5)) {
      allItems.push({
        id: `refund_${ref.id}`,
        moduleId: 'invoices',
        moduleLabel: getModuleLabel('invoices'),
        title: `عملية مرتجع بقيمة ${formatMoney(ref.amount)}`,
        message: `سبب المرتجع: ${ref.reason}`,
        severity: 'info',
        createdAt: ref.createdAt.toISOString(),
        actionHref: '/dashboard/appointments/reception-log',
        actionLabel: 'دفتر الاستقبال',
        source: 'system',
      });
    }

    // 3b. Retroactive Requests (Maker-Checker) & Blocked Period-Lock Attempts
    const retroTypeLabelMap: Record<string, string> = {
      EXPENSE_ADD: 'إضافة مصروف بأثر رجعي',
      EXPENSE_ADJUST: 'تسوية مصروف بفترة مقفلة',
      INVOICE_ADD: 'إضافة فاتورة بأثر رجعي',
      INVOICE_ADJUST: 'تسوية فاتورة بفترة مقفلة',
    };
    for (const rq of pendingRetroRows) {
      allItems.push({
        id: `retro_pending_${rq.id}`,
        moduleId: 'invoices',
        moduleLabel: getModuleLabel('invoices'),
        title: `طلب أثر رجعي بانتظار الاعتماد (${rq.requestNumber})`,
        message: `${retroTypeLabelMap[rq.entityType] || rq.entityType} بمبلغ ${formatMoney(rq.amount)} لتاريخ ${rq.effectiveDate} — بواسطة ${rq.requesterName || 'موظف'}: ${rq.reason}`,
        severity: 'urgent',
        createdAt: rq.createdAt.toISOString(),
        actionHref: '/dashboard/invoices/period-lock',
        actionLabel: 'مراجعة واعتماد الطلب',
        source: 'system',
      });
    }

    if (pendingRetroRows.length > 0) {
      allItems.push({
        id: `mgmt_retro_summary_${pendingRetroRows.length}`,
        moduleId: 'management',
        moduleLabel: getModuleLabel('management'),
        title: `توجد ${pendingRetroRows.length} طلبات أثر رجعي بانتظار اعتماد المدير العام`,
        message: 'يرجى مراجعة المستندات المرفقة والموافقة أو الرفض قبل ترحيل أي قيد لفترة مقفلة.',
        severity: 'urgent',
        createdAt: pendingRetroRows[0].createdAt.toISOString(),
        actionHref: '/dashboard/invoices/period-lock',
        actionLabel: 'إقفال الفترات والأثر الرجعي',
        source: 'system',
      });
    }

    const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const blockedActionLabelMap: Record<string, string> = {
      BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE: 'محاولة إضافة مصروف في فترة مقفلة',
      BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE: 'محاولة حذف مصروف في فترة مقفلة',
      BLOCKED_LOCKED_PERIOD_INVOICE_CREATE: 'محاولة إنشاء فاتورة في فترة مقفلة',
      BLOCKED_LOCKED_PERIOD_INVOICE_EDIT: 'محاولة تعديل فاتورة في فترة مقفلة',
    };
    for (const blk of blockedPeriodAuditRows) {
      if (blk.createdAt.getTime() < sevenDaysAgoMs) continue;
      allItems.push({
        id: `blocked_lock_${blk.id}`,
        moduleId: 'management',
        moduleLabel: getModuleLabel('management'),
        title: `تنبيه رقابي: ${blockedActionLabelMap[blk.action] || 'محاولة تعديل فترة مقفلة'}`,
        message: `تم منع العملية تلقائياً بواسطة قفل الفترات — المستخدم: ${blk.userName || 'غير محدد'}.`,
        severity: 'urgent',
        createdAt: blk.createdAt.toISOString(),
        actionHref: '/dashboard/invoices/period-lock',
        actionLabel: 'سجل الأثر الرجعي',
        source: 'system',
      });
    }

    for (const exp of expenseRows.slice(0, 5)) {
      if (Number(exp.amount || 0) >= 1000) {
        allItems.push({
          id: `exp_high_${exp.id}`,
          moduleId: 'finance',
          moduleLabel: getModuleLabel('finance'),
          title: `مصروف تشغيلي بقيمة ${formatMoney(exp.amount)}`,
          message: exp.description || `سند صرف رقم ${exp.voucherNo}`,
          severity: 'info',
          createdAt: exp.expenseDate.toISOString(),
          actionHref: '/dashboard/invoices/expenses',
          actionLabel: 'شاشة المصروفات',
          source: 'system',
        });
      }
    }

    // 4. Inventory Low Stock Alerts (inventory + specialties)
    let lowStockCount = 0;
    for (const item of inventoryRows) {
      if (Number(item.mainStockQty) <= Number(item.minStockAlert)) {
        lowStockCount += 1;
        const isOut = Number(item.mainStockQty) <= 0;
        allItems.push({
          id: `inv_low_${item.id}`,
          moduleId: 'inventory',
          moduleLabel: getModuleLabel('inventory'),
          title: isOut
            ? `نفاد رصيد الصنف: ${item.name}`
            : `نقص مخزون الصنف: ${item.name}`,
          message: `الرصيد الحالي: ${item.mainStockQty} ${item.unit} (الحد الأدنى للتنبيه: ${item.minStockAlert})`,
          severity: isOut ? 'urgent' : 'warning',
          createdAt: now.toISOString(),
          actionHref: '/dashboard/inventory/stocktaking',
          actionLabel: 'الجرد والنواقص',
          source: 'system',
        });
      }
    }

    if (lowStockCount > 0) {
      allItems.push({
        id: `spec_supplies_${lowStockCount}`,
        moduleId: 'specialties',
        moduleLabel: getModuleLabel('specialties'),
        title: 'تنبيه مستلزمات العيادات والخدمات',
        message: `يوجد ${lowStockCount} صنف من المستلزمات الطبية وصل للحد الأدنى أو نفد من المخزن.`,
        severity: 'warning',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/specialties/supplies',
        actionLabel: 'مستلزمات الخدمات',
        source: 'system',
      });
    }

    // 5. Government Licenses Alerts (government + equipment)
    let expiredLicenseCount = 0;
    for (const lic of licenseRows) {
      const expDate = new Date(lic.expiryDate);
      if (expDate <= soonThreshold) {
        const isExpired = expDate < now;
        if (isExpired) expiredLicenseCount += 1;
        const formattedDate = `${expDate.getFullYear()}/${String(
          expDate.getMonth() + 1
        ).padStart(2, '0')}/${String(expDate.getDate()).padStart(2, '0')}`;
        allItems.push({
          id: `gov_lic_${lic.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isExpired
            ? `انتهاء صلاحية: ${lic.title}`
            : `قرب انتهاء صلاحية: ${lic.title}`,
          message: `تاريخ الانتهاء: ${formattedDate}${
            lic.licenseNumber ? ` — رقم الترخيص: ${lic.licenseNumber}` : ''
          }`,
          severity: isExpired ? 'urgent' : 'warning',
          createdAt: expDate.toISOString(),
          actionHref: '/dashboard/government/licenses',
          actionLabel: 'تراخيص المنشأة',
          source: 'system',
        });
      }
    }

    // 5b. Taxes & Social Insurance Due Alerts
    const twoWeeksThreshold = new Date(now.getTime() + 14 * 86400000);
    for (const rec of govTaxInsuranceRows) {
      if (rec.status === 'PAID') continue;
      const due = new Date(`${rec.dueDate}T12:00:00Z`);
      if (!Number.isNaN(due.getTime()) && due <= twoWeeksThreshold) {
        const isOverdue = due < now;
        allItems.push({
          id: `gov_tax_ins_${rec.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isOverdue
            ? `استحقاق متأخر: ${rec.title}`
            : `قرب موعد سداد: ${rec.title}`,
          message: `الفترة: ${rec.periodLabel} — الاستحقاق: ${rec.dueDate} — المبلغ: EGP ${Number(
            rec.amount || 0
          ).toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          severity: isOverdue ? 'urgent' : 'warning',
          createdAt: due.toISOString(),
          actionHref: '/dashboard/government/taxes-insurance',
          actionLabel: 'الضرائب والتأمينات',
          source: 'system',
        });
      }
    }

    // 5c. Signage Permits Expiry Alerts
    for (const sign of govSignageRows) {
      const exp = new Date(`${sign.expiryDate}T12:00:00Z`);
      if (!Number.isNaN(exp.getTime()) && exp <= soonThreshold) {
        const isExpired = exp < now;
        allItems.push({
          id: `gov_sign_${sign.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isExpired
            ? `انتهاء ترخيص لوحة إعلانية: ${sign.signTitle}`
            : `قرب انتهاء ترخيص لوحة: ${sign.signTitle}`,
          message: `الموقع: ${sign.location} — الانتهاء: ${sign.expiryDate}`,
          severity: isExpired ? 'urgent' : 'warning',
          createdAt: exp.toISOString(),
          actionHref: '/dashboard/government/signage',
          actionLabel: 'اللوحات الإعلانية',
          source: 'system',
        });
      }
    }

    // 5d. Civil Defense & Safety Alerts
    for (const cd of govCivilDefenseRows) {
      const exp = new Date(`${cd.expiryDate}T12:00:00Z`);
      const needsAction =
        cd.complianceStatus === 'NEEDS_REFILL' || cd.complianceStatus === 'ACTION_REQUIRED';
      if (needsAction || (!Number.isNaN(exp.getTime()) && exp <= soonThreshold)) {
        const isExpired = !Number.isNaN(exp.getTime()) && exp < now;
        allItems.push({
          id: `gov_cd_${cd.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isExpired
            ? `انتهاء صلاحية حماية مدنية: ${cd.title}`
            : needsAction
            ? `مطلوب استيفاء / تعبئة: ${cd.title}`
            : `قرب تجديد حماية مدنية: ${cd.title}`,
          message: `الموقع: ${cd.location || 'كامل المنشأة'} — التاريخ: ${cd.expiryDate}`,
          severity: isExpired || cd.complianceStatus === 'ACTION_REQUIRED' ? 'urgent' : 'warning',
          createdAt: !Number.isNaN(exp.getTime()) ? exp.toISOString() : now.toISOString(),
          actionHref: '/dashboard/government/civil-defense',
          actionLabel: 'الحماية المدنية',
          source: 'system',
        });
      }
    }

    // 5e. Medical Waste Contracts Expiry Alerts
    for (const mw of govMedicalWasteRows) {
      if (mw.recordKind !== 'CONTRACT' || !mw.expiryDate) continue;
      const exp = new Date(`${mw.expiryDate}T12:00:00Z`);
      if (!Number.isNaN(exp.getTime()) && exp <= soonThreshold) {
        const isExpired = exp < now;
        allItems.push({
          id: `gov_waste_${mw.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isExpired
            ? `انتهاء عقد النفايات الطبية: ${mw.contractorName}`
            : `قرب انتهاء عقد النفايات الطبية: ${mw.contractorName}`,
          message: `رقم العقد: ${mw.contractNumber || mw.manifestNumber} — الانتهاء: ${mw.expiryDate}`,
          severity: isExpired ? 'urgent' : 'warning',
          createdAt: exp.toISOString(),
          actionHref: '/dashboard/government/medical-waste',
          actionLabel: 'النفايات الطبية',
          source: 'system',
        });
      }
    }

    // 5f. Tax Filings Due Alerts
    for (const filing of govTaxFilingRows) {
      if (filing.status === 'SUBMITTED' || filing.status === 'PAID') continue;
      const due = new Date(`${filing.dueDate}T12:00:00Z`);
      if (!Number.isNaN(due.getTime()) && due <= twoWeeksThreshold) {
        const isLate = due < now;
        allItems.push({
          id: `gov_filing_${filing.id}`,
          moduleId: 'government',
          moduleLabel: getModuleLabel('government'),
          title: isLate
            ? `تأخر تقديم إقرار ضريبي (${filing.periodLabel})`
            : `قرب موعد تقديم إقرار ضريبي (${filing.periodLabel})`,
          message: `آخر موعد للتقديم: ${filing.dueDate}`,
          severity: isLate ? 'urgent' : 'warning',
          createdAt: due.toISOString(),
          actionHref: '/dashboard/government/tax-file',
          actionLabel: 'الملف الضريبي',
          source: 'system',
        });
      }
    }

    // 6. Doctors Alerts (License Expiry + Today's Clinics)
    for (const doc of doctorRows) {
      if (doc.licenseExpiry) {
        const licDate = new Date(doc.licenseExpiry);
        if (licDate <= soonThreshold) {
          const isExpired = licDate < now;
          const formatted = `${licDate.getFullYear()}/${String(
            licDate.getMonth() + 1
          ).padStart(2, '0')}/${String(licDate.getDate()).padStart(2, '0')}`;
          allItems.push({
            id: `doc_lic_${doc.id}`,
            moduleId: 'doctors',
            moduleLabel: getModuleLabel('doctors'),
            title: isExpired
              ? `انتهاء ترخيص مزاولة: د. ${doc.fullName}`
              : `قرب تجديد ترخيص: د. ${doc.fullName}`,
            message: `التخصص: ${doc.specialty?.name || 'عام'} — تاريخ الانتهاء: ${formatted}`,
            severity: isExpired ? 'urgent' : 'warning',
            createdAt: licDate.toISOString(),
            actionHref: '/dashboard/doctors/list',
            actionLabel: 'ملف الأطباء',
            source: 'system',
          });
          allItems.push({
            id: `hr_doc_lic_${doc.id}`,
            moduleId: 'hr',
            moduleLabel: getModuleLabel('hr'),
            title: `تنبيه ملف ترخيص الطبيب: د. ${doc.fullName}`,
            message: `ينتهي الترخيص بتاريخ ${formatted} — يرجى المتابعة مع شؤون العاملين.`,
            severity: isExpired ? 'urgent' : 'warning',
            createdAt: licDate.toISOString(),
            actionHref: '/dashboard/hr/employees',
            actionLabel: 'ملفات الموظفين',
            source: 'system',
          });
        }
      }
    }

    const todayDocs = new Set(
      appointmentRows
        .filter((a) => new Date(a.appointmentDate) >= startOfToday)
        .map((a) => a.doctor?.fullName)
        .filter(Boolean)
    );
    if (todayDocs.size > 0) {
      allItems.push({
        id: `doc_today_active_${todayDocs.size}`,
        moduleId: 'doctors',
        moduleLabel: getModuleLabel('doctors'),
        title: `العيادات النشطة اليوم (${todayDocs.size} أطباء)`,
        message: `الأطباء المناوبون بحجوزات اليوم: ${Array.from(todayDocs).join('، ')}`,
        severity: 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/consultation',
        actionLabel: 'شاشة الكشف الطبي',
        source: 'system',
      });
    }

    // 7. Patients & CRM Alerts
    for (const pat of patientRows.slice(0, 15)) {
      if (pat.allergies?.trim() || pat.chronicDiseases?.trim()) {
        allItems.push({
          id: `pat_med_${pat.id}`,
          moduleId: 'patients',
          moduleLabel: getModuleLabel('patients'),
          title: `تنبيه طبي هام للمريض: ${pat.fullName}`,
          message: [
            pat.allergies ? `حساسية: ${pat.allergies}` : '',
            pat.chronicDiseases ? `أمراض مزمنة: ${pat.chronicDiseases}` : '',
          ]
            .filter(Boolean)
            .join(' — '),
          severity: 'warning',
          createdAt: pat.createdAt.toISOString(),
          actionHref: '/dashboard/patients/medical-file',
          actionLabel: 'الملف الطبي',
          source: 'system',
        });
      }
      if (Number(pat.loyaltyPoints || 0) >= 100) {
        allItems.push({
          id: `crm_loyalty_${pat.id}`,
          moduleId: 'crm',
          moduleLabel: getModuleLabel('crm'),
          title: `مريض مؤهل لمكافآت الولاء: ${pat.fullName}`,
          message: `رصيد النقاط الحالي: ${pat.loyaltyPoints} نقطة (${pat.phone})`,
          severity: 'info',
          createdAt: pat.createdAt.toISOString(),
          actionHref: '/dashboard/patients/loyalty',
          actionLabel: 'نقاط الولاء',
          source: 'system',
        });
      }
    }

    const todayPatients = patientRows.filter(
      (p) => new Date(p.createdAt) >= startOfToday
    );
    if (todayPatients.length > 0) {
      allItems.push({
        id: `crm_new_patients_${todayPatients.length}`,
        moduleId: 'crm',
        moduleLabel: getModuleLabel('crm'),
        title: `انضمام ${todayPatients.length} مرضى جدد اليوم`,
        message: `أحدثهم: ${todayPatients
          .slice(0, 3)
          .map((p) => p.fullName)
          .join('، ')}`,
        severity: 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/crm/leads',
        actionLabel: 'متابعة العملاء',
        source: 'system',
      });
      allItems.push({
        id: `pat_new_today_${todayPatients.length}`,
        moduleId: 'patients',
        moduleLabel: getModuleLabel('patients'),
        title: `تم تسجيل ${todayPatients.length} مرضى جدد اليوم`,
        message: `أحدثهم: ${todayPatients
          .slice(0, 3)
          .map((p) => p.fullName)
          .join('، ')}`,
        severity: 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/patients/list',
        actionLabel: 'سجل المرضى',
        source: 'system',
      });
    }

    for (const c of pendingConsentRows) {
      allItems.push({
        id: `pat_consent_${c.id}`,
        moduleId: 'patients',
        moduleLabel: getModuleLabel('patients'),
        title: `إقرار بانتظار التوقيع: ${c.patientName || 'مريض'}`,
        message: `النموذج: ${c.title} — يرجى استيفاء توقيع المريض قبل الإجراء.`,
        severity: 'warning',
        createdAt: c.createdAt.toISOString(),
        actionHref: '/dashboard/patients/consents',
        actionLabel: 'الموافقات والإقرارات',
        source: 'system',
      });
    }

    for (const m of pendingMedicalRows) {
      allItems.push({
        id: `pat_med_pending_${m.id}`,
        moduleId: 'patients',
        moduleLabel: getModuleLabel('patients'),
        title: `نتيجة فحص قيد الانتظار: ${m.patientName || 'مريض'}`,
        message: `السجل: ${m.title} — يرجى متابعة وإدخال النتيجة في الملف الطبي.`,
        severity: 'info',
        createdAt: m.createdAt.toISOString(),
        actionHref: '/dashboard/patients/medical-file',
        actionLabel: 'الملف الطبي',
        source: 'system',
      });
    }

    for (const inv of invoiceRows.slice(0, 15)) {
      const rem = Math.max(
        0,
        Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0)
      );
      if (rem > 0.01 && inv.status !== 'CANCELLED') {
        allItems.push({
          id: `pat_due_${inv.id}`,
          moduleId: 'patients',
          moduleLabel: getModuleLabel('patients'),
          title: `رصيد متبقٍ على المريض: ${inv.patient?.fullName || 'مريض'}`,
          message: `فاتورة ${inv.invoiceNumber} — المتبقي ${formatMoney(rem)}`,
          severity: rem >= 1000 ? 'urgent' : 'warning',
          createdAt: inv.createdAt.toISOString(),
          actionHref: '/dashboard/patients/statement',
          actionLabel: 'كشف حساب المريض',
          source: 'system',
        });
      }
    }

    // 8. Equipment, Settings, Management, Reports, AI Operational Alerts
    if (appointmentRows.some((a) => a.type === 'PROCEDURE')) {
      allItems.push({
        id: 'equip_clinic_prep',
        moduleId: 'equipment',
        moduleLabel: getModuleLabel('equipment'),
        title: 'تجهيز وفحص الأجهزة لإجراءات اليوم',
        message: 'توجد جلسات وإجراءات مسجلة اليوم تتطلب التأكد من جاهزية وتعقيم الأجهزة الطبية.',
        severity: 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/equipment/schedule',
        actionLabel: 'جدول الصيانة الدورية',
        source: 'system',
      });
    }

    for (const del of deletedRows.slice(0, 5)) {
      allItems.push({
        id: `del_${del.id}`,
        moduleId: 'settings',
        moduleLabel: getModuleLabel('settings'),
        title: `سجل حذف: ${del.entity}`,
        message: del.reason || `تم حذف سجل (${del.entityId}) ونقله لأرشيف الحذف.`,
        severity: 'warning',
        createdAt: del.deletedAt.toISOString(),
        actionHref: '/dashboard/settings/delete-log',
        actionLabel: 'سجل الحذف',
        source: 'system',
      });
    }

    for (const aud of auditRows.slice(0, 5)) {
      allItems.push({
        id: `aud_${aud.id}`,
        moduleId: 'management',
        moduleLabel: getModuleLabel('management'),
        title: `عملية رقابية: ${aud.action}`,
        message: `السجل المتأثر: ${aud.entity} (${aud.entityId})`,
        severity: 'info',
        createdAt: aud.createdAt.toISOString(),
        actionHref: '/dashboard/settings/audit-log',
        actionLabel: 'سجل التدقيق',
        source: 'system',
      });
    }

    allItems.push({
      id: `rep_daily_${startOfToday.toISOString().slice(0, 10)}`,
      moduleId: 'reports',
      moduleLabel: getModuleLabel('reports'),
      title: 'جاهزية الملخص والتقرير اليومي للإدارة',
      message: `إجمالي الفواتير المراقبة: ${invoiceRows.length} — المديونيات المفتوحة: ${formatMoney(totalReceivables)}`,
      severity: 'info',
      createdAt: now.toISOString(),
      actionHref: '/dashboard/reports/comprehensive',
      actionLabel: 'التقرير الشامل',
      source: 'system',
    });

    if (lowStockCount > 0 || expiredLicenseCount > 0 || unpaidCount > 0) {
      allItems.push({
        id: `ai_smart_digest_${lowStockCount}_${expiredLicenseCount}_${unpaidCount}`,
        moduleId: 'ai',
        moduleLabel: getModuleLabel('ai'),
        title: 'ملخص التنبيهات الذكي للمركز',
        message: `رصد النظام: ${unpaidCount} مديونية مفتوحة، ${lowStockCount} صنف مخزني منخفض، و${expiredLicenseCount} ترخيص منتهي الصلاحية.`,
        severity: expiredLicenseCount > 0 || lowStockCount > 0 ? 'warning' : 'info',
        createdAt: now.toISOString(),
        actionHref: '/dashboard/ai/financial-analyst',
        actionLabel: 'المحلل المالي الذكي',
        source: 'system',
      });
    }

    // Filter dismissed, attach isRead, sort newest/urgent first
    const severityWeight: Record<NotificationSeverity, number> = {
      urgent: 0,
      warning: 1,
      info: 2,
    };

    const activeItems: NotificationItem[] = allItems
      .filter((item) => !dismissedSet.has(item.id))
      .map((item) => ({
        ...item,
        isRead: readSet.has(item.id),
      }))
      .sort((a, b) => {
        if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
        if (severityWeight[a.severity] !== severityWeight[b.severity]) {
          return severityWeight[a.severity] - severityWeight[b.severity];
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    // Compute counts by module
    const countsByModule: Record<string, number> = {};
    for (const item of activeItems) {
      if (!item.isRead) {
        countsByModule[item.moduleId] =
          (countsByModule[item.moduleId] || 0) + 1;
      }
    }

    const filtered =
      requestedModule === 'all' || requestedModule === 'workspace'
        ? activeItems
        : activeItems.filter(
            (item) =>
              item.moduleId === requestedModule ||
              item.moduleId === 'all' ||
              (requestedModule === 'management' && item.source === 'announcement')
          );

    return NextResponse.json({
      notifications: filtered,
      allNotifications: activeItems,
      countsByModule,
      totalUnread: activeItems.filter((i) => !i.isRead).length,
    });
  } catch (error) {
    console.error('GET /api/notifications error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب الإشعارات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const title = String(body?.title || '').trim();
    const message = String(body?.message || '').trim();
    const moduleId = String(body?.moduleId || 'all').trim();
    const severity: NotificationSeverity =
      body?.severity === 'urgent' || body?.severity === 'warning'
        ? body.severity
        : 'info';
    const actionHref =
      typeof body?.actionHref === 'string' && body.actionHref.startsWith('/')
        ? body.actionHref.trim()
        : undefined;

    if (!title || !message) {
      return NextResponse.json(
        { error: 'عنوان الإشعار ونص الرسالة مطلوبان' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const existingTemplates =
      existing?.printTemplates &&
      typeof existing.printTemplates === 'object' &&
      !Array.isArray(existing.printTemplates)
        ? (existing.printTemplates as Record<string, unknown>)
        : {};

    const existingList = sanitizeCustomNotifications(
      existingTemplates.centerNotifications
    );

    const created: CustomNotificationRecord = {
      id: crypto.randomUUID(),
      moduleId,
      title,
      message,
      severity,
      actionHref,
      createdBy: auth.dbUser.fullName || auth.dbUser.email || 'الإدارة',
      createdAt: new Date().toISOString(),
    };

    const nextTemplates = {
      ...existingTemplates,
      centerNotifications: [created, ...existingList].slice(0, 100),
    };

    if (existing) {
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

    revalidatePath('/dashboard/workspace/notifications');
    if (moduleId !== 'all') {
      revalidatePath(`/dashboard/${moduleId}/notifications`);
    }

    return NextResponse.json({ success: true, notification: created });
  } catch (error) {
    console.error('POST /api/notifications error:', error);
    return NextResponse.json(
      { error: 'تعذر إرسال الإشعار' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const markReadIds: string[] = Array.isArray(body?.markReadIds)
      ? body.markReadIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const dismissIds: string[] = Array.isArray(body?.dismissIds)
      ? body.dismissIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];

    const existingWidgets =
      auth.dbUser.dashboardWidgets &&
      typeof auth.dbUser.dashboardWidgets === 'object' &&
      !Array.isArray(auth.dbUser.dashboardWidgets)
        ? (auth.dbUser.dashboardWidgets as Record<string, unknown>)
        : {};

    const prevRead = Array.isArray(existingWidgets.readNotificationIds)
      ? existingWidgets.readNotificationIds.filter(
          (x): x is string => typeof x === 'string'
        )
      : [];
    const prevDismissed = Array.isArray(existingWidgets.dismissedNotificationIds)
      ? existingWidgets.dismissedNotificationIds.filter(
          (x): x is string => typeof x === 'string'
        )
      : [];

    const nextRead = Array.from(new Set([...prevRead, ...markReadIds])).slice(-500);
    const nextDismissed = Array.from(
      new Set([...prevDismissed, ...dismissIds])
    ).slice(-500);

    await db
      .update(users)
      .set({
        dashboardWidgets: {
          ...existingWidgets,
          readNotificationIds: nextRead,
          dismissedNotificationIds: nextDismissed,
        },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    return NextResponse.json({
      success: true,
      readNotificationIds: nextRead,
      dismissedNotificationIds: nextDismissed,
    });
  } catch (error) {
    console.error('PATCH /api/notifications error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث حالة الإشعارات' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const rawId = (searchParams.get('id') || '').trim();
    if (!rawId) {
      return NextResponse.json({ error: 'معرف الإشعار مطلوب' }, { status: 400 });
    }

    if (rawId.startsWith('custom_')) {
      const customId = rawId.replace(/^custom_/, '');
      const [existing] = await db
        .select()
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1);

      if (existing) {
        const existingTemplates =
          existing.printTemplates &&
          typeof existing.printTemplates === 'object' &&
          !Array.isArray(existing.printTemplates)
            ? (existing.printTemplates as Record<string, unknown>)
            : {};
        const list = sanitizeCustomNotifications(
          existingTemplates.centerNotifications
        ).filter((item) => item.id !== customId);

        await db
          .update(centerSettings)
          .set({
            printTemplates: {
              ...existingTemplates,
              centerNotifications: list,
            },
            updatedAt: new Date(),
          })
          .where(eq(centerSettings.id, 'default'));
      }
      return NextResponse.json({ success: true });
    }

    // For system alerts, dismiss for the current user
    const existingWidgets =
      auth.dbUser.dashboardWidgets &&
      typeof auth.dbUser.dashboardWidgets === 'object' &&
      !Array.isArray(auth.dbUser.dashboardWidgets)
        ? (auth.dbUser.dashboardWidgets as Record<string, unknown>)
        : {};
    const prevDismissed = Array.isArray(existingWidgets.dismissedNotificationIds)
      ? existingWidgets.dismissedNotificationIds.filter(
          (x): x is string => typeof x === 'string'
        )
      : [];

    await db
      .update(users)
      .set({
        dashboardWidgets: {
          ...existingWidgets,
          dismissedNotificationIds: Array.from(
            new Set([...prevDismissed, rawId])
          ).slice(-500),
        },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/notifications error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف الإشعار' },
      { status: 500 }
    );
  }
}
