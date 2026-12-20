import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  invoices,
  patientLoyaltyTransactions,
  patients,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canAccessModule,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import {
  computeAutoPoints,
  computeLoyaltyTier,
  extractLoyaltySettingsFromTemplates,
  sanitizeLoyaltySettings,
} from '@/lib/loyalty-settings';

function canViewLoyaltySettings(dbUser: {
  role: string;
  permissions: unknown;
}): boolean {
  if (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'MANAGER') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return (
    Boolean(eff.subModules['crm:loyalty-settings']?.view) ||
    Boolean(eff.subModules['patients:loyalty']?.view) ||
    canAccessModule(dbUser.role, dbUser.permissions, 'settings')
  );
}

function canEditLoyaltySettings(dbUser: {
  role: string;
  permissions: unknown;
}): boolean {
  if (dbUser.role === 'SUPER_ADMIN' || dbUser.role === 'MANAGER') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  const sub = eff.subModules['crm:loyalty-settings'];
  return Boolean(sub?.edit || sub?.create);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canViewLoyaltySettings(auth.dbUser)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض إعدادات نقاط الولاء' },
      { status: 403 }
    );
  }

  try {
    const [[settingsRow], patientRows, invoiceRows, txRows] = await Promise.all([
      db
        .select({
          printTemplates: centerSettings.printTemplates,
        })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
      db
        .select({
          id: patients.id,
        })
        .from(patients),
      db
        .select({
          patientId: invoices.patientId,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
        })
        .from(invoices),
      db
        .select({
          patientId: patientLoyaltyTransactions.patientId,
          type: patientLoyaltyTransactions.type,
          points: patientLoyaltyTransactions.points,
        })
        .from(patientLoyaltyTransactions),
    ]);

    const settings = extractLoyaltySettingsFromTemplates(
      settingsRow?.printTemplates
    );

    const paidByPatient = new Map<string, number>();
    for (const inv of invoiceRows) {
      if (inv.status === 'CANCELLED') continue;
      paidByPatient.set(
        inv.patientId,
        (paidByPatient.get(inv.patientId) || 0) + Number(inv.paidAmount || 0)
      );
    }

    const manualByPatient = new Map<
      string,
      { added: number; redeemed: number }
    >();
    let totalRedeemedPoints = 0;
    for (const tx of txRows) {
      const entry = manualByPatient.get(tx.patientId) || {
        added: 0,
        redeemed: 0,
      };
      const pts = Number(tx.points || 0);
      if (tx.type === 'EARN' || tx.type === 'BONUS') {
        entry.added += pts;
      } else {
        entry.redeemed += pts;
        totalRedeemedPoints += pts;
      }
      manualByPatient.set(tx.patientId, entry);
    }

    let totalAvailablePoints = 0;
    let activeMembersCount = 0;
    let goldCount = 0;
    let platinumCount = 0;

    for (const pat of patientRows) {
      const paidSum = paidByPatient.get(pat.id) || 0;
      const autoPts = computeAutoPoints(paidSum, settings);
      const manual = manualByPatient.get(pat.id) || { added: 0, redeemed: 0 };
      const net = Math.max(0, autoPts + manual.added - manual.redeemed);
      if (net > 0) {
        activeMembersCount += 1;
        totalAvailablePoints += net;
      }
      const tier = computeLoyaltyTier(net, settings);
      if (tier === 'PLATINUM') platinumCount += 1;
      else if (tier === 'GOLD') goldCount += 1;
    }

    return NextResponse.json({
      settings,
      canEdit: canEditLoyaltySettings(auth.dbUser),
      stats: {
        totalPatients: patientRows.length,
        activeMembersCount,
        totalAvailablePoints,
        totalRedeemedPoints,
        transactionsCount: txRows.length,
        goldCount,
        platinumCount,
      },
    });
  } catch (error) {
    console.error('GET /api/crm/loyalty-settings error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات نقاط الولاء' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canEditLoyaltySettings(auth.dbUser)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل إعدادات نقاط الولاء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    const egpPerPoint = Number(body?.egpPerPoint);
    const pointValueEgp = Number(body?.pointValueEgp);
    const minRedeemPoints = Math.round(Number(body?.minRedeemPoints));
    const maxDiscountPercent = Math.round(Number(body?.maxDiscountPercent));
    const welcomeBonusPoints = Math.round(Number(body?.welcomeBonusPoints ?? 0));
    const referralBonusPoints = Math.round(
      Number(body?.referralBonusPoints ?? 0)
    );
    const expiryDays = Math.round(Number(body?.expiryDays ?? 0));
    const goldThreshold = Math.round(Number(body?.goldThreshold));
    const platinumThreshold = Math.round(Number(body?.platinumThreshold));

    if (!Number.isFinite(egpPerPoint) || egpPerPoint < 1 || egpPerPoint > 10000) {
      return NextResponse.json(
        { error: 'مبلغ اكتساب النقطة يجب أن يكون بين 1 و 10000 ج.م' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(pointValueEgp) ||
      pointValueEgp < 0.05 ||
      pointValueEgp > 1000
    ) {
      return NextResponse.json(
        { error: 'قيمة النقطة عند الاستبدال يجب أن تكون بين 0.05 و 1000 ج.م' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(minRedeemPoints) ||
      minRedeemPoints < 1 ||
      minRedeemPoints > 100000
    ) {
      return NextResponse.json(
        { error: 'الحد الأدنى للاستبدال يجب أن يكون رقماً صحيحاً أكبر من صفر' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(maxDiscountPercent) ||
      maxDiscountPercent < 1 ||
      maxDiscountPercent > 100
    ) {
      return NextResponse.json(
        { error: 'أقصى نسبة خصم بالنقاط يجب أن تكون بين 1% و 100%' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(goldThreshold) ||
      goldThreshold < 10 ||
      !Number.isFinite(platinumThreshold) ||
      platinumThreshold <= goldThreshold
    ) {
      return NextResponse.json(
        {
          error:
            'يجب أن يكون حد الفئة البلاتينية (VIP) أكبر من حد الفئة الذهبية',
        },
        { status: 400 }
      );
    }
    if (!Number.isFinite(expiryDays) || expiryDays < 0 || expiryDays > 3650) {
      return NextResponse.json(
        { error: 'مدة صلاحية النقاط يجب أن تكون بين 0 (دائمة) و 3650 يوماً' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(welcomeBonusPoints) ||
      welcomeBonusPoints < 0 ||
      !Number.isFinite(referralBonusPoints) ||
      referralBonusPoints < 0
    ) {
      return NextResponse.json(
        { error: 'نقاط المكافآت لا يمكن أن تكون سالبة' },
        { status: 400 }
      );
    }

    const nextSettings = sanitizeLoyaltySettings({
      enabled: Boolean(body?.enabled),
      egpPerPoint,
      pointValueEgp,
      minRedeemPoints,
      maxDiscountPercent,
      welcomeBonusPoints,
      referralBonusPoints,
      expiryDays,
      goldThreshold,
      platinumThreshold,
      updatedAt: new Date().toISOString(),
    });

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const prevTemplates =
      existing?.printTemplates &&
      typeof existing.printTemplates === 'object' &&
      !Array.isArray(existing.printTemplates)
        ? (existing.printTemplates as Record<string, unknown>)
        : {};

    const nextTemplates = {
      ...prevTemplates,
      loyaltySettings: nextSettings,
    };

    if (existing) {
      await db
        .update(centerSettings)
        .set({
          printTemplates: nextTemplates,
          updatedAt: new Date(),
        })
        .where(eq(centerSettings.id, 'default'));
    } else {
      await db.insert(centerSettings).values({
        id: 'default',
        centerName: 'المركز الطبي المتكامل ERP',
        printTemplates: nextTemplates,
      });
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_LOYALTY_SETTINGS',
      entity: 'LOYALTY_SETTINGS',
      entityId: 'default',
      oldData: prevTemplates.loyaltySettings || null,
      newData: nextSettings,
    });

    revalidatePath('/dashboard/crm/loyalty-settings');
    revalidatePath('/dashboard/patients/loyalty');

    return NextResponse.json({
      success: true,
      settings: nextSettings,
    });
  } catch (error) {
    console.error('PUT /api/crm/loyalty-settings error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات نقاط الولاء' },
      { status: 500 }
    );
  }
}
