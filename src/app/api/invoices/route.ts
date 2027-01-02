import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  invoiceItems,
  invoices,
  patients,
  paymentMethods,
  payments,
  safes,
  safeTransactions,
  services,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveServerUserPermissions } from '@/lib/role-templates';
import { logAudit } from '@/lib/security';
import { awardInvoicePointsIfEligible } from '@/lib/hr-points-server';
import {
  lockDoctorInvoiceEarnings,
  reverseDoctorInvoiceEarnings,
} from '@/lib/doctor-earnings';
import {
  reverseInvoiceServiceSuppliesFromStoreSafe,
  settleInvoiceServiceSuppliesToStoreSafe,
} from '@/lib/service-supplies';
import { checkDateLockStatus } from '@/lib/period-lock';
import {
  generateNextInvoiceNumber,
  generateNextPatientFileNumber,
  generateNextReceiptNumber,
} from '@/lib/numbering';

const ALLOWED_STATUS_UPDATES = new Set([
  'NEW',
  'DEFERRED',
  'PARTIAL',
  'PAID',
  'CANCELLED',
]);

async function fetchHydratedInvoice(invoiceId: string) {
  return db.query.invoices.findFirst({
    where: eq(invoices.id, invoiceId),
    with: {
      patient: true,
      doctor: true,
      specialty: true,
      items: { with: { service: true } },
      payments: { with: { safe: true, paymentMethod: true } },
    },
  });
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();

    if (id) {
      const inv = await fetchHydratedInvoice(id);
      if (!inv) {
        return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
      }
      return NextResponse.json({ invoice: inv });
    }

    const list = await db.query.invoices.findMany({
      with: {
        patient: true,
        doctor: true,
        specialty: true,
        items: { with: { service: true } },
        payments: { with: { safe: true, paymentMethod: true } },
      },
      orderBy: [desc(invoices.createdAt)],
      limit: 100,
    });
    return NextResponse.json(list);
  } catch (error: any) {
    console.error('Invoices GET error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر جلب الفواتير' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    let patientId = body.patientId ? String(body.patientId) : '';
    const patientName = String(body.patientName || '').trim();

    let patientRecord: {
      id: string;
      fullName: string;
      fileNumber: string;
      phone: string;
    } | null = null;

    if (!patientId) {
      if (!patientName) {
        return NextResponse.json({ error: 'يرجى اختيار أو كتابة اسم المريض' }, { status: 400 });
      }
      const rand = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const fileNumber = await generateNextPatientFileNumber(db);
      const [createdPatient] = await db
        .insert(patients)
        .values({
          fullName: patientName,
          fileNumber,
          phone: `010${rand.slice(-8)}`,
        })
        .returning();
      patientId = createdPatient.id;
      patientRecord = {
        id: createdPatient.id,
        fullName: createdPatient.fullName,
        fileNumber: createdPatient.fileNumber,
        phone: createdPatient.phone,
      };
    } else {
      const [foundPatient] = await db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          fileNumber: patients.fileNumber,
          phone: patients.phone,
        })
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      if (foundPatient) patientRecord = foundPatient;
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

    // Resolve authoritative registered prices from DB so extra surcharges are validated cleanly
    const resolvedItems: Array<{
      id: string;
      serviceId: string | null;
      name: string;
      qty: number;
      basePrice: number;
      extraPrice: number;
      unitPrice: number;
      totalPrice: number;
    }> = [];

    for (const item of rawItems) {
      const qty = Math.max(1, Math.floor(Number(item?.qty || 1)));
      let dbService: { id: string; name: string; price: number } | undefined;
      if (item?.id) {
        const [found] = await db
          .select({ id: services.id, name: services.name, price: services.price })
          .from(services)
          .where(eq(services.id, String(item.id)))
          .limit(1);
        dbService = found;
      }

      const basePrice = round2(
        Math.max(
          0,
          dbService
            ? Number(dbService.price ?? 0)
            : Number(item?.basePrice ?? item?.price ?? 0)
        )
      );
      const rawExtra =
        item?.extraPrice !== undefined && item?.extraPrice !== null && item?.extraPrice !== ''
          ? Number(item.extraPrice)
          : Number(item?.price ?? basePrice) - basePrice;
      const extraPrice =
        Number.isFinite(rawExtra) && rawExtra > 0 ? round2(rawExtra) : 0;
      const unitPrice = round2(basePrice + extraPrice);

      resolvedItems.push({
        id: String(item?.id || ''),
        serviceId: dbService?.id ?? null,
        name: String(dbService?.name || item?.name || 'خدمة'),
        qty,
        basePrice,
        extraPrice,
        unitPrice,
        totalPrice: round2(unitPrice * qty),
      });
    }

    const totalSurcharge = round2(
      resolvedItems.reduce((sum, i) => sum + i.extraPrice * i.qty, 0)
    );
    const subtotal =
      resolvedItems.length > 0
        ? round2(resolvedItems.reduce((sum, i) => sum + i.totalPrice, 0))
        : round2(Math.max(0, Number(body.subtotal ?? 0)));
    const discount = round2(Math.max(0, Number(body.discount || 0)));
    const tax = round2(Math.max(0, Number(body.tax || 0)));
    const totalAmount = round2(
      Math.max(
        0,
        resolvedItems.length > 0
          ? subtotal - discount + tax
          : Number(body.totalAmount ?? body.amount ?? subtotal - discount + tax)
      )
    );
    const paidAmount = round2(
      Math.max(
        0,
        Number(body.paidAmount !== undefined ? body.paidAmount : body.status === 'PAID' ? totalAmount : 0)
      )
    );
    const status =
      body.status || (paidAmount >= totalAmount ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'NEW');

    const hasDiscount = discount > 0;
    const hasSurcharge = totalSurcharge > 0;
    const adjustmentReason = String(body.adjustmentReason || '').trim().slice(0, 400);
    const adjustmentApprovedBy = String(body.adjustmentApprovedBy || '').trim().slice(0, 160);

    if (hasDiscount || hasSurcharge) {
      if (!adjustmentReason) {
        return NextResponse.json(
          { error: 'يرجى توضيح سبب الخصم أو الزيادة (حقل إجباري)' },
          { status: 400 }
        );
      }
      if (!adjustmentApprovedBy) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم المسؤول الذي اعتمد الخصم أو الزيادة (حقل إجباري)' },
          { status: 400 }
        );
      }
    }

    let specialtyId: string | null = null;
    if (body.specialty) {
      const [spec] = await db
        .select()
        .from(specialties)
        .where(eq(specialties.name, String(body.specialty)))
        .limit(1);
      if (spec) specialtyId = spec.id;
    }

    const itemsSummary = resolvedItems
      .map((i) =>
        i.extraPrice > 0
          ? `${i.name} (${i.qty}×${i.unitPrice} [أساسي ${i.basePrice} + زيادة ${i.extraPrice}])`
          : `${i.name} (${i.qty}×${i.unitPrice})`
      )
      .join(' | ');
    const adjustmentLabel =
      hasDiscount && hasSurcharge
        ? 'سبب الخصم والزيادة'
        : hasDiscount
        ? 'سبب الخصم'
        : 'سبب الزيادة';
    const notesParts = [
      body.nurseName ? `التمريض: ${body.nurseName}` : '',
      itemsSummary,
      hasSurcharge ? `زيادة سعر عن الخدمة: +${totalSurcharge.toFixed(2)} EGP` : '',
      hasDiscount ? `خصم: ${discount.toFixed(2)} EGP` : '',
      hasDiscount || hasSurcharge ? `${adjustmentLabel}: ${adjustmentReason}` : '',
      hasDiscount || hasSurcharge ? `المسؤول المعتمد: ${adjustmentApprovedBy}` : '',
      body.notes ? String(body.notes) : '',
    ].filter(Boolean);

    const effectiveInvoiceDate =
      typeof body.invoiceDate === 'string' && body.invoiceDate.trim()
        ? new Date(body.invoiceDate)
        : new Date();

    if (Number.isNaN(effectiveInvoiceDate.getTime())) {
      return NextResponse.json({ error: 'تاريخ الفاتورة غير صالح' }, { status: 400 });
    }

    const invoiceLockCheck = await checkDateLockStatus({
      targetDate: effectiveInvoiceDate,
      safeId: body.safeId ? String(body.safeId) : null,
    });
    if (invoiceLockCheck.isLocked) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BLOCKED_LOCKED_PERIOD_INVOICE_CREATE',
        entity: 'invoices',
        entityId: patientId,
        newData: {
          totalAmount,
          targetDate: invoiceLockCheck.targetYmd,
          lockSource: invoiceLockCheck.lockSource,
          lockedUntilDate: invoiceLockCheck.lockedUntilDate,
        },
      });
      return NextResponse.json(
        {
          error: invoiceLockCheck.lockReason,
          code: 'PERIOD_LOCKED',
          lockedUntilDate: invoiceLockCheck.lockedUntilDate,
        },
        { status: 423 }
      );
    }

    let createdReceiptNumber: string | null = null;
    let createdSafeName: string | null = null;
    let createdPaymentMethodName: string | null = null;

    const createdInvoice = await db.transaction(async (tx) => {
      const invoiceNumber = await generateNextInvoiceNumber(tx);

      const [inv] = await tx
        .insert(invoices)
        .values({
          invoiceNumber,
          patientId,
          doctorId: body.doctorId || null,
          specialtyId,
          appointmentId: body.appointmentId || null,
          createdById: auth.dbUser.id,
          subtotal,
          discount,
          tax,
          totalAmount,
          paidAmount,
          status,
          notes: notesParts.join(' — ') || null,
          invoiceDate: effectiveInvoiceDate,
          isRetroactive: invoiceLockCheck.isBackdated,
        })
        .returning();

      for (const item of resolvedItems) {
        if (!item.serviceId) continue;
        await tx.insert(invoiceItems).values({
          invoiceId: inv.id,
          serviceId: item.serviceId,
          quantity: item.qty,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
        });
      }

      if (paidAmount > 0) {
        const requestedSafeId = body.safeId ? String(body.safeId).trim() : '';
        let [targetSafe] = requestedSafeId
          ? await tx.select().from(safes).where(eq(safes.id, requestedSafeId)).limit(1)
          : await tx
              .select()
              .from(safes)
              .where(and(eq(safes.isActive, true), eq(safes.isLinkedToAccounts, true)))
              .limit(1);

        if (requestedSafeId && !targetSafe) {
          throw new Error('الخزينة المختارة غير موجودة');
        }
        if (targetSafe && !targetSafe.isLinkedToAccounts) {
          throw new Error('لا يمكن التحصيل في خزينة غير مرتبطة بالحسابات');
        }

        if (targetSafe) {
          let [method] = await tx
            .select()
            .from(paymentMethods)
            .where(eq(paymentMethods.isActive, true))
            .limit(1);
          if (!method) {
            [method] = await tx
              .insert(paymentMethods)
              .values({ name: 'كاش (نقدي)', isActive: true })
              .returning();
          }

          const receiptNumber = await generateNextReceiptNumber(tx);
          createdReceiptNumber = receiptNumber;
          createdSafeName = targetSafe.name;
          createdPaymentMethodName = method.name;

          await tx.insert(payments).values({
            receiptNumber,
            invoiceId: inv.id,
            safeId: targetSafe.id,
            paymentMethodId: method.id,
            amount: paidAmount,
          });

          const before = Number(targetSafe.currentBalance ?? 0);
          const after = before + paidAmount;

          await tx.insert(safeTransactions).values({
            safeId: targetSafe.id,
            userId: auth.dbUser.id,
            type: 'INCOME',
            amount: paidAmount,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: inv.invoiceNumber,
            notes: `تحصيل فاتورة ${inv.invoiceNumber}`,
          });

          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, targetSafe.id));
        }
      }

      if (inv.status === 'PAID') {
        await lockDoctorInvoiceEarnings(tx, inv.id);
        await settleInvoiceServiceSuppliesToStoreSafe(tx, {
          invoiceId: inv.id,
          actorId: auth.dbUser.id,
          preferredSourceSafeId: body.safeId ? String(body.safeId) : null,
        });
      }

      return inv;
    });

    await awardInvoicePointsIfEligible({
      invoiceId: createdInvoice.id,
      invoiceNumber: createdInvoice.invoiceNumber,
      employeeId: auth.dbUser.id,
      status: createdInvoice.status,
      createdAt: createdInvoice.createdAt,
      createdById: auth.dbUser.id,
    });

    if (hasDiscount || hasSurcharge) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'INVOICE_PRICE_ADJUSTMENT',
        entity: 'invoices',
        entityId: createdInvoice.id,
        newData: {
          invoiceNumber: createdInvoice.invoiceNumber,
          patientId,
          discount,
          surcharge: totalSurcharge,
          subtotal,
          totalAmount,
          adjustmentReason,
          adjustmentApprovedBy,
        },
      });
    }

    if (invoiceLockCheck.isBackdated) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BACKDATED_INVOICE_CREATE',
        entity: 'invoices',
        entityId: createdInvoice.id,
        newData: {
          invoiceNumber: createdInvoice.invoiceNumber,
          totalAmount: createdInvoice.totalAmount,
          paidAmount: createdInvoice.paidAmount,
          effectiveDate: invoiceLockCheck.targetYmd,
          recordedDate: invoiceLockCheck.todayYmd,
          isRetroactive: true,
        },
      });
    }

    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/invoices/revenue-expenses');
    revalidatePath('/dashboard/invoices/period-lock');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/finance/statements');
    revalidatePath('/dashboard/inventory/safe');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/specialties/supplies');

    return NextResponse.json({
      success: true,
      invoice: createdInvoice,
      receiptNumber: createdReceiptNumber,
      safeName: createdSafeName,
      paymentMethodName: createdPaymentMethodName,
      patient: patientRecord,
      items: resolvedItems,
    });
  } catch (error: any) {
    console.error('Invoices POST error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر إنشاء الفاتورة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const dbUser = auth.dbUser;
  const eff = await resolveServerUserPermissions(dbUser.role, dbUser.permissions);
  const isSuperAdmin = dbUser.role === 'SUPER_ADMIN';
  const canEditInvoices =
    isSuperAdmin ||
    Boolean(
      eff.subModules['invoices:list']?.edit ||
        eff.subModules['invoices:all-invoices']?.edit
    );
  const canCollectOrAddItems =
    canEditInvoices ||
    Boolean(
      eff.subModules['invoices:list']?.create ||
        eff.subModules['invoices:receivables']?.create ||
        eff.subModules['invoices:receivables']?.edit
    );
  const canRefundOrCancel = isSuperAdmin || Boolean(eff.critical.createRefund);

  if (!canCollectOrAddItems && !canRefundOrCancel) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل أو تحصيل الفواتير' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action.trim().toUpperCase() : 'COLLECT';
    const invoiceId = typeof body?.invoiceId === 'string' ? body.invoiceId.trim() : '';

    if (!invoiceId) {
      return NextResponse.json({ error: 'معرف الفاتورة مطلوب' }, { status: 400 });
    }

    // Mode 1: Update invoice status & follow-up notes
    if (action === 'UPDATE_STATUS') {
      const nextStatus = typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';
      const notes =
        body?.notes !== undefined
          ? String(body.notes ?? '').trim().slice(0, 1000) || null
          : undefined;

      if (nextStatus === 'REFUNDED') {
        return NextResponse.json(
          { error: 'لا يمكن تحويل الفاتورة إلى مرتجع عبر تغيير الحالة؛ يجب استخدام إجراء إرجاع الفاتورة الرسمي' },
          { status: 403 }
        );
      }

      if (!ALLOWED_STATUS_UPDATES.has(nextStatus)) {
        return NextResponse.json(
          { error: 'حالة الفاتورة المختارة غير صالحة' },
          { status: 400 }
        );
      }

      if (nextStatus === 'CANCELLED') {
        if (!canRefundOrCancel) {
          await logAudit({
            userId: dbUser.id,
            action: 'BLOCKED_UNAUTHORIZED_INVOICE_CANCEL',
            entity: 'Invoice',
            entityId: invoiceId,
            newData: { role: dbUser.role, attemptedStatus: 'CANCELLED' },
          }).catch(() => {});
          return NextResponse.json(
            { error: 'ليس لديك صلاحية إلغاء أو إرجاع الفواتير' },
            { status: 403 }
          );
        }
      } else if (!canEditInvoices) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية تعديل حالة الفواتير' },
          { status: 403 }
        );
      }

      const [existing] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
      }

      if (existing.status === 'REFUNDED' && nextStatus !== 'REFUNDED') {
        return NextResponse.json(
          { error: 'لا يمكن تغيير حالة فاتورة تم عمل مرتجع مالي لها' },
          { status: 400 }
        );
      }

      if (nextStatus === 'CANCELLED' && Number(existing.paidAmount || 0) > 0) {
        return NextResponse.json(
          {
            error:
              'لا يمكن إلغاء فاتورة تحتوي على مبالغ محصلة؛ يجب تنفيذ «إرجاع فاتورة» رسمياً لخصم المبلغ من الخزينة وعكس الحسابات.',
          },
          { status: 400 }
        );
      }

      if (nextStatus !== existing.status) {
        const statusLockCheck = await checkDateLockStatus({
          targetDate: existing.invoiceDate ?? existing.createdAt,
        });
        if (statusLockCheck.isLocked) {
          await logAudit({
            userId: dbUser.id,
            action: 'BLOCKED_LOCKED_PERIOD_INVOICE_EDIT',
            entity: 'invoices',
            entityId: existing.id,
            oldData: { status: existing.status, invoiceNumber: existing.invoiceNumber },
            newData: {
              attemptedStatus: nextStatus,
              lockedUntilDate: statusLockCheck.lockedUntilDate,
            },
          });
          return NextResponse.json(
            {
              error:
                'لا يمكن تعديل حالة فاتورة ضمن فترة مقفلة مباشرة؛ يرجى رفع طلب «تسوية / إشعار دائن لفاتورة» بأثر رجعي لاعتماد المدير العام.',
              code: 'PERIOD_LOCKED',
              lockedUntilDate: statusLockCheck.lockedUntilDate,
            },
            { status: 423 }
          );
        }
      }

      const [saved] = await db
        .update(invoices)
        .set({
          status: nextStatus,
          ...(notes !== undefined ? { notes } : {}),
        })
        .where(eq(invoices.id, invoiceId))
        .returning();

      if (saved.status === 'PAID') {
        await lockDoctorInvoiceEarnings(db, saved.id);
        await settleInvoiceServiceSuppliesToStoreSafe(db, {
          invoiceId: saved.id,
          actorId: dbUser.id,
        });
      } else if (saved.status === 'CANCELLED' || saved.status === 'REFUNDED') {
        const revReason =
          saved.status === 'CANCELLED' ? 'إلغاء فاتورة' : 'مرتجع فاتورة';
        await reverseDoctorInvoiceEarnings(db, saved.id, revReason);
        await reverseInvoiceServiceSuppliesFromStoreSafe(db, {
          invoiceId: saved.id,
          actorId: dbUser.id,
          reason: revReason,
        });
      }

      await logAudit({
        userId: dbUser.id,
        action: 'UPDATE_INVOICE_STATUS',
        entity: 'Invoice',
        entityId: saved.id,
        oldData: { status: existing.status, notes: existing.notes },
        newData: { status: saved.status, notes: saved.notes },
      });

      const hydrated = await fetchHydratedInvoice(saved.id);

      revalidatePath('/dashboard/invoices/list');
      revalidatePath('/dashboard/invoices');
      revalidatePath('/dashboard/invoices/receivables');
      revalidatePath('/dashboard/treasury');
      revalidatePath('/dashboard/safes');
      revalidatePath('/dashboard/inventory/safe');
      revalidatePath('/dashboard/specialties/supplies');
      revalidatePath('/dashboard/doctors/statement');
      revalidatePath('/dashboard/finance/statements');

      return NextResponse.json({ success: true, invoice: hydrated ?? saved });
    }

    // Mode 1.5: Add an extra service line item to an existing open invoice
    if (action === 'ADD_ITEM') {
      if (!canCollectOrAddItems) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية إضافة بنود أو تحصيل دفعات على الفواتير' },
          { status: 403 }
        );
      }
      const serviceId = typeof body?.serviceId === 'string' ? body.serviceId.trim() : '';
      const qty = Math.max(1, Math.floor(Number(body?.quantity ?? body?.qty ?? 1) || 1));
      const extraPrice = Math.round(Math.max(0, Number(body?.extraPrice ?? 0) || 0) * 100) / 100;
      const adjustmentReason = String(body?.adjustmentReason || '').trim().slice(0, 400);
      const adjustmentApprovedBy = String(body?.adjustmentApprovedBy || '').trim().slice(0, 160);

      if (!serviceId) {
        return NextResponse.json({ error: 'يرجى اختيار الخدمة المراد إضافتها' }, { status: 400 });
      }
      if (extraPrice > 0 && (!adjustmentReason || !adjustmentApprovedBy)) {
        return NextResponse.json(
          { error: 'يرجى إدخال سبب الزيادة واسم المسؤول المعتمد' },
          { status: 400 }
        );
      }

      const [existing] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 });
      }
      if (existing.status === 'CANCELLED' || existing.status === 'REFUNDED') {
        return NextResponse.json(
          { error: 'لا يمكن إضافة خدمات إلى فاتورة ملغاة أو مرتجعة' },
          { status: 400 }
        );
      }

      const lockCheck = await checkDateLockStatus({
        targetDate: existing.invoiceDate ?? existing.createdAt,
      });
      if (lockCheck.isLocked) {
        return NextResponse.json(
          {
            error:
              'لا يمكن تعديل فاتورة ضمن فترة مقفلة مباشرة؛ يرجى رفع طلب تسوية بأثر رجعي.',
            code: 'PERIOD_LOCKED',
            lockedUntilDate: lockCheck.lockedUntilDate,
          },
          { status: 423 }
        );
      }

      const [dbService] = await db
        .select()
        .from(services)
        .where(eq(services.id, serviceId))
        .limit(1);

      if (!dbService) {
        return NextResponse.json({ error: 'الخدمة المختارة غير موجودة' }, { status: 404 });
      }

      const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
      const basePrice = round2(Math.max(0, Number(dbService.price || 0)));
      const unitPrice = round2(basePrice + extraPrice);
      const lineTotal = round2(unitPrice * qty);

      const saved = await db.transaction(async (tx) => {
        await tx.insert(invoiceItems).values({
          invoiceId: existing.id,
          serviceId: dbService.id,
          quantity: qty,
          unitPrice,
          totalPrice: lineTotal,
        });

        const nextSubtotal = round2(Number(existing.subtotal || 0) + lineTotal);
        const nextTotal = round2(Number(existing.totalAmount || 0) + lineTotal);
        const paid = round2(Number(existing.paidAmount || 0));
        const nextStatus =
          paid >= nextTotal && nextTotal > 0
            ? 'PAID'
            : paid > 0
            ? 'PARTIAL'
            : existing.status || 'NEW';

        const extraNote =
          extraPrice > 0
            ? `إضافة خدمة: ${dbService.name} (${qty}×${unitPrice} [أساسي ${basePrice} + زيادة ${extraPrice}]) — سبب الزيادة: ${adjustmentReason} — المسؤول المعتمد: ${adjustmentApprovedBy}`
            : `إضافة خدمة: ${dbService.name} (${qty}×${unitPrice})`;
        const nextNotes = [existing.notes, extraNote].filter(Boolean).join(' — ');

        const [updatedInv] = await tx
          .update(invoices)
          .set({
            subtotal: nextSubtotal,
            totalAmount: nextTotal,
            status: nextStatus,
            notes: nextNotes,
          })
          .where(eq(invoices.id, existing.id))
          .returning();

        return updatedInv;
      });

      await logAudit({
        userId: dbUser.id,
        action: 'ADD_INVOICE_ITEM',
        entity: 'Invoice',
        entityId: saved.id,
        oldData: {
          subtotal: existing.subtotal,
          totalAmount: existing.totalAmount,
          status: existing.status,
        },
        newData: {
          addedService: dbService.name,
          quantity: qty,
          unitPrice,
          lineTotal,
          subtotal: saved.subtotal,
          totalAmount: saved.totalAmount,
          status: saved.status,
        },
      });

      const hydrated = await fetchHydratedInvoice(saved.id);

      revalidatePath('/dashboard/invoices/list');
      revalidatePath('/dashboard/invoices');
      revalidatePath('/dashboard/invoices/receivables');
      revalidatePath('/dashboard/patients/statement');
      revalidatePath('/dashboard/doctors/statement');
      revalidatePath('/dashboard/finance/statements');

      return NextResponse.json({ success: true, invoice: hydrated ?? saved });
    }

    // Mode 2: Collect remaining/partial payment into a safe
    if (!canCollectOrAddItems) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية إضافة بنود أو تحصيل دفعات على الفواتير' },
        { status: 403 }
      );
    }
    const collectAmount = Number(body?.amount || 0);
    const safeId = typeof body?.safeId === 'string' && body.safeId.trim() ? body.safeId.trim() : '';

    if (!Number.isFinite(collectAmount) || !(collectAmount > 0)) {
      return NextResponse.json(
        { error: 'يرجى تحديد الفاتورة وإدخال مبلغ تحصيل صحيح أكبر من الصفر' },
        { status: 400 }
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1);

      if (!inv) {
        throw new Error('الفاتورة غير موجودة');
      }

      if (inv.status === 'CANCELLED' || inv.status === 'REFUNDED') {
        throw new Error('لا يمكن التحصيل على فاتورة ملغاة أو مرتجعة');
      }

      const total = Number(inv.totalAmount ?? 0);
      const currentPaid = Number(inv.paidAmount ?? 0);
      const remaining = Math.max(0, total - currentPaid);

      if (remaining <= 0) {
        throw new Error('هذه الفاتورة مسددة بالكامل بالفعل');
      }

      const appliedAmount = Math.min(collectAmount, remaining);
      const nextPaid = Number((currentPaid + appliedAmount).toFixed(2));
      const nextStatus = nextPaid >= total ? 'PAID' : 'PARTIAL';

      let [targetSafe] = safeId
        ? await tx.select().from(safes).where(eq(safes.id, safeId)).limit(1)
        : await tx
            .select()
            .from(safes)
            .where(and(eq(safes.isActive, true), eq(safes.isLinkedToAccounts, true)))
            .limit(1);

      if (safeId && !targetSafe) {
        throw new Error('الخزينة المختارة غير موجودة');
      }
      if (targetSafe && !targetSafe.isLinkedToAccounts) {
        throw new Error('لا يمكن التحصيل في خزينة غير مرتبطة بالحسابات');
      }

      if (targetSafe) {
        let [method] = await tx
          .select()
          .from(paymentMethods)
          .where(eq(paymentMethods.isActive, true))
          .limit(1);
        if (!method) {
          [method] = await tx
            .insert(paymentMethods)
            .values({ name: 'كاش (نقدي)', isActive: true })
            .returning();
        }

        const receiptNumber = await generateNextReceiptNumber(tx);

        await tx.insert(payments).values({
          receiptNumber,
          invoiceId: inv.id,
          safeId: targetSafe.id,
          paymentMethodId: method.id,
          amount: appliedAmount,
        });

        const before = Number(targetSafe.currentBalance ?? 0);
        const after = Number((before + appliedAmount).toFixed(2));

        await tx.insert(safeTransactions).values({
          safeId: targetSafe.id,
          userId: auth.dbUser.id,
          type: 'INCOME',
          amount: appliedAmount,
          balanceBefore: before,
          balanceAfter: after,
          referenceId: inv.invoiceNumber,
          notes: `تحصيل متبقي فاتورة ${inv.invoiceNumber}`,
        });

        await tx
          .update(safes)
          .set({ currentBalance: after })
          .where(eq(safes.id, targetSafe.id));
      }

      const nextNotes = inv.notes?.includes('تحصيل')
        ? inv.notes
        : [inv.notes, `تحصيل متبقي (${appliedAmount.toFixed(2)} ج.م)`]
            .filter(Boolean)
            .join(' — ');

      const [saved] = await tx
        .update(invoices)
        .set({
          paidAmount: nextPaid,
          status: nextStatus,
          notes: nextNotes,
        })
        .where(eq(invoices.id, inv.id))
        .returning();

      if (saved.status === 'PAID') {
        await lockDoctorInvoiceEarnings(tx, saved.id);
        await settleInvoiceServiceSuppliesToStoreSafe(tx, {
          invoiceId: saved.id,
          actorId: auth.dbUser.id,
          preferredSourceSafeId: targetSafe?.id || null,
        });
      }

      return saved;
    });

    await awardInvoicePointsIfEligible({
      invoiceId: updated.id,
      invoiceNumber: updated.invoiceNumber,
      employeeId: updated.createdById || auth.dbUser.id,
      status: updated.status,
      createdAt: updated.createdAt,
      createdById: auth.dbUser.id,
    });

    const hydrated = await fetchHydratedInvoice(updated.id);

    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard/invoices/receivables');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/inventory/safe');
    revalidatePath('/dashboard/specialties/supplies');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/finance/statements');

    return NextResponse.json({ success: true, invoice: hydrated ?? updated });
  } catch (error: any) {
    console.error('Invoices PATCH error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحصيل المبلغ المتبقي' },
      { status: 500 }
    );
  }
}
