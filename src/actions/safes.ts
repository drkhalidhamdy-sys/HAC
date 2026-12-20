'use server';

import { and, asc, count, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { expenses, payments, safeClosings, safes, safeTransactions, users } from '@/db/schema.ts';
import { enforceCriticalPermission, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function getSafesWithLedgers() {
  try {
    const safeList = await db.query.safes.findMany({
      orderBy: [asc(safes.name)],
      with: {
        transactions: {
          orderBy: [desc(safeTransactions.createdAt)],
          limit: 15,
          with: {
            user: true,
          },
        },
        closings: {
          orderBy: [desc(safeClosings.closingDate)],
          limit: 1,
        },
      },
    });

    const [txCounts, payCounts, expCounts] = await Promise.all([
      db.select({ safeId: safeTransactions.safeId, total: count() }).from(safeTransactions).groupBy(safeTransactions.safeId),
      db.select({ safeId: payments.safeId, total: count() }).from(payments).groupBy(payments.safeId),
      db.select({ safeId: expenses.safeId, total: count() }).from(expenses).groupBy(expenses.safeId),
    ]);

    const txMap = new Map(txCounts.map((r) => [r.safeId, Number(r.total)]));
    const payMap = new Map(payCounts.map((r) => [r.safeId, Number(r.total)]));
    const expMap = new Map(expCounts.map((r) => [r.safeId || '', Number(r.total)]));

    return safeList.map((s) => ({
      ...s,
      transactions: (s.transactions || []).map((tx) => ({
        ...tx,
        user: { fullName: tx.user?.fullName || 'مستخدم' },
      })),
      _count: {
        transactions: txMap.get(s.id) ?? 0,
        payments: payMap.get(s.id) ?? 0,
        expenses: expMap.get(s.id) ?? 0,
      },
    }));
  } catch (error) {
    console.error('Database query failed:', error);
    return [];
  }
}

export async function createSafe(data: {
  name: string;
  type?: 'CASH' | 'BANK' | 'POS';
  initialBalance: number;
  userId: string;
}) {
  if (!data.name.trim()) {
    throw new Error('اسم الخزينة مطلوب.');
  }
  if (data.initialBalance < 0) {
    throw new Error('الرصيد الافتتاحي لا يمكن أن يكون بالسالب.');
  }

  let resolvedUserId = data.userId;
  if (!resolvedUserId) {
    const [firstUser] = await db.select().from(users).limit(1);
    resolvedUserId = firstUser?.id || '';
  }

  try {
    const safe = await db.transaction(async (tx) => {
      const [createdSafe] = await tx
        .insert(safes)
        .values({
          name: data.name.trim(),
          currentBalance: data.initialBalance,
          isActive: true,
        })
        .returning();

      if (data.initialBalance > 0 && resolvedUserId) {
        await tx.insert(safeTransactions).values({
          safeId: createdSafe.id,
          userId: resolvedUserId,
          type: 'INCOME',
          amount: data.initialBalance,
          balanceBefore: 0,
          balanceAfter: data.initialBalance,
          notes: 'رصيد افتتاحي عند إنشاء الخزينة',
        });
      }

      return createdSafe;
    });

    if (resolvedUserId) {
      await logAudit({
        userId: resolvedUserId,
        action: 'CREATE_SAFE',
        entity: 'Safe',
        entityId: safe.id,
        newData: safe,
      });
    }

    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/treasury');
    revalidatePath('/dashboard');
    return {
      ...safe,
      currentBalance: Number(safe.currentBalance),
    };
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إنشاء الخزينة.', { cause: error });
  }
}

export async function recordSafeMovement(data: {
  safeId: string;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  amount: number;
  description: string;
  userId: string;
}) {
  if (data.amount <= 0) {
    throw new Error('يجب أن يكون المبلغ أكبر من الصفر.');
  }
  if (!data.description.trim()) {
    throw new Error('يجب كتابة بيان/سبب واضح للحركة المالية.');
  }

  let resolvedUserId = data.userId;
  if (!resolvedUserId) {
    const [firstUser] = await db.select().from(users).limit(1);
    resolvedUserId = firstUser?.id || '';
  }
  if (!resolvedUserId) {
    throw new Error('يرجى تسجيل الدخول أولاً لتوثيق الحركة المالية.');
  }

  const transactionResult = await db.transaction(async (tx) => {
    const [safe] = await tx.select().from(safes).where(eq(safes.id, data.safeId));
    if (!safe) throw new Error('الخزينة غير موجودة.');
    if (!safe.isActive) {
      throw new Error('خطأ أمني: هذه الخزينة مغلقة حالياً ولا تقبل أي حركات مالية.');
    }

    const currentBalance = Number(safe.currentBalance);
    if (data.type === 'WITHDRAWAL' && currentBalance < data.amount) {
      throw new Error(`رصيد الخزينة غير كافٍ. الرصيد الحالي: ${currentBalance.toFixed(2)}`);
    }

    const newBalance =
      data.type === 'DEPOSIT'
        ? currentBalance + data.amount
        : currentBalance - data.amount;

    const [ledgerEntry] = await tx
      .insert(safeTransactions)
      .values({
        safeId: safe.id,
        userId: resolvedUserId,
        type: data.type === 'DEPOSIT' ? 'INCOME' : 'EXPENSE',
        amount: data.amount,
        balanceBefore: currentBalance,
        balanceAfter: newBalance,
        notes: data.description.trim(),
      })
      .returning();

    await tx.update(safes).set({ currentBalance: newBalance }).where(eq(safes.id, safe.id));

    return ledgerEntry;
  });

  if (resolvedUserId) {
    await logAudit({
      userId: resolvedUserId,
      action: `SAFE_${data.type}`,
      entity: 'SafeTransaction',
      entityId: transactionResult.id,
      newData: transactionResult,
    });
  }

  revalidatePath('/dashboard/safes');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard');
  return {
    ...transactionResult,
    amount: Number(transactionResult.amount),
    balanceBefore: Number(transactionResult.balanceBefore),
    balanceAfter: Number(transactionResult.balanceAfter),
  };
}

export async function closeSafeShift(data: {
  safeId: string;
  countedAmount: number;
  notes?: string;
  userId: string;
}) {
  const [safe] = await db.select().from(safes).where(eq(safes.id, data.safeId));
  if (!safe) throw new Error('الخزينة غير موجودة.');
  if (!safe.isActive) throw new Error('الخزينة مغلقة بالفعل.');

  let resolvedUserId = data.userId;
  if (!resolvedUserId) {
    const [firstUser] = await db.select().from(users).limit(1);
    resolvedUserId = firstUser?.id || '';
  }
  if (!resolvedUserId) {
    throw new Error('يرجى تسجيل الدخول أولاً لاعتماد إغلاق الوردية.');
  }

  const systemBalance = Number(safe.currentBalance);
  const variance = data.countedAmount - systemBalance;

  const updatedSafe = await db.transaction(async (tx) => {
    await tx.insert(safeClosings).values({
      safeId: safe.id,
      closingDate: new Date(),
      expectedBalance: systemBalance,
      actualBalance: data.countedAmount,
      difference: variance,
      isClosed: true,
      closedById: resolvedUserId,
    });

    const [closed] = await tx
      .update(safes)
      .set({ isActive: false })
      .where(eq(safes.id, safe.id))
      .returning();
    return closed;
  });

  if (resolvedUserId) {
    await logAudit({
      userId: resolvedUserId,
      action: 'CLOSE_SAFE_SHIFT',
      entity: 'Safe',
      entityId: safe.id,
      oldData: { isActive: true, systemBalance },
      newData: {
        isActive: false,
        countedAmount: data.countedAmount,
        variance,
        notes: data.notes,
      },
    });
  }

  revalidatePath('/dashboard/safes');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard');
  return {
    updatedSafe: {
      ...updatedSafe,
      currentBalance: Number(updatedSafe.currentBalance),
    },
    variance,
  };
}

export async function reopenSafe(data: {
  safeId: string;
  reason: string;
  userId: string;
}) {
  if (!data.reason.trim()) {
    throw new Error('يجب إدخال سبب واضح لإعادة فتح الخزينة المغلقة.');
  }

  const [user] = await db.select().from(users).where(eq(users.id, data.userId));
  if (!user) throw new Error('المستخدم غير موجود.');

  enforceCriticalPermission(user.role, 'REOPEN_SAFE');

  const [safe] = await db.select().from(safes).where(eq(safes.id, data.safeId));
  if (!safe) throw new Error('الخزينة غير موجودة.');

  const reopened = await db.transaction(async (tx) => {
    const [lastClosing] = await tx
      .select()
      .from(safeClosings)
      .where(and(eq(safeClosings.safeId, safe.id), eq(safeClosings.isClosed, true)))
      .orderBy(desc(safeClosings.closingDate))
      .limit(1);

    if (lastClosing) {
      await tx
        .update(safeClosings)
        .set({
          isClosed: false,
          reopenedById: data.userId,
          reopenedAt: new Date(),
        })
        .where(eq(safeClosings.id, lastClosing.id));
    }

    const [opened] = await tx
      .update(safes)
      .set({ isActive: true })
      .where(eq(safes.id, safe.id))
      .returning();
    return opened;
  });

  await logAudit({
    userId: data.userId,
    action: 'REOPEN_SAFE_OVERRIDE',
    entity: 'Safe',
    entityId: safe.id,
    oldData: { isActive: false },
    newData: { isActive: true, reason: data.reason.trim() },
  });

  revalidatePath('/dashboard/safes');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard');
  return {
    ...reopened,
    currentBalance: Number(reopened.currentBalance),
  };
}
