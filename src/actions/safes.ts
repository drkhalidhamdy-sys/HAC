'use server';

import { prisma, logAudit, enforceCriticalPermission } from '@/lib/security';
import { revalidatePath } from 'next/cache';

// 1. جلب جميع الخزائن مع آخر 15 حركة مالية وسجل الإغلاقات
export async function getSafesWithLedgers() {
  return await prisma.safe.findMany({
    include: {
      transactions: {
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: {
          user: { select: { fullName: true } },
        },
      },
      closings: {
        orderBy: { closingDate: 'desc' },
        take: 1,
      },
      _count: {
        select: { transactions: true, payments: true, expenses: true },
      },
    },
    orderBy: { name: 'asc' },
  });
}

// 2. إنشاء خزينة جديدة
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

  const safe = await prisma.$transaction(async (tx) => {
    const createdSafe = await tx.safe.create({
      data: {
        name: data.name.trim(),
        currentBalance: data.initialBalance,
        isActive: true,
      },
    });

    if (data.initialBalance > 0) {
      await tx.safeTransaction.create({
        data: {
          safeId: createdSafe.id,
          userId: data.userId,
          type: 'INCOME',
          amount: data.initialBalance,
          balanceBefore: 0,
          balanceAfter: data.initialBalance,
          notes: 'رصيد افتتاحي عند إنشاء الخزينة',
        },
      });
    }

    return createdSafe;
  });

  await logAudit({
    userId: data.userId,
    action: 'CREATE_SAFE',
    entity: 'Safe',
    entityId: safe.id,
    newData: safe,
  });

  revalidatePath('/dashboard/safes');
  return {
    ...safe,
    currentBalance: Number(safe.currentBalance),
  };
}

// 3. تسجيل حركة إيداع أو سحب يدوية موثقة في الخزينة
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

  const transactionResult = await prisma.$transaction(async (tx) => {
    const safe = await tx.safe.findUnique({ where: { id: data.safeId } });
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

    const ledgerEntry = await tx.safeTransaction.create({
      data: {
        safeId: safe.id,
        userId: data.userId,
        type: data.type === 'DEPOSIT' ? 'INCOME' : 'EXPENSE',
        amount: data.amount,
        balanceBefore: currentBalance,
        balanceAfter: newBalance,
        notes: data.description.trim(),
      },
    });

    await tx.safe.update({
      where: { id: safe.id },
      data: { currentBalance: newBalance },
    });

    return ledgerEntry;
  });

  await logAudit({
    userId: data.userId,
    action: `SAFE_${data.type}`,
    entity: 'SafeTransaction',
    entityId: transactionResult.id,
    newData: transactionResult,
  });

  revalidatePath('/dashboard/safes');
  return {
    ...transactionResult,
    amount: Number(transactionResult.amount),
    balanceBefore: Number(transactionResult.balanceBefore),
    balanceAfter: Number(transactionResult.balanceAfter),
  };
}

// 4. إغلاق الخزينة ومطابقة الجرد (Shift Closing)
export async function closeSafeShift(data: {
  safeId: string;
  countedAmount: number;
  notes?: string;
  userId: string;
}) {
  const safe = await prisma.safe.findUnique({ where: { id: data.safeId } });
  if (!safe) throw new Error('الخزينة غير موجودة.');
  if (!safe.isActive) throw new Error('الخزينة مغلقة بالفعل.');

  const systemBalance = Number(safe.currentBalance);
  const variance = data.countedAmount - systemBalance;

  const updatedSafe = await prisma.$transaction(async (tx) => {
    await tx.safeClosing.create({
      data: {
        safeId: safe.id,
        closingDate: new Date(),
        expectedBalance: systemBalance,
        actualBalance: data.countedAmount,
        difference: variance,
        isClosed: true,
        closedById: data.userId,
      },
    });

    return await tx.safe.update({
      where: { id: safe.id },
      data: { isActive: false },
    });
  });

  await logAudit({
    userId: data.userId,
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

  revalidatePath('/dashboard/safes');
  return {
    updatedSafe: {
      ...updatedSafe,
      currentBalance: Number(updatedSafe.currentBalance),
    },
    variance,
  };
}

// 5. إعادة فتح خزينة مغلقة (حصرياً للمدير العام SUPER_ADMIN)
export async function reopenSafe(data: {
  safeId: string;
  reason: string;
  userId: string;
}) {
  if (!data.reason.trim()) {
    throw new Error('يجب إدخال سبب واضح لإعادة فتح الخزينة المغلقة.');
  }

  const user = await prisma.user.findUnique({ where: { id: data.userId } });
  if (!user) throw new Error('المستخدم غير موجود.');

  enforceCriticalPermission(user.role, 'REOPEN_SAFE');

  const safe = await prisma.safe.findUnique({ where: { id: data.safeId } });
  if (!safe) throw new Error('الخزينة غير موجودة.');

  const reopened = await prisma.$transaction(async (tx) => {
    const lastClosing = await tx.safeClosing.findFirst({
      where: { safeId: safe.id, isClosed: true },
      orderBy: { closingDate: 'desc' },
    });

    if (lastClosing) {
      await tx.safeClosing.update({
        where: { id: lastClosing.id },
        data: {
          isClosed: false,
          reopenedById: data.userId,
          reopenedAt: new Date(),
        },
      });
    }

    return await tx.safe.update({
      where: { id: safe.id },
      data: { isActive: true },
    });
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
  return {
    ...reopened,
    currentBalance: Number(reopened.currentBalance),
  };
}
