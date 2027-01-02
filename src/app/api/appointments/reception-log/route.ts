import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  auditLogs,
  doctors,
  invoices,
  refunds,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { getUserSystemSignature } from '@/lib/user-signature';

function extractDateChangeLabel(
  logs: { action: string; oldData: unknown; newData: unknown; createdAt: Date }[]
): string | null {
  for (const log of logs) {
    const oldObj = (log.oldData && typeof log.oldData === 'object'
      ? log.oldData
      : {}) as Record<string, unknown>;
    const newObj = (log.newData && typeof log.newData === 'object'
      ? log.newData
      : {}) as Record<string, unknown>;

    const oldDateRaw = oldObj.createdAt || oldObj.invoiceDate || oldObj.date;
    const newDateRaw = newObj.createdAt || newObj.invoiceDate || newObj.date;

    if (oldDateRaw && newDateRaw && String(oldDateRaw) !== String(newDateRaw)) {
      const oldD = new Date(String(oldDateRaw));
      const newD = new Date(String(newDateRaw));
      if (!Number.isNaN(oldD.getTime()) && !Number.isNaN(newD.getTime())) {
        const fmt = (d: Date) =>
          `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
        return `من ${fmt(oldD)} إلى ${fmt(newD)}`;
      }
      return 'تم تعديل تاريخ الفاتورة';
    }

    if (
      log.action.toUpperCase().includes('DATE') ||
      log.action.toUpperCase().includes('UPDATE_INVOICE')
    ) {
      return 'تم تعديل تاريخ الفاتورة';
    }
  }
  return null;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [invoiceRows, userRows, specialtyRows, doctorRows, refundRows, invoiceAuditRows] =
      await Promise.all([
        db.query.invoices.findMany({
          with: {
            patient: true,
            doctor: { with: { specialty: true } },
            specialty: true,
            items: { with: { service: true } },
          },
          orderBy: [desc(invoices.createdAt)],
          limit: 300,
        }),
        db
          .select({
            id: users.id,
            fullName: users.fullName,
            systemSignature: users.systemSignature,
            email: users.email,
          })
          .from(users),
        db.select().from(specialties).orderBy(asc(specialties.name)),
        db.select().from(doctors).orderBy(asc(doctors.fullName)),
        db
          .select({
            invoiceId: refunds.invoiceId,
            reason: refunds.reason,
            amount: refunds.amount,
            createdAt: refunds.createdAt,
          })
          .from(refunds)
          .orderBy(desc(refunds.createdAt)),
        db
          .select({
            entityId: auditLogs.entityId,
            action: auditLogs.action,
            oldData: auditLogs.oldData,
            newData: auditLogs.newData,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .where(eq(auditLogs.entity, 'Invoice'))
          .orderBy(desc(auditLogs.createdAt)),
      ]);

    const userMap = new Map(
      userRows.map((u) => [u.id, getUserSystemSignature(u, 'موظف الاستقبال')])
    );

    const refundsByInvoice = new Map<string, string[]>();
    for (const r of refundRows) {
      if (!r.reason?.trim()) continue;
      const list = refundsByInvoice.get(r.invoiceId) || [];
      if (!list.includes(r.reason.trim())) list.push(r.reason.trim());
      refundsByInvoice.set(r.invoiceId, list);
    }

    const auditsByInvoice = new Map<string, typeof invoiceAuditRows>();
    for (const a of invoiceAuditRows) {
      const list = auditsByInvoice.get(a.entityId) || [];
      list.push(a);
      auditsByInvoice.set(a.entityId, list);
    }

    const enrichedInvoices = invoiceRows.map((inv) => ({
      ...inv,
      receptionistName: inv.createdById
        ? userMap.get(inv.createdById) || 'موظف الاستقبال'
        : 'موظف الاستقبال',
      refundReasons: refundsByInvoice.get(inv.id) || [],
      dateModifiedNote: extractDateChangeLabel(auditsByInvoice.get(inv.id) || []),
    }));

    return NextResponse.json({
      records: enrichedInvoices,
      specialties: specialtyRows,
      doctors: doctorRows,
    });
  } catch (error) {
    console.error('GET /api/appointments/reception-log error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب دفتر الاستقبال' },
      { status: 500 }
    );
  }
}
