import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { safeClosings, safes, safeTransactions, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  hasExplicitSafePermissions,
  hasPermission,
  hasSafePermission,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import { getUserSystemSignature } from '@/lib/user-signature';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const canView =
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'closing', 'view') ||
    hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'safes', 'view');
  if (!canView) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الجرد والإقفال اليومي' },
      { status: 403 }
    );
  }

  try {
    const [safeRows, closingRows, txRows, userRows] = await Promise.all([
      db.select().from(safes).where(eq(safes.isActive, true)).orderBy(safes.name),
      db.select().from(safeClosings).orderBy(desc(safeClosings.closingDate)).limit(100),
      db.select().from(safeTransactions).orderBy(desc(safeTransactions.createdAt)).limit(500),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          systemSignature: users.systemSignature,
        })
        .from(users),
    ]);

    const allowedSafeRows = safeRows.filter((s) =>
      hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, s.id, 'view')
    );
    const allowedSafeIds = new Set(allowedSafeRows.map((s) => s.id));
    const safeMap = new Map(safeRows.map((s) => [s.id, s.name]));
    const userMap = new Map(
      userRows.map((u) => [u.id, getUserSystemSignature(u, 'مستخدم')])
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    const dailyBySafe = new Map<string, { income: number; expense: number; count: number }>();

    for (const tx of txRows) {
      if (!allowedSafeIds.has(tx.safeId)) continue;
      const txDay = tx.createdAt ? new Date(tx.createdAt).toISOString().slice(0, 10) : '';
      if (txDay !== todayStr) continue;
      const entry = dailyBySafe.get(tx.safeId) ?? { income: 0, expense: 0, count: 0 };
      const amt = Math.abs(Number(tx.amount ?? 0));
      if (tx.type === 'INCOME' || tx.type === 'DEPOSIT' || tx.type === 'TRANSFER_IN' || tx.type === 'EXTERNAL_DEPOSIT') {
        entry.income += amt;
      } else if (tx.type === 'EXPENSE' || tx.type === 'REFUND' || tx.type === 'WITHDRAW' || tx.type === 'TRANSFER_OUT') {
        entry.expense += amt;
      }
      entry.count += 1;
      dailyBySafe.set(tx.safeId, entry);
    }

    const filteredClosings = closingRows.filter((c) => allowedSafeIds.has(c.safeId));

    const closedTodaySafeIds = new Set(
      filteredClosings
        .filter((c) => c.closingDate && new Date(c.closingDate).toISOString().slice(0, 10) === todayStr && c.isClosed)
        .map((c) => c.safeId)
    );

    return NextResponse.json({
      safes: allowedSafeRows.map((s) => {
        const todayStats = dailyBySafe.get(s.id) ?? { income: 0, expense: 0, count: 0 };
        return {
          ...s,
          todayIncome: todayStats.income,
          todayExpense: todayStats.expense,
          todayTxCount: todayStats.count,
          isClosedToday: closedTodaySafeIds.has(s.id),
        };
      }),
      closings: filteredClosings.map((c) => ({
        ...c,
        safeName: safeMap.get(c.safeId) || 'خزينة',
        closedByName: userMap.get(c.closedById) || 'مستخدم',
      })),
    });
  } catch (error) {
    console.error('GET /api/finance/safe-closing error:', error);
    return NextResponse.json({ error: 'تعذر تحميل بيانات الجرد والإقفال اليومي' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { safeId, closingDate, actualBalance } = await req.json();
    const numericActual = Number(actualBalance);

    if (
      !safeId ||
      typeof closingDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(closingDate) ||
      actualBalance === undefined ||
      actualBalance === '' ||
      !Number.isFinite(numericActual) ||
      numericActual < 0
    ) {
      return NextResponse.json(
        { error: 'بيانات الجرد والإقفال غير صالحة' },
        { status: 400 }
      );
    }

    const actorEff = resolveEffectivePermissions(
      auth.dbUser.role,
      auth.dbUser.permissions
    );
    const hasExplicitSafes = hasExplicitSafePermissions(actorEff);
    const canCloseThisSafe = hasExplicitSafes
      ? hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'create') ||
        hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'edit')
      : hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'closing', 'create') ||
        hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'invoices', 'closing', 'edit') ||
        hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'create') ||
        hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'edit');

    if (!canCloseThisSafe) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية جرد وإقفال هذه الخزنة' },
        { status: 403 }
      );
    }

    const [safe] = await db.select().from(safes).where(eq(safes.id, safeId));
    if (!safe) {
      return NextResponse.json({ error: 'الخزينة غير موجودة' }, { status: 404 });
    }

    const dayDate = new Date(closingDate + 'T00:00:00.000Z');
    const [existing] = await db
      .select()
      .from(safeClosings)
      .where(
        and(
          eq(safeClosings.safeId, safeId),
          eq(safeClosings.closingDate, dayDate)
        )
      );

    if (existing) {
      return NextResponse.json(
        { error: 'تم إقفال هذه الخزينة لهذا اليوم مسبقاً' },
        { status: 409 }
      );
    }

    const expected = Math.round(Number(safe.currentBalance ?? 0) * 100) / 100;
    const actual = Math.round(numericActual * 100) / 100;
    const difference = Math.round((actual - expected) * 100) / 100;

    const [closing] = await db
      .insert(safeClosings)
      .values({
        safeId,
        closingDate: dayDate,
        expectedBalance: expected,
        actualBalance: actual,
        difference,
        isClosed: true,
        closedById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CLOSE_SAFE',
      entity: 'safe_closings',
      entityId: closing.id,
      newData: {
        safeId,
        safeName: safe.name,
        closingDate,
        expectedBalance: expected,
        actualBalance: actual,
        difference,
      },
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath(`/dashboard/treasury/${safeId}`);
    revalidatePath('/dashboard/invoices/closing');

    return NextResponse.json({ success: true, closing }, { status: 201 });
  } catch (error: any) {
    console.error('Safe closing error:', error);
    return NextResponse.json(
      { error: error?.message || 'خطأ في الخادم' },
      { status: 500 }
    );
  }
}
