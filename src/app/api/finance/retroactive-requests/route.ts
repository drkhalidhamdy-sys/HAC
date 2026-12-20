import { NextResponse } from 'next/server';
import { asc, count, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctors,
  expenseCategories,
  expenses,
  invoiceItems,
  invoices,
  patients,
  paymentMethods,
  payments,
  refunds,
  retroactiveRequests,
  safes,
  safeTransactions,
  services,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  getPeriodLockPolicy,
  isPeriodLockAdmin,
  isValidYmd,
  validateEvidenceDataUrl,
} from '@/lib/period-lock';
import { logAudit } from '@/lib/security';
import { generateNextExpenseVoucherNo } from '@/lib/expense-voucher';
import {
  generateNextInvoiceNumber,
  generateNextReceiptNumber,
} from '@/lib/numbering';
import {
  lockDoctorInvoiceEarnings,
  reverseDoctorInvoiceEarnings,
} from '@/lib/doctor-earnings';

const ALLOWED_ENTITY_TYPES = new Set([
  'EXPENSE_ADD',
  'EXPENSE_ADJUST',
  'INVOICE_ADD',
  'INVOICE_ADJUST',
]);

function round2(n: number): number {
  return Math.round(Number(n || 0) * 100) / 100;
}

function revalidateAllFinancialPaths() {
  revalidatePath('/dashboard/invoices/period-lock');
  revalidatePath('/dashboard/invoices/expenses');
  revalidatePath('/dashboard/invoices/revenue-expenses');
  revalidatePath('/dashboard/invoices/list');
  revalidatePath('/dashboard/invoices/daily-report');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard/doctors/statement');
  revalidatePath('/dashboard/finance/statements');
  revalidatePath('/dashboard/settings/monitoring-log');
  revalidatePath('/dashboard');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const isAdmin = isPeriodLockAdmin(auth.dbUser);

    const [
      reqRows,
      userRows,
      safeRows,
      categoryRows,
      patientRows,
      doctorRows,
      serviceRows,
      recentExpenses,
      recentInvoices,
      policy,
    ] = await Promise.all([
      isAdmin
        ? db
            .select()
            .from(retroactiveRequests)
            .orderBy(desc(retroactiveRequests.createdAt))
            .limit(150)
        : db
            .select()
            .from(retroactiveRequests)
            .where(eq(retroactiveRequests.requestedById, auth.dbUser.id))
            .orderBy(desc(retroactiveRequests.createdAt))
            .limit(100),
      db
        .select({ id: users.id, fullName: users.fullName, role: users.role })
        .from(users),
      db.select().from(safes).orderBy(asc(safes.name)),
      db.select().from(expenseCategories).orderBy(asc(expenseCategories.name)),
      db
        .select({ id: patients.id, fullName: patients.fullName, fileNumber: patients.fileNumber })
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(120),
      db
        .select({ id: doctors.id, fullName: doctors.fullName, specialtyId: doctors.specialtyId })
        .from(doctors)
        .orderBy(asc(doctors.fullName)),
      db
        .select({ id: services.id, name: services.name, price: services.price })
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.name)),
      db
        .select({
          id: expenses.id,
          voucherNo: expenses.voucherNo,
          amount: expenses.amount,
          description: expenses.description,
          expenseDate: expenses.expenseDate,
          safeId: expenses.safeId,
          categoryId: expenses.categoryId,
        })
        .from(expenses)
        .orderBy(desc(expenses.expenseDate))
        .limit(80),
      db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          patientId: invoices.patientId,
          doctorId: invoices.doctorId,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
          invoiceDate: invoices.invoiceDate,
          createdAt: invoices.createdAt,
        })
        .from(invoices)
        .orderBy(desc(invoices.createdAt))
        .limit(80),
      getPeriodLockPolicy(),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));
    const safeMap = new Map(safeRows.map((s) => [s.id, s.name]));
    const patientMap = new Map(patientRows.map((p) => [p.id, p.fullName]));

    const hydratedRequests = reqRows.map((r) => ({
      ...r,
      requestedByName: userMap.get(r.requestedById) || 'مستخدم',
      reviewedByName: r.reviewedById ? userMap.get(r.reviewedById) || 'المدير العام' : null,
      safeName: r.safeId ? safeMap.get(r.safeId) || 'خزينة' : 'بدون خزينة',
    }));

    return NextResponse.json({
      requests: hydratedRequests,
      counts: {
        total: hydratedRequests.length,
        pending: hydratedRequests.filter((r) => r.status === 'PENDING').length,
        approved: hydratedRequests.filter((r) => r.status === 'APPROVED').length,
        rejected: hydratedRequests.filter((r) => r.status === 'REJECTED').length,
      },
      canApprove: isAdmin,
      policy,
      context: {
        safes: safeRows.filter((s) => s.isActive),
        categories: categoryRows.filter((c) => c.isActive),
        patients: patientRows,
        doctors: doctorRows,
        services: serviceRows,
        recentExpenses,
        recentInvoices: recentInvoices.map((inv) => ({
          ...inv,
          patientName: patientMap.get(inv.patientId) || 'مريض',
        })),
      },
    });
  } catch (error: any) {
    console.error('GET /api/finance/retroactive-requests error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحميل طلبات الأثر الرجعي' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const entityType =
      typeof body?.entityType === 'string'
        ? body.entityType.trim().toUpperCase()
        : '';
    const effectiveDate =
      typeof body?.effectiveDate === 'string' ? body.effectiveDate.trim() : '';
    const amount = round2(Number(body?.amount || 0));
    const safeId =
      typeof body?.safeId === 'string' && body.safeId.trim()
        ? body.safeId.trim()
        : null;
    const targetEntityId =
      typeof body?.targetEntityId === 'string' && body.targetEntityId.trim()
        ? body.targetEntityId.trim()
        : null;
    const reason =
      typeof body?.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
    const evidenceName =
      typeof body?.evidenceName === 'string' && body.evidenceName.trim()
        ? body.evidenceName.trim().slice(0, 180)
        : null;

    if (!ALLOWED_ENTITY_TYPES.has(entityType)) {
      return NextResponse.json(
        { error: 'نوع طلب الأثر الرجعي غير صالح' },
        { status: 400 }
      );
    }

    if (!isValidYmd(effectiveDate)) {
      return NextResponse.json(
        { error: 'يرجى تحديد تاريخ مستند فعلي صحيح (YYYY-MM-DD)' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(amount) || !(amount > 0)) {
      return NextResponse.json(
        { error: 'يرجى إدخال مبلغ صحيح أكبر من الصفر' },
        { status: 400 }
      );
    }

    if (reason.length < 5) {
      return NextResponse.json(
        { error: 'يرجى كتابة سبب تفصيلي واضح (5 أحرف على الأقل) لرفع طلب الأثر الرجعي' },
        { status: 400 }
      );
    }

    const evidenceCheck = validateEvidenceDataUrl(body?.evidenceDataUrl);
    if (!evidenceCheck.valid) {
      return NextResponse.json(
        { error: evidenceCheck.error || 'المستند المرفق غير صالح' },
        { status: 400 }
      );
    }

    if (safeId) {
      const [foundSafe] = await db
        .select({ id: safes.id, isActive: safes.isActive })
        .from(safes)
        .where(eq(safes.id, safeId))
        .limit(1);
      if (!foundSafe) {
        return NextResponse.json({ error: 'الخزينة المختارة غير موجودة' }, { status: 400 });
      }
    }

    const payload: Record<string, unknown> = {};

    if (entityType === 'EXPENSE_ADD') {
      const categoryId =
        typeof body?.categoryId === 'string' ? body.categoryId.trim() : '';
      const description =
        typeof body?.description === 'string' ? body.description.trim().slice(0, 500) : '';
      if (!categoryId) {
        return NextResponse.json({ error: 'يرجى اختيار بند المصروف' }, { status: 400 });
      }
      if (!description) {
        return NextResponse.json({ error: 'يرجى كتابة بيان المصروف' }, { status: 400 });
      }
      const [cat] = await db
        .select({ id: expenseCategories.id, name: expenseCategories.name })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, categoryId))
        .limit(1);
      if (!cat) {
        return NextResponse.json({ error: 'بند المصروف المختار غير موجود' }, { status: 400 });
      }
      payload.categoryId = cat.id;
      payload.categoryName = cat.name;
      payload.description = description;
    } else if (entityType === 'EXPENSE_ADJUST') {
      if (!targetEntityId) {
        return NextResponse.json(
          { error: 'يرجى اختيار سند المصروف الأصلي المراد عمل تسوية له' },
          { status: 400 }
        );
      }
      const [origExp] = await db
        .select()
        .from(expenses)
        .where(eq(expenses.id, targetEntityId))
        .limit(1);
      if (!origExp) {
        return NextResponse.json({ error: 'سند المصروف الأصلي غير موجود' }, { status: 404 });
      }
      const direction =
        body?.adjustmentDirection === 'INCREASE' ? 'INCREASE' : 'DECREASE';
      payload.originalVoucherNo = origExp.voucherNo;
      payload.originalAmount = Number(origExp.amount || 0);
      payload.originalDescription = origExp.description || '';
      payload.categoryId = origExp.categoryId;
      payload.adjustmentDirection = direction;
    } else if (entityType === 'INVOICE_ADD') {
      const patientId =
        typeof body?.patientId === 'string' ? body.patientId.trim() : '';
      const doctorId =
        typeof body?.doctorId === 'string' && body.doctorId.trim()
          ? body.doctorId.trim()
          : null;
      const serviceId =
        typeof body?.serviceId === 'string' && body.serviceId.trim()
          ? body.serviceId.trim()
          : null;
      const markAsPaid = body?.markAsPaid !== false;
      const notes =
        typeof body?.description === 'string' ? body.description.trim().slice(0, 500) : '';

      if (!patientId) {
        return NextResponse.json({ error: 'يرجى اختيار المريض' }, { status: 400 });
      }
      const [pat] = await db
        .select({ id: patients.id, fullName: patients.fullName })
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      if (!pat) {
        return NextResponse.json({ error: 'المريض المختار غير موجود' }, { status: 404 });
      }
      payload.patientId = pat.id;
      payload.patientName = pat.fullName;
      payload.doctorId = doctorId;
      payload.serviceId = serviceId;
      payload.markAsPaid = markAsPaid;
      payload.notes = notes;
    } else if (entityType === 'INVOICE_ADJUST') {
      if (!targetEntityId) {
        return NextResponse.json(
          { error: 'يرجى اختيار الفاتورة الأصلية المراد عمل تسوية / إشعار دائن لها' },
          { status: 400 }
        );
      }
      const [origInv] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, targetEntityId))
        .limit(1);
      if (!origInv) {
        return NextResponse.json({ error: 'الفاتورة الأصلية غير موجودة' }, { status: 404 });
      }
      const direction =
        body?.adjustmentDirection === 'INCREASE' ? 'INCREASE' : 'DECREASE';
      if (direction === 'DECREASE' && amount > Number(origInv.paidAmount || origInv.totalAmount || 0)) {
        return NextResponse.json(
          { error: 'مبلغ الإشعار الدائن / التسوية لا يمكن أن يتجاوز قيمة الفاتورة المدفوعة' },
          { status: 400 }
        );
      }
      payload.originalInvoiceNumber = origInv.invoiceNumber;
      payload.originalTotalAmount = Number(origInv.totalAmount || 0);
      payload.originalPaidAmount = Number(origInv.paidAmount || 0);
      payload.patientId = origInv.patientId;
      payload.doctorId = origInv.doctorId;
      payload.adjustmentDirection = direction;
    }

    const compactDate = effectiveDate.replace(/-/g, '');
    const requestNumber = `RET-${compactDate}-${String(Date.now()).slice(-4)}${Math.floor(Math.random() * 10)}`;

    const [created] = await db
      .insert(retroactiveRequests)
      .values({
        requestNumber,
        entityType,
        targetEntityId,
        effectiveDate,
        amount,
        safeId,
        reason,
        evidenceName,
        evidenceDataUrl: evidenceCheck.value,
        payload,
        status: 'PENDING',
        requestedById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_RETROACTIVE_REQUEST',
      entity: 'retroactive_requests',
      entityId: created.id,
      newData: {
        requestNumber: created.requestNumber,
        entityType: created.entityType,
        effectiveDate: created.effectiveDate,
        amount: created.amount,
        reason: created.reason,
        hasEvidence: Boolean(created.evidenceDataUrl),
      },
    });

    revalidateAllFinancialPaths();
    return NextResponse.json({ success: true, request: created }, { status: 201 });
  } catch (error: any) {
    console.error('POST /api/finance/retroactive-requests error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر إرسال طلب الأثر الرجعي' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!isPeriodLockAdmin(auth.dbUser)) {
    return NextResponse.json(
      { error: 'اعتماد أو رفض طلبات الأثر الرجعي مقتصر على المدير العام فقط' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const action =
      typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
    const reviewNotes =
      typeof body?.reviewNotes === 'string'
        ? body.reviewNotes.trim().slice(0, 600)
        : '';

    if (!id || (action !== 'APPROVE' && action !== 'REJECT')) {
      return NextResponse.json(
        { error: 'بيانات مراجعة الطلب غير صالحة' },
        { status: 400 }
      );
    }

    if (action === 'REJECT' && reviewNotes.length < 3) {
      return NextResponse.json(
        { error: 'يرجى كتابة سبب الرفض في ملاحظات المراجعة' },
        { status: 400 }
      );
    }

    const result = await db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(retroactiveRequests)
        .where(eq(retroactiveRequests.id, id))
        .limit(1);

      if (!reqRow) {
        throw new Error('طلب الأثر الرجعي غير موجود');
      }

      if (reqRow.status !== 'PENDING') {
        throw new Error('تمت مراجعة هذا الطلب مسبقاً ولا يمكن إعادة تنفيذه');
      }

      if (action === 'REJECT') {
        const [rejected] = await tx
          .update(retroactiveRequests)
          .set({
            status: 'REJECTED',
            reviewedById: auth.dbUser.id,
            reviewNotes: reviewNotes || 'مرفوض من المدير العام',
            reviewedAt: new Date(),
          })
          .where(eq(retroactiveRequests.id, id))
          .returning();

        return { updatedRequest: rejected, executedEntityId: null };
      }

      // APPROVE & ATOMICALLY EXECUTE TRANSPARENT RETROACTIVE ENTRY / ADJUSTMENT
      const payload = (reqRow.payload || {}) as Record<string, any>;
      const effectiveTimestamp = new Date(`${reqRow.effectiveDate}T12:00:00.000Z`);
      const amt = round2(reqRow.amount);
      let executedEntityId: string | null = null;

      if (reqRow.entityType === 'EXPENSE_ADD') {
        const categoryId = String(payload.categoryId || '');
        const categoryName = String(payload.categoryName || 'مصروف بأثر رجعي');
        const descText = `[أثر رجعي - طلب ${reqRow.requestNumber}] ${String(
          payload.description || reqRow.reason
        )}`;

        if (reqRow.safeId) {
          const [safe] = await tx
            .select()
            .from(safes)
            .where(eq(safes.id, reqRow.safeId))
            .limit(1);
          if (!safe) throw new Error('الخزينة المحددة في الطلب غير موجودة');

          const before = Number(safe.currentBalance ?? 0);
          const after = round2(before - amt);
          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, safe.id));

          await tx.insert(safeTransactions).values({
            safeId: safe.id,
            userId: auth.dbUser.id,
            type: 'EXPENSE',
            amount: amt,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: reqRow.requestNumber,
            notes: `[مصروف: ${categoryName}] ${descText}`,
          });
        }

        const voucherNo = await generateNextExpenseVoucherNo(tx);
        const [expRow] = await tx
          .insert(expenses)
          .values({
            voucherNo,
            categoryId,
            safeId: reqRow.safeId,
            amount: amt,
            description: descText,
            expenseDate: effectiveTimestamp,
            isRetroactive: true,
            retroactiveRequestId: reqRow.id,
            recordedById: reqRow.requestedById,
          })
          .returning();

        executedEntityId = expRow.id;
      } else if (reqRow.entityType === 'EXPENSE_ADJUST') {
        const direction =
          payload.adjustmentDirection === 'INCREASE' ? 'INCREASE' : 'DECREASE';
        const origVoucher = String(payload.originalVoucherNo || reqRow.targetEntityId || '');
        const categoryId = String(payload.categoryId || '');

        if (direction === 'DECREASE') {
          // Transparent reversal / credit back to safe WITHOUT deleting original locked expense
          if (reqRow.safeId) {
            const [safe] = await tx
              .select()
              .from(safes)
              .where(eq(safes.id, reqRow.safeId))
              .limit(1);
            if (!safe) throw new Error('الخزينة المحددة في الطلب غير موجودة');

            const before = Number(safe.currentBalance ?? 0);
            const after = round2(before + amt);
            await tx
              .update(safes)
              .set({ currentBalance: after })
              .where(eq(safes.id, safe.id));

            const [txRow] = await tx
              .insert(safeTransactions)
              .values({
                safeId: safe.id,
                userId: auth.dbUser.id,
                type: 'INCOME',
                amount: amt,
                balanceBefore: before,
                balanceAfter: after,
                referenceId: reqRow.requestNumber,
                notes: `[تسوية عكسية لمصروف ${origVoucher} - أثر رجعي ${reqRow.requestNumber}] ${reqRow.reason}`,
              })
              .returning();
            executedEntityId = txRow.id;
          }
        } else {
          // Additional supplementary expense voucher linked to original locked expense
          const descText = `[تسوية إضافية لمصروف ${origVoucher} - أثر رجعي ${reqRow.requestNumber}] ${reqRow.reason}`;
          if (reqRow.safeId) {
            const [safe] = await tx
              .select()
              .from(safes)
              .where(eq(safes.id, reqRow.safeId))
              .limit(1);
            if (!safe) throw new Error('الخزينة المحددة في الطلب غير موجودة');

            const before = Number(safe.currentBalance ?? 0);
            const after = round2(before - amt);
            await tx
              .update(safes)
              .set({ currentBalance: after })
              .where(eq(safes.id, safe.id));

            await tx.insert(safeTransactions).values({
              safeId: safe.id,
              userId: auth.dbUser.id,
              type: 'EXPENSE',
              amount: amt,
              balanceBefore: before,
              balanceAfter: after,
              referenceId: reqRow.requestNumber,
              notes: `[مصروف: تسوية أثر رجعي] ${descText}`,
            });
          }

          const voucherNo = await generateNextExpenseVoucherNo(tx);
          const [expRow] = await tx
            .insert(expenses)
            .values({
              voucherNo,
              categoryId,
              safeId: reqRow.safeId,
              amount: amt,
              description: descText,
              expenseDate: effectiveTimestamp,
              isRetroactive: true,
              retroactiveRequestId: reqRow.id,
              recordedById: reqRow.requestedById,
            })
            .returning();
          executedEntityId = expRow.id;
        }
      } else if (reqRow.entityType === 'INVOICE_ADD') {
        const patientId = String(payload.patientId || '');
        const doctorId = payload.doctorId ? String(payload.doctorId) : null;
        const serviceId = payload.serviceId ? String(payload.serviceId) : null;
        const markAsPaid = payload.markAsPaid !== false;
        const extraNotes = String(payload.notes || '').trim();

        const invoiceNumber = await generateNextInvoiceNumber(tx);

        let specialtyId: string | null = null;
        if (doctorId) {
          const [doc] = await tx
            .select({ specialtyId: doctors.specialtyId })
            .from(doctors)
            .where(eq(doctors.id, doctorId))
            .limit(1);
          if (doc?.specialtyId) specialtyId = doc.specialtyId;
        }

        const paidAmt = markAsPaid ? amt : 0;
        const invStatus = markAsPaid ? 'PAID' : 'DEFERRED';

        const [inv] = await tx
          .insert(invoices)
          .values({
            invoiceNumber,
            patientId,
            doctorId,
            specialtyId,
            createdById: reqRow.requestedById,
            subtotal: amt,
            discount: 0,
            tax: 0,
            totalAmount: amt,
            paidAmount: paidAmt,
            status: invStatus,
            notes: `[أثر رجعي - طلب ${reqRow.requestNumber}] ${extraNotes || reqRow.reason}`,
            invoiceDate: effectiveTimestamp,
            isRetroactive: true,
            retroactiveRequestId: reqRow.id,
          })
          .returning();

        if (serviceId) {
          await tx.insert(invoiceItems).values({
            invoiceId: inv.id,
            serviceId,
            quantity: 1,
            unitPrice: amt,
            totalPrice: amt,
          });
        }

        if (paidAmt > 0) {
          const [targetSafe] = reqRow.safeId
            ? await tx.select().from(safes).where(eq(safes.id, reqRow.safeId)).limit(1)
            : await tx.select().from(safes).where(eq(safes.isActive, true)).limit(1);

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
              amount: paidAmt,
              paidAt: effectiveTimestamp,
            });

            const before = Number(targetSafe.currentBalance ?? 0);
            const after = round2(before + paidAmt);

            await tx.insert(safeTransactions).values({
              safeId: targetSafe.id,
              userId: auth.dbUser.id,
              type: 'INCOME',
              amount: paidAmt,
              balanceBefore: before,
              balanceAfter: after,
              referenceId: inv.invoiceNumber,
              notes: `تحصيل فاتورة ${inv.invoiceNumber} [أثر رجعي - طلب ${reqRow.requestNumber}]`,
            });

            await tx
              .update(safes)
              .set({ currentBalance: after })
              .where(eq(safes.id, targetSafe.id));
          }
        }

        if (inv.status === 'PAID') {
          await lockDoctorInvoiceEarnings(tx, inv.id);
        }

        executedEntityId = inv.id;
      } else if (reqRow.entityType === 'INVOICE_ADJUST') {
        if (!reqRow.targetEntityId) {
          throw new Error('معرف الفاتورة الأصلية غير موجود');
        }
        const [origInv] = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.id, reqRow.targetEntityId))
          .limit(1);
        if (!origInv) throw new Error('الفاتورة الأصلية غير موجودة');

        const direction =
          payload.adjustmentDirection === 'INCREASE' ? 'INCREASE' : 'DECREASE';

        if (direction === 'DECREASE') {
          // Issue transparent credit note / refund record instead of silently altering locked invoice
          const [targetSafe] = reqRow.safeId
            ? await tx.select().from(safes).where(eq(safes.id, reqRow.safeId)).limit(1)
            : await tx.select().from(safes).where(eq(safes.isActive, true)).limit(1);
          if (!targetSafe) throw new Error('لا توجد خزينة نشطة لتنفيذ إشعار التسوية');

          const [refundRow] = await tx
            .insert(refunds)
            .values({
              invoiceId: origInv.id,
              safeId: targetSafe.id,
              approvedBy: auth.dbUser.id,
              amount: amt,
              reason: `[إشعار دائن بأثر رجعي - طلب ${reqRow.requestNumber}] ${reqRow.reason}`,
            })
            .returning();

          const before = Number(targetSafe.currentBalance ?? 0);
          const after = round2(before - amt);
          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, targetSafe.id));

          await tx.insert(safeTransactions).values({
            safeId: targetSafe.id,
            userId: auth.dbUser.id,
            type: 'REFUND',
            amount: amt,
            balanceBefore: before,
            balanceAfter: after,
            referenceId: origInv.invoiceNumber,
            notes: `[تسوية/إشعار دائن فاتورة ${origInv.invoiceNumber} - أثر رجعي ${reqRow.requestNumber}] ${reqRow.reason}`,
          });

          if (amt >= Number(origInv.paidAmount ?? 0)) {
            await tx
              .update(invoices)
              .set({ status: 'REFUNDED' })
              .where(eq(invoices.id, origInv.id));
            await reverseDoctorInvoiceEarnings(
              tx,
              origInv.id,
              `إشعار دائن بأثر رجعي (${reqRow.requestNumber})`
            );
          }

          executedEntityId = refundRow.id;
        } else {
          // Supplementary adjustment invoice (debit note) linked to original invoice
          const invoiceNumber = await generateNextInvoiceNumber(tx);

          const [adjInv] = await tx
            .insert(invoices)
            .values({
              invoiceNumber,
              patientId: origInv.patientId,
              doctorId: origInv.doctorId,
              specialtyId: origInv.specialtyId,
              createdById: reqRow.requestedById,
              subtotal: amt,
              discount: 0,
              tax: 0,
              totalAmount: amt,
              paidAmount: amt,
              status: 'PAID',
              notes: `[تسوية إضافية لفاتورة ${origInv.invoiceNumber} - أثر رجعي ${reqRow.requestNumber}] ${reqRow.reason}`,
              invoiceDate: effectiveTimestamp,
              isRetroactive: true,
              retroactiveRequestId: reqRow.id,
            })
            .returning();

          const [targetSafe] = reqRow.safeId
            ? await tx.select().from(safes).where(eq(safes.id, reqRow.safeId)).limit(1)
            : await tx.select().from(safes).where(eq(safes.isActive, true)).limit(1);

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
              invoiceId: adjInv.id,
              safeId: targetSafe.id,
              paymentMethodId: method.id,
              amount: amt,
              paidAt: effectiveTimestamp,
            });

            const before = Number(targetSafe.currentBalance ?? 0);
            const after = round2(before + amt);

            await tx.insert(safeTransactions).values({
              safeId: targetSafe.id,
              userId: auth.dbUser.id,
              type: 'INCOME',
              amount: amt,
              balanceBefore: before,
              balanceAfter: after,
              referenceId: adjInv.invoiceNumber,
              notes: `تحصيل فاتورة ${adjInv.invoiceNumber} [تسوية أثر رجعي ${reqRow.requestNumber}]`,
            });

            await tx
              .update(safes)
              .set({ currentBalance: after })
              .where(eq(safes.id, targetSafe.id));
          }

          await lockDoctorInvoiceEarnings(tx, adjInv.id);
          executedEntityId = adjInv.id;
        }
      }

      const [approved] = await tx
        .update(retroactiveRequests)
        .set({
          status: 'APPROVED',
          reviewedById: auth.dbUser.id,
          reviewNotes: reviewNotes || 'تم الاعتماد والتنفيذ المحاسبي',
          reviewedAt: new Date(),
          executedEntityId,
        })
        .where(eq(retroactiveRequests.id, id))
        .returning();

      return { updatedRequest: approved, executedEntityId };
    });

    await logAudit({
      userId: auth.dbUser.id,
      action:
        action === 'APPROVE'
          ? 'APPROVE_RETROACTIVE_REQUEST'
          : 'REJECT_RETROACTIVE_REQUEST',
      entity: 'retroactive_requests',
      entityId: result.updatedRequest.id,
      newData: {
        requestNumber: result.updatedRequest.requestNumber,
        entityType: result.updatedRequest.entityType,
        effectiveDate: result.updatedRequest.effectiveDate,
        amount: result.updatedRequest.amount,
        status: result.updatedRequest.status,
        reviewNotes: result.updatedRequest.reviewNotes,
        executedEntityId: result.executedEntityId,
      },
    });

    revalidateAllFinancialPaths();

    return NextResponse.json({
      success: true,
      request: result.updatedRequest,
    });
  } catch (error: any) {
    console.error('PATCH /api/finance/retroactive-requests error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تنفيذ إجراء المراجعة على الطلب' },
      { status: 500 }
    );
  }
}
