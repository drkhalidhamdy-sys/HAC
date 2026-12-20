import { and, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  doctorServiceRates,
  invoiceItems,
  invoices,
  services,
} from '@/db/schema.ts';

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Computes and permanently locks the doctor's earned commission for a PAID invoice
 * into `doctor_ledgers` using the `doctor_service_rates` active at the moment of payment.
 *
 * Idempotent: if an `EARNING` row for `invoiceId` already exists, it will NOT create a duplicate.
 * This guarantees that changing a doctor's service percentage later NEVER alters past periods.
 */
export async function lockDoctorInvoiceEarnings(
  executor: DbExecutor,
  invoiceId: string
): Promise<{ locked: boolean; amount: number }> {
  const [inv] = await executor
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      doctorId: invoices.doctorId,
      subtotal: invoices.subtotal,
      discount: invoices.discount,
      totalAmount: invoices.totalAmount,
      status: invoices.status,
      createdAt: invoices.createdAt,
    })
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);

  if (!inv || !inv.doctorId) {
    return { locked: false, amount: 0 };
  }

  if (inv.status !== 'PAID') {
    return { locked: false, amount: 0 };
  }

  // Idempotency guard: check if an EARNING entry already exists for this invoice
  const existingLedgers = await executor
    .select({
      id: doctorLedgers.id,
      type: doctorLedgers.type,
      amount: doctorLedgers.amount,
    })
    .from(doctorLedgers)
    .where(
      and(
        eq(doctorLedgers.invoiceId, inv.id),
        eq(doctorLedgers.doctorId, inv.doctorId)
      )
    );

  const alreadyEarned = existingLedgers.find(
    (l) => (l.type || '').toUpperCase() === 'EARNING'
  );
  if (alreadyEarned) {
    return { locked: false, amount: Number(alreadyEarned.amount || 0) };
  }

  // Load the doctor's current service rates and the invoice's line items
  const [rates, itemRows] = await Promise.all([
    executor
      .select({
        serviceId: doctorServiceRates.serviceId,
        commissionType: doctorServiceRates.commissionType,
        commissionValue: doctorServiceRates.commissionValue,
      })
      .from(doctorServiceRates)
      .where(eq(doctorServiceRates.doctorId, inv.doctorId)),
    executor
      .select({
        serviceId: invoiceItems.serviceId,
        quantity: invoiceItems.quantity,
        unitPrice: invoiceItems.unitPrice,
        totalPrice: invoiceItems.totalPrice,
        serviceName: services.name,
      })
      .from(invoiceItems)
      .leftJoin(services, eq(invoiceItems.serviceId, services.id))
      .where(eq(invoiceItems.invoiceId, inv.id)),
  ]);

  const rateByServiceId = new Map(rates.map((r) => [r.serviceId, r]));
  const percentageRates = rates
    .filter((r) => r.commissionType === 'PERCENTAGE' && Number(r.commissionValue) > 0)
    .map((r) => Number(r.commissionValue));
  const fallbackPct =
    percentageRates.length > 0
      ? round2(
          percentageRates.reduce((sum, v) => sum + v, 0) / percentageRates.length
        )
      : 0;

  const totalAmount = Math.max(0, Number(inv.totalAmount ?? 0));
  const itemsGrossTotal = itemRows.reduce(
    (sum, it) => sum + Math.max(0, Number(it.totalPrice ?? 0)),
    0
  );
  const netRatio =
    itemsGrossTotal > 0
      ? Math.max(0, Math.min(1, totalAmount / itemsGrossTotal))
      : 1;

  let doctorShare = 0;
  const detailParts: string[] = [];

  if (itemRows.length > 0) {
    for (const item of itemRows) {
      const qty = Math.max(1, Number(item.quantity ?? 1));
      const lineNet = round2(Math.max(0, Number(item.totalPrice ?? 0)) * netRatio);
      const rate = rateByServiceId.get(item.serviceId);
      const label = item.serviceName || 'خدمة طبية';

      if (rate) {
        const val = Math.max(0, Number(rate.commissionValue ?? 0));
        if (rate.commissionType === 'PERCENTAGE') {
          const share = round2((lineNet * val) / 100);
          doctorShare = round2(doctorShare + share);
          if (share > 0) {
            detailParts.push(`${label}: ${val}% = ${share.toFixed(2)}`);
          }
        } else {
          const share = round2(val * qty);
          doctorShare = round2(doctorShare + share);
          if (share > 0) {
            detailParts.push(`${label}: ثابت ${val}×${qty} = ${share.toFixed(2)}`);
          }
        }
      } else if (fallbackPct > 0 && lineNet > 0) {
        const share = round2((lineNet * fallbackPct) / 100);
        doctorShare = round2(doctorShare + share);
        if (share > 0) {
          detailParts.push(`${label}: ${fallbackPct}% = ${share.toFixed(2)}`);
        }
      }
    }
  } else if (fallbackPct > 0 && totalAmount > 0) {
    doctorShare = round2((totalAmount * fallbackPct) / 100);
    detailParts.push(`نسبة الطبيب ${fallbackPct}% = ${doctorShare.toFixed(2)}`);
  }

  if (doctorShare <= 0) {
    return { locked: false, amount: 0 };
  }

  const notes =
    detailParts.length > 0
      ? `مستحق فاتورة ${inv.invoiceNumber} (${detailParts.join(' | ')})`
      : `مستحق خدمات فاتورة ${inv.invoiceNumber}`;

  await executor.insert(doctorLedgers).values({
    doctorId: inv.doctorId,
    invoiceId: inv.id,
    type: 'EARNING',
    amount: doctorShare,
    notes,
    createdAt: inv.createdAt || new Date(),
  });

  return { locked: true, amount: doctorShare };
}

/**
 * Reverses a previously locked doctor commission when an invoice is REFUNDED or CANCELLED.
 * Preserves full accounting audit trail by inserting a `REFUND_DEDUCTION` for the exact locked amount.
 * Idempotent: will never reverse the same invoice twice.
 */
export async function reverseDoctorInvoiceEarnings(
  executor: DbExecutor,
  invoiceId: string,
  reason?: string
): Promise<{ reversed: boolean; amount: number }> {
  const [inv] = await executor
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      doctorId: invoices.doctorId,
    })
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);

  if (!inv || !inv.doctorId) {
    return { reversed: false, amount: 0 };
  }

  const existingLedgers = await executor
    .select({
      id: doctorLedgers.id,
      type: doctorLedgers.type,
      amount: doctorLedgers.amount,
    })
    .from(doctorLedgers)
    .where(
      and(
        eq(doctorLedgers.invoiceId, inv.id),
        eq(doctorLedgers.doctorId, inv.doctorId)
      )
    );

  const earnedTotal = round2(
    existingLedgers
      .filter((l) => (l.type || '').toUpperCase() === 'EARNING')
      .reduce((sum, l) => sum + Math.abs(Number(l.amount || 0)), 0)
  );

  if (earnedTotal <= 0) {
    return { reversed: false, amount: 0 };
  }

  const alreadyReversed = existingLedgers.some((l) => {
    const t = (l.type || '').toUpperCase();
    return t.includes('REFUND') || t.includes('REVERSAL');
  });

  if (alreadyReversed) {
    return { reversed: false, amount: 0 };
  }

  await executor.insert(doctorLedgers).values({
    doctorId: inv.doctorId,
    invoiceId: inv.id,
    type: 'REFUND_DEDUCTION',
    amount: earnedTotal,
    notes: `عكس مستحق فاتورة ${inv.invoiceNumber} (${reason?.trim() || 'مرتجع / إلغاء فاتورة'})`,
  });

  return { reversed: true, amount: earnedTotal };
}
