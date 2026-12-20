import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  invoices,
  patientLoyaltyTransactions,
  patients,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';
import {
  computeAutoPoints,
  extractLoyaltySettingsFromTemplates,
} from '@/lib/loyalty-settings';

const ALLOWED_TYPES = new Set(['EARN', 'BONUS', 'REDEEM', 'DEDUCT']);

function checkLoyaltyPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['patients:loyalty']?.[action]);
}

function isPositiveType(type: string): boolean {
  return type === 'EARN' || type === 'BONUS';
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkLoyaltyPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض نقاط الولاء' },
      { status: 403 }
    );
  }

  try {
    const [txRows, patientRows, invoiceRows] = await Promise.all([
      db
        .select({
          id: patientLoyaltyTransactions.id,
          patientId: patientLoyaltyTransactions.patientId,
          patientName: patients.fullName,
          patientFileNumber: patients.fileNumber,
          type: patientLoyaltyTransactions.type,
          points: patientLoyaltyTransactions.points,
          amountValue: patientLoyaltyTransactions.amountValue,
          reason: patientLoyaltyTransactions.reason,
          referenceNo: patientLoyaltyTransactions.referenceNo,
          createdAt: patientLoyaltyTransactions.createdAt,
        })
        .from(patientLoyaltyTransactions)
        .leftJoin(patients, eq(patientLoyaltyTransactions.patientId, patients.id))
        .orderBy(desc(patientLoyaltyTransactions.createdAt)),
      db.select().from(patients).orderBy(desc(patients.createdAt)),
      db.select().from(invoices),
    ]);

    return NextResponse.json({
      transactions: txRows.map((t) => ({
        id: t.id,
        patientId: t.patientId,
        patientName: t.patientName || 'مريض غير محدد',
        patientFileNumber: t.patientFileNumber || '',
        type: t.type,
        points: Number(t.points || 0),
        amountValue: Number(t.amountValue || 0),
        reason: t.reason,
        referenceNo: t.referenceNo || '',
        createdAt: t.createdAt?.toISOString() || new Date().toISOString(),
      })),
      patientsCount: patientRows.length,
      invoicesCount: invoiceRows.length,
    });
  } catch (error: any) {
    console.error('GET /api/patients/loyalty error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب سجل نقاط الولاء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkLoyaltyPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة أو استبدال نقاط الولاء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body.patientId || '').trim();
    const type = String(body.type || 'EARN').trim().toUpperCase();
    const points = Math.round(Number(body.points));
    const amountValue = Number(body.amountValue || 0);
    const reason = String(body.reason || '').trim();
    const referenceNo = String(body.referenceNo || '').trim();

    if (!patientId) {
      return NextResponse.json({ error: 'يرجى اختيار المريض' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'نوع حركة النقاط غير صالح' }, { status: 400 });
    }
    if (!Number.isFinite(points) || points <= 0) {
      return NextResponse.json(
        { error: 'يجب أن يكون عدد النقاط رقماً صحيحاً أكبر من صفر' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amountValue) || amountValue < 0) {
      return NextResponse.json(
        { error: 'القيمة المالية المقابلة غير صالحة' },
        { status: 400 }
      );
    }
    if (!reason || reason.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إدخال سبب الإضافة أو الاستبدال' },
        { status: 400 }
      );
    }

    const [patient] = await db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        loyaltyPoints: patients.loyaltyPoints,
      })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient) {
      return NextResponse.json({ error: 'المريض المحدد غير موجود' }, { status: 404 });
    }

    // Compute current effective balance = invoice auto points + manual ledger net
    const [[settingsRow], paidInvoices, existingTxs] = await Promise.all([
      db
        .select({ printTemplates: centerSettings.printTemplates })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          paidAmount: invoices.paidAmount,
          status: invoices.status,
        })
        .from(invoices)
        .where(eq(invoices.patientId, patientId)),
      db
        .select({
          type: patientLoyaltyTransactions.type,
          points: patientLoyaltyTransactions.points,
        })
        .from(patientLoyaltyTransactions)
        .where(eq(patientLoyaltyTransactions.patientId, patientId)),
    ]);

    const loyaltySettings = extractLoyaltySettingsFromTemplates(
      settingsRow?.printTemplates
    );

    const paidSum = paidInvoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((acc, i) => acc + Number(i.paidAmount || 0), 0);
    const autoPoints = computeAutoPoints(paidSum, loyaltySettings);
    const manualNet = existingTxs.reduce(
      (acc, tx) => acc + (isPositiveType(tx.type) ? tx.points : -tx.points),
      0
    );
    const currentEffective = Math.max(0, autoPoints + manualNet);

    if (type === 'REDEEM' && points < loyaltySettings.minRedeemPoints) {
      return NextResponse.json(
        {
          error: `الحد الأدنى للاستبدال هو ${loyaltySettings.minRedeemPoints} نقطة حسب إعدادات البرنامج`,
        },
        { status: 400 }
      );
    }

    if (!isPositiveType(type) && points > currentEffective) {
      return NextResponse.json(
        {
          error: `رصيد المريض الحالي (${currentEffective} نقطة) لا يكفي لخصم أو استبدال ${points} نقطة`,
        },
        { status: 400 }
      );
    }

    const nextEffective = isPositiveType(type)
      ? currentEffective + points
      : Math.max(0, currentEffective - points);

    const [created] = await db
      .insert(patientLoyaltyTransactions)
      .values({
        patientId,
        type,
        points,
        amountValue,
        reason,
        referenceNo: referenceNo || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await db
      .update(patients)
      .set({ loyaltyPoints: nextEffective })
      .where(eq(patients.id, patientId));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_LOYALTY_TRANSACTION',
      entity: 'PATIENT_LOYALTY',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/patients/loyalty');

    return NextResponse.json({
      success: true,
      transaction: {
        id: created.id,
        patientId: created.patientId,
        patientName: patient.fullName,
        patientFileNumber: patient.fileNumber,
        type: created.type,
        points: Number(created.points || 0),
        amountValue: Number(created.amountValue || 0),
        reason: created.reason,
        referenceNo: created.referenceNo || '',
        createdAt: created.createdAt?.toISOString() || new Date().toISOString(),
      },
      newBalance: nextEffective,
    });
  } catch (error: any) {
    console.error('POST /api/patients/loyalty error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تسجيل حركة نقاط الولاء' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkLoyaltyPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف حركات نقاط الولاء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الحركة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patientLoyaltyTransactions)
      .where(eq(patientLoyaltyTransactions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الحركة غير موجودة' }, { status: 404 });
    }

    await db
      .delete(patientLoyaltyTransactions)
      .where(eq(patientLoyaltyTransactions.id, id));

    // Recalculate and sync patient's stored loyalty balance after deletion
    const [[settingsRow], paidInvoices, remainingTxs] = await Promise.all([
      db
        .select({ printTemplates: centerSettings.printTemplates })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          paidAmount: invoices.paidAmount,
          status: invoices.status,
        })
        .from(invoices)
        .where(eq(invoices.patientId, existing.patientId)),
      db
        .select({
          type: patientLoyaltyTransactions.type,
          points: patientLoyaltyTransactions.points,
        })
        .from(patientLoyaltyTransactions)
        .where(eq(patientLoyaltyTransactions.patientId, existing.patientId)),
    ]);

    const loyaltySettings = extractLoyaltySettingsFromTemplates(
      settingsRow?.printTemplates
    );
    const paidSum = paidInvoices
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((acc, i) => acc + Number(i.paidAmount || 0), 0);
    const autoPoints = computeAutoPoints(paidSum, loyaltySettings);
    const manualNet = remainingTxs.reduce(
      (acc, tx) => acc + (isPositiveType(tx.type) ? tx.points : -tx.points),
      0
    );
    const recalculated = Math.max(0, autoPoints + manualNet);

    await db
      .update(patients)
      .set({ loyaltyPoints: recalculated })
      .where(eq(patients.id, existing.patientId));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'PATIENT_LOYALTY',
      entityId: id,
      snapshot: existing,
      reason: 'حذف حركة نقاط ولاء من شاشة المرضى',
    });

    revalidatePath('/dashboard/patients/loyalty');
    revalidatePath('/dashboard/crm/loyalty-settings');

    return NextResponse.json({ success: true, newBalance: recalculated });
  } catch (error: any) {
    console.error('DELETE /api/patients/loyalty error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الحركة' },
      { status: 500 }
    );
  }
}
