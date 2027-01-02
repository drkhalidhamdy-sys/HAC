import { NextResponse } from 'next/server';
import { desc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { auditLogs, centerSettings, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  getPeriodLockPolicy,
  isPeriodLockAdmin,
  isValidYmd,
} from '@/lib/period-lock';
import { logAudit } from '@/lib/security';

const RETROACTIVE_AUDIT_ACTIONS = [
  'UPDATE_PERIOD_LOCK',
  'CREATE_RETROACTIVE_REQUEST',
  'APPROVE_RETROACTIVE_REQUEST',
  'REJECT_RETROACTIVE_REQUEST',
  'BACKDATED_EXPENSE_CREATE',
  'BACKDATED_INVOICE_CREATE',
  'BLOCKED_LOCKED_PERIOD_EXPENSE_CREATE',
  'BLOCKED_LOCKED_PERIOD_EXPENSE_DELETE',
  'BLOCKED_LOCKED_PERIOD_INVOICE_CREATE',
  'BLOCKED_LOCKED_PERIOD_INVOICE_EDIT',
];

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const [policy, logs, userRows] = await Promise.all([
      getPeriodLockPolicy(),
      db
        .select()
        .from(auditLogs)
        .where(inArray(auditLogs.action, RETROACTIVE_AUDIT_ACTIONS))
        .orderBy(desc(auditLogs.createdAt))
        .limit(80),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          systemSignature: users.systemSignature,
          role: users.role,
        })
        .from(users),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u]));

    return NextResponse.json({
      policy,
      canManageLock: isPeriodLockAdmin(auth.dbUser),
      auditTrail: logs.map((l) => {
        const u = userMap.get(l.userId);
        return {
          ...l,
          userName: u?.systemSignature?.trim() || u?.fullName || 'مستخدم',
          userRole: u?.role || '',
        };
      }),
    });
  } catch (error: any) {
    console.error('GET /api/finance/period-lock error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب إعدادات إقفال الفترات' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!isPeriodLockAdmin(auth.dbUser)) {
    return NextResponse.json(
      { error: 'صلاحية تعديل تاريخ إقفال الفترات المحاسبية مقتصرة على المدير العام فقط' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const rawLockDate = body?.accountingLockDate;
    const rawAutoLock = body?.autoLockOnDailyClosing;

    let nextLockDate: string | null | undefined = undefined;
    if (rawLockDate !== undefined) {
      if (rawLockDate === null || rawLockDate === '') {
        nextLockDate = null;
      } else if (isValidYmd(rawLockDate)) {
        nextLockDate = rawLockDate.trim();
      } else {
        return NextResponse.json(
          { error: 'صيغة تاريخ إقفال الفترة غير صالحة (يجب أن تكون YYYY-MM-DD)' },
          { status: 400 }
        );
      }
    }

    const nextAutoLock =
      rawAutoLock !== undefined ? Boolean(rawAutoLock) : undefined;

    const [existing] = await db.select().from(centerSettings).limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(centerSettings)
        .set({
          ...(nextLockDate !== undefined ? { accountingLockDate: nextLockDate } : {}),
          ...(nextAutoLock !== undefined ? { autoLockOnDailyClosing: nextAutoLock } : {}),
          updatedAt: new Date(),
        })
        .where(eq(centerSettings.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(centerSettings)
        .values({
          centerName: 'المركز الطبي المتكامل',
          accountingLockDate: nextLockDate ?? null,
          autoLockOnDailyClosing: nextAutoLock ?? true,
        })
        .returning();
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_PERIOD_LOCK',
      entity: 'center_settings',
      entityId: saved.id,
      oldData: {
        accountingLockDate: existing?.accountingLockDate ?? null,
        autoLockOnDailyClosing: existing?.autoLockOnDailyClosing ?? true,
      },
      newData: {
        accountingLockDate: saved.accountingLockDate ?? null,
        autoLockOnDailyClosing: saved.autoLockOnDailyClosing,
      },
    });

    const policy = await getPeriodLockPolicy();

    revalidatePath('/dashboard/invoices/period-lock');
    revalidatePath('/dashboard/invoices/expenses');
    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/settings/monitoring-log');

    return NextResponse.json({ success: true, policy });
  } catch (error: any) {
    console.error('PATCH /api/finance/period-lock error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ إعدادات إقفال الفترات' },
      { status: 500 }
    );
  }
}
