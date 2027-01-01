import { and, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  doctorServiceRates,
  invoiceItems,
  invoices,
  services,
} from '@/db/schema.ts';
import {
  buildUnitSupplyCostByServiceId,
  loadServiceSuppliesConfig,
} from '@/lib/service-supplies';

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

  // Load the doctor's current service rates, the invoice's line items, and service supply rules
  const [rates, itemRows, suppliesConfig] = await Promise.all([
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
        serviceBasePrice: services.price,
      })
      .from(invoiceItems)
      .leftJoin(services, eq(invoiceItems.serviceId, services.id))
      .where(eq(invoiceItems.invoiceId, inv.id)),
    loadServiceSuppliesConfig(executor),
  ]);

  const unitSupplyCostMap = suppliesConfig.enabled
    ? buildUnitSupplyCostByServiceId(suppliesConfig)
    : new Map<string, number>();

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
  let doctorOnlySuppliesDeduction = 0;
  const detailParts: string[] = [];

  if (itemRows.length > 0) {
    for (const item of itemRows) {
      const qty = Math.max(1, Number(item.quantity ?? 1));
      const itemTotalPrice = Math.max(0, Number(item.totalPrice ?? 0));
      const registeredUnitPrice = Math.max(0, Number(item.serviceBasePrice ?? 0));
      const registeredLineTotal = round2(registeredUnitPrice * qty);
      const itemExtraGross =
        registeredUnitPrice > 0
          ? round2(Math.max(0, itemTotalPrice - registeredLineTotal))
          : 0;

      const lineNet = round2(itemTotalPrice * netRatio);
      const unitSupplyCost = unitSupplyCostMap.get(item.serviceId) || 0;
      const lineSupplyCost = round2(Math.min(lineNet, unitSupplyCost * qty));

      const commissionBase =
        suppliesConfig.enabled &&
        suppliesConfig.allocationMode === 'DEDUCT_BEFORE_COMMISSION' &&
        lineSupplyCost > 0
          ? round2(Math.max(0, lineNet - lineSupplyCost))
          : lineNet;

      if (
        suppliesConfig.enabled &&
        suppliesConfig.allocationMode === 'DOCTOR_ONLY' &&
        lineSupplyCost > 0
      ) {
        doctorOnlySuppliesDeduction = round2(
          doctorOnlySuppliesDeduction + lineSupplyCost
        );
      }

      const rate = rateByServiceId.get(item.serviceId);
      const label = item.serviceName || 'خدمة طبية';
      const extraTag =
        itemExtraGross > 0 ? ` (متضمن زيادة ${itemExtraGross.toFixed(2)})` : '';
      const supplyTag =
        suppliesConfig.enabled &&
        suppliesConfig.allocationMode === 'DEDUCT_BEFORE_COMMISSION' &&
        lineSupplyCost > 0
          ? ` بعد خصم مستلزمات ${lineSupplyCost.toFixed(2)}`
          : '';

      if (rate) {
        const val = Math.max(0, Number(rate.commissionValue ?? 0));
        if (rate.commissionType === 'PERCENTAGE') {
          const share = round2((commissionBase * val) / 100);
          doctorShare = round2(doctorShare + share);
          if (share > 0) {
            detailParts.push(
              `${label}${extraTag}${supplyTag}: ${val}% = ${share.toFixed(2)}`
            );
          }
        } else {
          const baseShare = round2(val * qty);
          const extraNet = round2(itemExtraGross * netRatio);
          const impliedExtraRatio =
            registeredUnitPrice > 0
              ? Math.min(1, val / registeredUnitPrice)
              : fallbackPct / 100;
          const extraShare =
            extraNet > 0 && impliedExtraRatio > 0
              ? round2(extraNet * impliedExtraRatio)
              : 0;
          const share = round2(baseShare + extraShare);
          doctorShare = round2(doctorShare + share);
          if (share > 0) {
            detailParts.push(
              extraShare > 0
                ? `${label}: ثابت ${val}×${qty} + زيادة ${extraShare.toFixed(2)} = ${share.toFixed(2)}`
                : `${label}: ثابت ${val}×${qty} = ${share.toFixed(2)}`
            );
          }
        }
      } else if (fallbackPct > 0 && commissionBase > 0) {
        const share = round2((commissionBase * fallbackPct) / 100);
        doctorShare = round2(doctorShare + share);
        if (share > 0) {
          detailParts.push(
            `${label}${extraTag}${supplyTag}: ${fallbackPct}% = ${share.toFixed(2)}`
          );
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

  if (doctorOnlySuppliesDeduction > 0) {
    const alreadyHasSupplyDeduction = existingLedgers.some(
      (l) => (l.type || '').toUpperCase() === 'DEDUCTION'
    );
    if (!alreadyHasSupplyDeduction) {
      await executor.insert(doctorLedgers).values({
        doctorId: inv.doctorId,
        invoiceId: inv.id,
        type: 'DEDUCTION',
        amount: doctorOnlySuppliesDeduction,
        notes: `مستلزمات خدمات فاتورة ${inv.invoiceNumber} (إيداع لخزينة المخزن)`,
        createdAt: inv.createdAt || new Date(),
      });
    }
  }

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
  reason?: string,
  accountingDate?: Date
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

  const suppliesDeductedTotal = round2(
    existingLedgers
      .filter((l) => (l.type || '').toUpperCase() === 'DEDUCTION')
      .reduce((sum, l) => sum + Math.abs(Number(l.amount || 0)), 0)
  );

  const netEarnedToReverse = round2(Math.max(0, earnedTotal - suppliesDeductedTotal));

  if (netEarnedToReverse <= 0) {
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
    amount: netEarnedToReverse,
    notes: `عكس مستحق فاتورة ${inv.invoiceNumber} (${reason?.trim() || 'مرتجع / إلغاء فاتورة'})`,
    createdAt: accountingDate && !Number.isNaN(accountingDate.getTime()) ? accountingDate : new Date(),
  });

  return { reversed: true, amount: netEarnedToReverse };
}
