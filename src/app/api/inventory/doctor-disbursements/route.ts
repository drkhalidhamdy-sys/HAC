import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  doctors,
  inventoryDoctorDisbursements,
  inventoryItems,
  inventoryMovements,
  specialties,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { logAudit } from '@/lib/security';
import type { DoctorDisbursementLine } from '@/lib/inventory-types';

function round2(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

function generateVoucherNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `DOC-SUP-${y}${m}${d}-${rand}`;
}

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'doctor-disbursements', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [disbursements, items, doctorRows, specRows] = await Promise.all([
      db
        .select()
        .from(inventoryDoctorDisbursements)
        .orderBy(desc(inventoryDoctorDisbursements.disbursedDate)),
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.isActive, true))
        .orderBy(inventoryItems.name),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          isActive: doctors.isActive,
        })
        .from(doctors)
        .where(eq(doctors.isActive, true))
        .orderBy(doctors.fullName),
      db
        .select({
          id: specialties.id,
          name: specialties.name,
        })
        .from(specialties),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));

    return NextResponse.json({
      disbursements,
      items,
      doctors: doctorRows.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialtyName: specMap.get(d.specialtyId) || null,
      })),
    });
  } catch (error) {
    console.error('GET /api/inventory/doctor-disbursements error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب فواتير صرف مستلزمات الأطباء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'doctor-disbursements', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const doctorId = String(body?.doctorId ?? '').trim();
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const notes = body?.notes ? String(body.notes).trim().slice(0, 1000) : null;

    if (!doctorId) {
      return NextResponse.json(
        { error: 'يرجى اختيار الطبيب المستلم للمستلزمات' },
        { status: 400 }
      );
    }

    if (rawItems.length === 0 || rawItems.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إضافة صنف واحد على الأقل (الحد الأقصى 200 صنف في الفاتورة)' },
        { status: 400 }
      );
    }

    const parsedDoctorPct = Number(body?.doctorSharePercent ?? 0);
    if (
      !Number.isFinite(parsedDoctorPct) ||
      parsedDoctorPct < 0 ||
      parsedDoctorPct > 100
    ) {
      return NextResponse.json(
        { error: 'نسبة تحمل الطبيب يجب أن تكون رقماً بين 0 و 100' },
        { status: 400 }
      );
    }

    const doctorSharePercent = round2(parsedDoctorPct);
    const storeSharePercent = round2(100 - doctorSharePercent);

    let disbursedDate = new Date();
    if (body?.disbursedDate) {
      const parsed = new Date(String(body.disbursedDate));
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: 'تاريخ فاتورة الصرف غير صالح' },
          { status: 400 }
        );
      }
      disbursedDate = parsed;
    }

    const created = await db.transaction(async (tx) => {
      const [doc] = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, doctorId));
      if (!doc) {
        throw new Error('الطبيب المحدد غير موجود بالنظام');
      }

      const [spec] = await tx
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, doc.specialtyId));

      const normalizedLines: DoctorDisbursementLine[] = [];
      const requestedByItem = new Map<string, number>();

      // First pass: validate lines & aggregate requested quantities per item
      const itemCache = new Map<
        string,
        typeof inventoryItems.$inferSelect
      >();

      for (const line of rawItems) {
        const itemId = String(line?.itemId ?? '').trim();
        const qty = Number(line?.qty ?? 0);
        if (!itemId || !Number.isFinite(qty) || qty <= 0) {
          throw new Error('يوجد صنف بكمية غير صالحة — يجب أن تكون الكمية أكبر من صفر');
        }

        let item = itemCache.get(itemId);
        if (!item) {
          const [found] = await tx
            .select()
            .from(inventoryItems)
            .where(eq(inventoryItems.id, itemId));
          if (!found) {
            throw new Error('أحد الأصناف المختارة غير موجود بالمخزن');
          }
          item = found;
          itemCache.set(itemId, found);
        }

        const customUnitCost =
          line?.unitCost !== undefined && line?.unitCost !== ''
            ? Number(line.unitCost)
            : item.unitCost;
        if (!Number.isFinite(customUnitCost) || customUnitCost < 0) {
          throw new Error(`تكلفة الوحدة للصنف (${item.name}) غير صالحة`);
        }

        const totalRequested = round2((requestedByItem.get(itemId) || 0) + qty);
        if (item.mainStockQty < totalRequested) {
          throw new Error(
            `الرصيد المتاح من (${item.name}) هو ${item.mainStockQty} ${item.unit} فقط ولا يكفي لصرف ${totalRequested}`
          );
        }
        requestedByItem.set(itemId, totalRequested);

        const baseUnitCost = round2(Number(item.unitCost ?? 0));
        const baseTotalCost = round2(qty * baseUnitCost);
        const unitCost = round2(customUnitCost);
        const totalCost = round2(qty * unitCost);

        normalizedLines.push({
          itemId: item.id,
          itemName: item.name,
          sku: item.sku,
          unit: item.unit,
          qty: round2(qty),
          baseUnitCost,
          baseTotalCost,
          unitCost,
          totalCost,
        });
      }

      const grandTotal = round2(
        normalizedLines.reduce((sum, l) => sum + l.totalCost, 0)
      );
      const doctorShareAmount = round2((grandTotal * doctorSharePercent) / 100);
      const storeShareAmount = round2(grandTotal - doctorShareAmount);
      const voucherNumber = generateVoucherNumber();

      // Create doctor ledger deduction automatically when doctor bears a share > 0
      let ledgerEntryId: string | null = null;
      if (doctorShareAmount > 0) {
        const [ledgerRow] = await tx
          .insert(doctorLedgers)
          .values({
            doctorId: doc.id,
            invoiceId: null,
            type: 'SUPPLIES_DEDUCTION',
            amount: doctorShareAmount,
            notes: `صرف مستلزمات مخزن (${voucherNumber}) — نسبة تحميل الطبيب ${doctorSharePercent}% من إجمالي ${grandTotal.toFixed(2)} ج.م`,
          })
          .returning();
        ledgerEntryId = ledgerRow.id;
      }

      const [voucher] = await tx
        .insert(inventoryDoctorDisbursements)
        .values({
          voucherNumber,
          doctorId: doc.id,
          doctorName: doc.fullName,
          specialtyName: spec?.name || null,
          disbursedDate,
          itemsJson: normalizedLines,
          totalCost: grandTotal,
          doctorSharePercent,
          storeSharePercent,
          doctorShareAmount,
          storeShareAmount,
          ledgerEntryId,
          status: 'POSTED',
          notes,
          createdById: auth.dbUser!.id,
        })
        .returning();

      // Deduct stock and record inventory movements per line
      const runningBalance = new Map<string, number>();
      for (const [itemId, item] of itemCache.entries()) {
        runningBalance.set(itemId, item.mainStockQty);
      }

      for (const line of normalizedLines) {
        const before = runningBalance.get(line.itemId) ?? 0;
        const after = round2(before - line.qty);
        runningBalance.set(line.itemId, after);

        await tx
          .update(inventoryItems)
          .set({ mainStockQty: after, updatedAt: new Date() })
          .where(eq(inventoryItems.id, line.itemId));

        await tx.insert(inventoryMovements).values({
          itemId: line.itemId,
          itemName: line.itemName,
          movementType: 'DOCTOR_OUT',
          quantityDelta: -line.qty,
          balanceBefore: before,
          balanceAfter: after,
          unitCost: line.baseUnitCost ?? line.unitCost,
          referenceType: 'DOCTOR_DISBURSEMENT',
          referenceId: voucher.id,
          notes: `توريد مستلزمات لـ ${doc.fullName} (${voucherNumber}) — طبيب ${doctorSharePercent}% / عيادات ${storeSharePercent}%`,
          createdById: auth.dbUser!.id,
        });
      }

      return voucher;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_DOCTOR_SUPPLIES_DISBURSEMENT',
      entity: 'InventoryDoctorDisbursement',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/doctors/statement');

    return NextResponse.json({ disbursement: created }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/inventory/doctor-disbursements error:', error);
    const msg =
      error instanceof Error
        ? error.message
        : 'تعذر حفظ فاتورة صرف المستلزمات للطبيب';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'doctor-disbursements', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const action = String(body?.action ?? '').trim().toUpperCase();

    if (!id || action !== 'CANCEL') {
      return NextResponse.json(
        { error: 'بيانات إلغاء فاتورة الصرف غير صحيحة' },
        { status: 400 }
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(inventoryDoctorDisbursements)
        .where(eq(inventoryDoctorDisbursements.id, id));

      if (!existing) {
        throw new Error('فاتورة صرف المستلزمات غير موجودة');
      }
      if (existing.status === 'CANCELLED') {
        throw new Error('تم إلغاء هذه الفاتورة مسبقاً');
      }

      const [cancelled] = await tx
        .update(inventoryDoctorDisbursements)
        .set({ status: 'CANCELLED' })
        .where(eq(inventoryDoctorDisbursements.id, id))
        .returning();

      // Reverse inventory stock quantities and log DOCTOR_RETURN movement
      const lines = Array.isArray(existing.itemsJson)
        ? (existing.itemsJson as DoctorDisbursementLine[])
        : [];

      for (const line of lines) {
        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(eq(inventoryItems.id, line.itemId));
        if (!item) continue;

        const before = item.mainStockQty;
        const after = round2(before + Number(line.qty || 0));

        await tx
          .update(inventoryItems)
          .set({ mainStockQty: after, updatedAt: new Date() })
          .where(eq(inventoryItems.id, item.id));

        await tx.insert(inventoryMovements).values({
          itemId: item.id,
          itemName: item.name,
          movementType: 'DOCTOR_RETURN',
          quantityDelta: Number(line.qty || 0),
          balanceBefore: before,
          balanceAfter: after,
          unitCost: Number(line.unitCost || item.unitCost),
          referenceType: 'DOCTOR_DISBURSEMENT_CANCEL',
          referenceId: existing.id,
          notes: `إلغاء فاتورة صرف طبيب (${existing.voucherNumber}) — إرجاع الكمية للمخزن`,
          createdById: auth.dbUser!.id,
        });
      }

      // Reverse associated doctor ledger deduction entry if any
      if (existing.ledgerEntryId) {
        await tx
          .delete(doctorLedgers)
          .where(eq(doctorLedgers.id, existing.ledgerEntryId));
      }

      return cancelled;
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CANCEL_DOCTOR_SUPPLIES_DISBURSEMENT',
      entity: 'InventoryDoctorDisbursement',
      entityId: id,
      newData: updated,
    });

    return NextResponse.json({ disbursement: updated });
  } catch (error: unknown) {
    console.error('PATCH /api/inventory/doctor-disbursements error:', error);
    const msg =
      error instanceof Error ? error.message : 'تعذر إلغاء فاتورة الصرف';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
