import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctorLedgers,
  doctors,
  expenseCategories,
  expenses,
  inventoryDoctorDisbursements,
  inventoryItems,
  inventoryMovements,
  safes,
  safeTransactions,
  specialties,
} from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { generateNextExpenseVoucherNo } from '@/lib/expense-voucher';
import { checkDateLockStatus } from '@/lib/period-lock';
import { logAudit } from '@/lib/security';
import {
  formatDoctorPrefix,
  STORE_SUPPLY_EXPENSE_CATEGORY,
  STORE_SUPPLY_TAG_PREFIX,
  type DoctorDisbursementLine,
} from '@/lib/inventory-types';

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

function revalidateDisbursementPaths() {
  revalidatePath('/dashboard/inventory/doctor-disbursements');
  revalidatePath('/dashboard/inventory/safe');
  revalidatePath('/dashboard/invoices/expenses');
  revalidatePath('/dashboard/invoices/daily-report');
  revalidatePath('/dashboard/invoices/revenue-expenses');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard/safes');
  revalidatePath('/dashboard/finance/statements');
  revalidatePath('/dashboard/doctors/statement');
}

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function settleFullInvoiceToStoreInTx(
  tx: DbTx,
  params: {
    voucherNumber: string;
    doctorName: string;
    totalAmount: number;
    storeSharePercent: number;
    storeShareAmount: number;
    doctorSharePercent: number;
    doctorShareAmount: number;
    sourceSafeId: string | null;
    actorId: string;
    settlementDate: Date;
  }
) {
  const {
    voucherNumber,
    doctorName,
    totalAmount,
    storeSharePercent,
    storeShareAmount,
    doctorSharePercent,
    doctorShareAmount,
    sourceSafeId,
    actorId,
    settlementDate,
  } = params;

  const transferAmount = round2(totalAmount);

  // 1. Find or auto-create active STORE safe (خزينة المخزن)
  const storeSafeRows = await tx
    .select()
    .from(safes)
    .where(eq(safes.type, 'STORE'))
    .orderBy(asc(safes.createdAt));

  let storeSafe = storeSafeRows.find((s) => s.isActive) || storeSafeRows[0] || null;
  if (!storeSafe) {
    const [createdStoreSafe] = await tx
      .insert(safes)
      .values({
        name: 'خزينة المخزن',
        type: 'STORE',
        currentBalance: 0,
        isLinkedToAccounts: true,
        isActive: true,
        notes: 'خزينة مستقلة لحسابات ومشتريات وتوريدات المخزن',
      })
      .returning();
    storeSafe = createdStoreSafe;
  } else if (!storeSafe.isActive) {
    throw new Error('خزينة المخزن مغلقة حالياً ولا يمكن التوريد إليها');
  }

  // 2. Resolve source Clinic Safe
  let sourceSafe: typeof safes.$inferSelect | null = null;
  if (sourceSafeId) {
    const [found] = await tx
      .select()
      .from(safes)
      .where(eq(safes.id, sourceSafeId))
      .limit(1);
    if (!found) {
      throw new Error('خزينة العيادات المختارة غير موجودة');
    }
    sourceSafe = found;
  } else {
    const allSafes = await tx
      .select()
      .from(safes)
      .orderBy(asc(safes.createdAt), asc(safes.name));
    sourceSafe =
      allSafes.find(
        (s) => s.isActive && s.type !== 'STORE' && s.type !== 'OWNER'
      ) ||
      allSafes.find((s) => s.isActive && s.type !== 'STORE') ||
      null;
  }

  if (!sourceSafe) {
    throw new Error('لا توجد خزينة عيادات نشطة للصرف منها؛ يرجى إنشاء أو تفعيل خزينة عيادات أولاً');
  }
  if (!sourceSafe.isActive) {
    throw new Error('خزينة العيادات المختارة مغلقة حالياً ولا يمكن الصرف منها');
  }
  if (sourceSafe.id === storeSafe.id || sourceSafe.type === 'STORE') {
    throw new Error('لا يمكن اختيار خزينة المخزن كخزينة صرف لقيمة الفاتورة');
  }

  const transferRef = `TRF-SUP-${voucherNumber}-${String(Date.now()).slice(-4)}`;
  const docLabel = formatDoctorPrefix(doctorName);

  const shortBreakdownParts: string[] = [];
  if (storeShareAmount > 0) {
    shortBreakdownParts.push(`مركز ${storeSharePercent}%`);
  }
  if (doctorShareAmount > 0) {
    shortBreakdownParts.push(`طبيب ${doctorSharePercent}%`);
  }
  const shortBreakdown =
    shortBreakdownParts.length > 0 ? ` (${shortBreakdownParts.join(' / ')})` : '';

  // 3. Paired treasury transfer: TRANSFER_OUT from Clinic Safe -> TRANSFER_IN into Store Safe (100% of invoice)
  const sourceBefore = round2(Number(sourceSafe.currentBalance ?? 0));
  const sourceAfter = round2(sourceBefore - transferAmount);
  await tx
    .update(safes)
    .set({ currentBalance: sourceAfter })
    .where(eq(safes.id, sourceSafe.id));

  await tx.insert(safeTransactions).values({
    safeId: sourceSafe.id,
    userId: actorId,
    type: 'TRANSFER_OUT',
    amount: transferAmount,
    balanceBefore: sourceBefore,
    balanceAfter: sourceAfter,
    referenceId: transferRef,
    notes: `مستلزمات ${docLabel} — للمخزن${shortBreakdown}`,
  });

  const storeBefore = round2(Number(storeSafe.currentBalance ?? 0));
  const storeAfter = round2(storeBefore + transferAmount);
  await tx
    .update(safes)
    .set({ currentBalance: storeAfter })
    .where(eq(safes.id, storeSafe.id));

  await tx.insert(safeTransactions).values({
    safeId: storeSafe.id,
    userId: actorId,
    type: 'TRANSFER_IN',
    amount: transferAmount,
    balanceBefore: storeBefore,
    balanceAfter: storeAfter,
    referenceId: transferRef,
    notes: `مستلزمات ${docLabel} — من ${sourceSafe.name}${shortBreakdown}`,
  });

  // 4. Find or create dedicated Expense Category for Store Supply Transfers
  let [expCategory] = await tx
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.name, STORE_SUPPLY_EXPENSE_CATEGORY))
    .limit(1);

  if (!expCategory) {
    const [createdCat] = await tx
      .insert(expenseCategories)
      .values({
        name: STORE_SUPPLY_EXPENSE_CATEGORY,
        parentId: null,
        isActive: true,
      })
      .returning();
    expCategory = createdCat;
  }

  // 5. Insert linked Expense row (WITHOUT a duplicate safe_transaction since cash already moved via TRANSFER_OUT/TRANSFER_IN)
  const expenseVoucherNo = await generateNextExpenseVoucherNo(tx);
  const expenseDescription = `${STORE_SUPPLY_TAG_PREFIX}${voucherNumber}|SAFE:${sourceSafe.name}|DOC:${doctorName}|PCT:${storeSharePercent}%|CENTER:${storeShareAmount.toFixed(2)}|DOCAMT:${doctorShareAmount.toFixed(2)}] مستلزمات ${docLabel} (${voucherNumber})${shortBreakdown}`;

  const [expenseRow] = await tx
    .insert(expenses)
    .values({
      voucherNo: expenseVoucherNo,
      categoryId: expCategory.id,
      safeId: sourceSafe.id,
      amount: transferAmount,
      description: expenseDescription,
      expenseDate: settlementDate,
      isRetroactive: false,
      recordedById: actorId,
    })
    .returning();

  return {
    sourceSafeId: sourceSafe.id,
    sourceSafeName: sourceSafe.name,
    storeSafeId: storeSafe.id,
    storeSafeName: storeSafe.name,
    settledAmount: transferAmount,
    transferRef,
    centerExpenseId: expenseRow.id,
    expenseVoucherNo: expenseRow.voucherNo,
    storeSettledAt: new Date(),
  };
}

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'doctor-disbursements', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [disbursements, items, doctorRows, specRows, safeRows] = await Promise.all([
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
      db
        .select()
        .from(safes)
        .orderBy(asc(safes.createdAt), asc(safes.name)),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const safeMap = new Map(safeRows.map((s) => [s.id, s.name]));

    const primaryClinicSafes = safeRows.filter(
      (s) => s.isActive && s.type !== 'STORE' && s.type !== 'OWNER'
    );
    const clinicSafes =
      primaryClinicSafes.length > 0
        ? primaryClinicSafes
        : safeRows.filter((s) => s.isActive && s.type !== 'STORE');

    const storeSafe =
      safeRows.find((s) => s.type === 'STORE' && s.isActive) ||
      safeRows.find((s) => s.type === 'STORE') ||
      null;

    return NextResponse.json({
      disbursements: disbursements.map((d) => ({
        ...d,
        centerSourceSafeName: d.centerSourceSafeId
          ? safeMap.get(d.centerSourceSafeId) || null
          : null,
      })),
      items,
      doctors: doctorRows.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialtyName: specMap.get(d.specialtyId) || null,
      })),
      clinicSafes: clinicSafes.map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        currentBalance: Number(s.currentBalance ?? 0),
      })),
      storeSafe: storeSafe
        ? {
            id: storeSafe.id,
            name: storeSafe.name,
            type: storeSafe.type,
            currentBalance: Number(storeSafe.currentBalance ?? 0),
          }
        : null,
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
    const settleCenterShareNow = body?.settleCenterShareNow !== false;
    const centerSourceSafeId =
      typeof body?.centerSourceSafeId === 'string' && body.centerSourceSafeId.trim()
        ? body.centerSourceSafeId.trim()
        : null;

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

    if (settleCenterShareNow) {
      const lockCheck = await checkDateLockStatus({
        targetDate: disbursedDate,
        safeId: centerSourceSafeId,
      });
      if (lockCheck.isLocked) {
        return NextResponse.json(
          {
            error: lockCheck.lockReason,
            code: 'PERIOD_LOCKED',
            lockedUntilDate: lockCheck.lockedUntilDate,
          },
          { status: 423 }
        );
      }
    }

    const result = await db.transaction(async (tx) => {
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

      // Settle FULL invoice value (100%: center share + doctor share) into Store Safe + linked Expense if enabled and > 0
      let centerSettlementStatus: 'SETTLED' | 'PENDING' | 'NOT_APPLICABLE' =
        grandTotal <= 0 ? 'NOT_APPLICABLE' : 'PENDING';
      let settlementInfo: Awaited<ReturnType<typeof settleFullInvoiceToStoreInTx>> | null =
        null;

      if (grandTotal > 0 && settleCenterShareNow) {
        settlementInfo = await settleFullInvoiceToStoreInTx(tx, {
          voucherNumber,
          doctorName: doc.fullName,
          totalAmount: grandTotal,
          storeSharePercent,
          storeShareAmount,
          doctorSharePercent,
          doctorShareAmount,
          sourceSafeId: centerSourceSafeId,
          actorId: auth.dbUser!.id,
          settlementDate: disbursedDate,
        });
        centerSettlementStatus = 'SETTLED';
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
          centerSettlementStatus,
          centerSourceSafeId: settlementInfo?.sourceSafeId ?? null,
          storeSafeId: settlementInfo?.storeSafeId ?? null,
          storeTransferRef: settlementInfo?.transferRef ?? null,
          centerExpenseId: settlementInfo?.centerExpenseId ?? null,
          storeSettledAmount: settlementInfo?.settledAmount ?? null,
          storeSettledAt: settlementInfo?.storeSettledAt ?? null,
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

      return {
        voucher: {
          ...voucher,
          centerSourceSafeName: settlementInfo?.sourceSafeName ?? null,
        },
        settlementInfo,
      };
    });

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_DOCTOR_SUPPLIES_DISBURSEMENT',
      entity: 'InventoryDoctorDisbursement',
      entityId: result.voucher.id,
      newData: result.voucher,
    });

    revalidateDisbursementPaths();

    return NextResponse.json(
      { disbursement: result.voucher, settlement: result.settlementInfo },
      { status: 201 }
    );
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

    if (!id || (action !== 'CANCEL' && action !== 'SETTLE_STORE')) {
      return NextResponse.json(
        { error: 'بيانات الإجراء على فاتورة الصرف غير صحيحة' },
        { status: 400 }
      );
    }

    if (action === 'SETTLE_STORE') {
      const centerSourceSafeId =
        typeof body?.centerSourceSafeId === 'string' && body.centerSourceSafeId.trim()
          ? body.centerSourceSafeId.trim()
          : null;

      let settlementDate = new Date();
      if (body?.settlementDate) {
        const parsed = new Date(String(body.settlementDate));
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json(
            { error: 'تاريخ التوريد غير صالح' },
            { status: 400 }
          );
        }
        settlementDate = parsed;
      }

      const lockCheck = await checkDateLockStatus({
        targetDate: settlementDate,
        safeId: centerSourceSafeId,
      });
      if (lockCheck.isLocked) {
        return NextResponse.json(
          {
            error: lockCheck.lockReason,
            code: 'PERIOD_LOCKED',
            lockedUntilDate: lockCheck.lockedUntilDate,
          },
          { status: 423 }
        );
      }

      const settled = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(inventoryDoctorDisbursements)
          .where(eq(inventoryDoctorDisbursements.id, id));

        if (!existing) {
          throw new Error('فاتورة صرف المستلزمات غير موجودة');
        }
        if (existing.status !== 'POSTED') {
          throw new Error('لا يمكن توريد قيمة فاتورة ملغاة إلى خزينة المخزن');
        }
        const totalToSettle = round2(Number(existing.totalCost || 0));
        if (totalToSettle <= 0) {
          throw new Error('لا يوجد مبلغ مستحق للتوريد في هذه الفاتورة');
        }
        if (existing.centerSettlementStatus === 'SETTLED') {
          throw new Error('تم توريد قيمة هذه الفاتورة إلى خزينة المخزن مسبقاً');
        }

        const settlementInfo = await settleFullInvoiceToStoreInTx(tx, {
          voucherNumber: existing.voucherNumber,
          doctorName: existing.doctorName,
          totalAmount: totalToSettle,
          storeSharePercent: Number(existing.storeSharePercent || 0),
          storeShareAmount: round2(Number(existing.storeShareAmount || 0)),
          doctorSharePercent: Number(existing.doctorSharePercent || 0),
          doctorShareAmount: round2(Number(existing.doctorShareAmount || 0)),
          sourceSafeId: centerSourceSafeId,
          actorId: auth.dbUser!.id,
          settlementDate,
        });

        const [updatedRow] = await tx
          .update(inventoryDoctorDisbursements)
          .set({
            centerSettlementStatus: 'SETTLED',
            centerSourceSafeId: settlementInfo.sourceSafeId,
            storeSafeId: settlementInfo.storeSafeId,
            storeTransferRef: settlementInfo.transferRef,
            centerExpenseId: settlementInfo.centerExpenseId,
            storeSettledAmount: settlementInfo.settledAmount,
            storeSettledAt: settlementInfo.storeSettledAt,
          })
          .where(eq(inventoryDoctorDisbursements.id, id))
          .returning();

        return {
          voucher: {
            ...updatedRow,
            centerSourceSafeName: settlementInfo.sourceSafeName,
          },
          settlementInfo,
        };
      });

      await logAudit({
        userId: auth.dbUser!.id,
        action: 'SETTLE_DOCTOR_DISBURSEMENT_STORE_SHARE',
        entity: 'InventoryDoctorDisbursement',
        entityId: id,
        newData: settled.voucher,
      });

      revalidateDisbursementPaths();

      return NextResponse.json({
        disbursement: settled.voucher,
        settlement: settled.settlementInfo,
      });
    }

    // CANCEL action
    const [cancelPreview] = await db
      .select()
      .from(inventoryDoctorDisbursements)
      .where(eq(inventoryDoctorDisbursements.id, id))
      .limit(1);

    if (!cancelPreview) {
      return NextResponse.json(
        { error: 'فاتورة صرف المستلزمات غير موجودة' },
        { status: 404 }
      );
    }

    const previewSettledAmount = round2(
      Number(cancelPreview.storeSettledAmount ?? cancelPreview.storeShareAmount ?? 0)
    );
    if (
      cancelPreview.status === 'POSTED' &&
      cancelPreview.centerSettlementStatus === 'SETTLED' &&
      previewSettledAmount > 0
    ) {
      const cancelLock = await checkDateLockStatus({
        targetDate: cancelPreview.storeSettledAt || cancelPreview.disbursedDate,
        safeId: cancelPreview.centerSourceSafeId,
      });
      if (cancelLock.isLocked) {
        return NextResponse.json(
          {
            error:
              'لا يمكن إلغاء فاتورة صرف تم توريد قيمتها لخزينة المخزن ضمن فترة محاسبية مقفلة.',
            code: 'PERIOD_LOCKED',
            lockedUntilDate: cancelLock.lockedUntilDate,
          },
          { status: 423 }
        );
      }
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
        .set({
          status: 'CANCELLED',
          centerSettlementStatus:
            existing.centerSettlementStatus === 'SETTLED'
              ? 'CANCELLED'
              : existing.centerSettlementStatus,
          centerExpenseId: null,
        })
        .where(eq(inventoryDoctorDisbursements.id, id))
        .returning();

      // Reverse store-safe settlement if it was settled (uses exact storeSettledAmount for full-invoice vouchers, falling back to storeShareAmount for legacy ones)
      const settledAmount = round2(
        Number(existing.storeSettledAmount ?? existing.storeShareAmount ?? 0)
      );
      if (existing.centerSettlementStatus === 'SETTLED' && settledAmount > 0) {
        if (existing.centerExpenseId) {
          await tx
            .delete(expenses)
            .where(eq(expenses.id, existing.centerExpenseId));
        }

        if (existing.storeSafeId && existing.centerSourceSafeId) {
          const [storeSafe] = await tx
            .select()
            .from(safes)
            .where(eq(safes.id, existing.storeSafeId))
            .limit(1);
          const [sourceSafe] = await tx
            .select()
            .from(safes)
            .where(eq(safes.id, existing.centerSourceSafeId))
            .limit(1);

          const revRef = `REV-${existing.storeTransferRef || existing.voucherNumber}`;

          if (storeSafe && sourceSafe) {
            const storeBefore = round2(Number(storeSafe.currentBalance ?? 0));
            const storeAfter = round2(storeBefore - settledAmount);
            await tx
              .update(safes)
              .set({ currentBalance: storeAfter })
              .where(eq(safes.id, storeSafe.id));

            await tx.insert(safeTransactions).values({
              safeId: storeSafe.id,
              userId: auth.dbUser!.id,
              type: 'TRANSFER_OUT',
              amount: settledAmount,
              balanceBefore: storeBefore,
              balanceAfter: storeAfter,
              referenceId: revRef,
              notes: `عكس توريد فاتورة المستلزمات لإلغاء فاتورة الصرف (${existing.voucherNumber}) — إرجاع إلى ${sourceSafe.name}`,
            });

            const sourceBefore = round2(Number(sourceSafe.currentBalance ?? 0));
            const sourceAfter = round2(sourceBefore + settledAmount);
            await tx
              .update(safes)
              .set({ currentBalance: sourceAfter })
              .where(eq(safes.id, sourceSafe.id));

            await tx.insert(safeTransactions).values({
              safeId: sourceSafe.id,
              userId: auth.dbUser!.id,
              type: 'TRANSFER_IN',
              amount: settledAmount,
              balanceBefore: sourceBefore,
              balanceAfter: sourceAfter,
              referenceId: revRef,
              notes: `استرداد توريد فاتورة المستلزمات من ${storeSafe.name} لإلغاء فاتورة الصرف (${existing.voucherNumber})`,
            });
          }
        }
      }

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

    revalidateDisbursementPaths();

    return NextResponse.json({ disbursement: updated });
  } catch (error: unknown) {
    console.error('PATCH /api/inventory/doctor-disbursements error:', error);
    const msg =
      error instanceof Error ? error.message : 'تعذر تنفيذ الإجراء على فاتورة الصرف';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
