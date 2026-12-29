import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  expenses,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasSafePermission } from '@/lib/permissions';
import { getTransferKindLabel, normalizeTransferKind } from '@/lib/safes';
import { generateNextExpenseVoucherNo } from '@/lib/expense-voucher';
import { logAudit } from '@/lib/security';

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const safeId = typeof body?.safeId === 'string' ? body.safeId.trim() : '';
    const targetSafeId =
      typeof body?.targetSafeId === 'string' ? body.targetSafeId.trim() : '';
    const rawType = typeof body?.type === 'string' ? body.type.trim() : '';
    const val = Math.round(Number(body?.amount) * 100) / 100;
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : '';
    const sourceLabel =
      typeof body?.source === 'string' ? body.source.trim() : '';

    if (!safeId || !Number.isFinite(val) || !(val > 0)) {
      return NextResponse.json(
        { error: 'يرجى تحديد الخزنة وإدخال مبلغ صحيح أكبر من الصفر' },
        { status: 400 }
      );
    }

    const canOperateOnSourceSafe =
      hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'create') ||
      hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, safeId, 'edit');
    if (!canOperateOnSourceSafe) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تنفيذ عمليات على هذه الخزنة' },
        { status: 403 }
      );
    }

    if (!notes && !sourceLabel) {
      return NextResponse.json(
        { error: 'يرجى كتابة بيان أو سبب الحركة المالية' },
        { status: 400 }
      );
    }

    const fullNotes = sourceLabel
      ? notes
        ? `[${sourceLabel}] ${notes}`
        : sourceLabel
      : notes;

    if (rawType === 'TRANSFER') {
      if (!targetSafeId || targetSafeId === safeId) {
        return NextResponse.json(
          { error: 'يرجى اختيار خزنة مستلمة مختلفة عن الخزنة المحول منها' },
          { status: 400 }
        );
      }

      if (!hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, targetSafeId, 'view')) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية التحويل إلى الخزنة المستلمة المحددة' },
          { status: 403 }
        );
      }

      const transferKind = normalizeTransferKind(
        typeof body?.transferKind === 'string' ? body.transferKind.trim() : 'DEBT'
      );
      const transferKindLabel = getTransferKindLabel(transferKind);
      const expenseCategoryIdInput =
        typeof body?.expenseCategoryId === 'string'
          ? body.expenseCategoryId.trim()
          : '';

      const result = await db.transaction(async (tx) => {
        const [fromSafe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, safeId));
        const [toSafe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, targetSafeId));

        if (!fromSafe || !toSafe) {
          throw new Error('إحدى الخزائن المحددة للتحويل غير موجودة');
        }
        if (!fromSafe.isActive || !toSafe.isActive) {
          throw new Error('لا يمكن تنفيذ تحويل لخزنة غير نشطة');
        }

        const fromBefore = Number(fromSafe.currentBalance ?? 0);
        const fromAfter = Math.round((fromBefore - val) * 100) / 100;
        const toBefore = Number(toSafe.currentBalance ?? 0);
        const toAfter = Math.round((toBefore + val) * 100) / 100;
        const refPrefix =
          transferKind === 'DEBT'
            ? 'TRF-DEBT'
            : transferKind === 'EXPENSE'
              ? 'TRF-EXP'
              : 'TRF';
        const transferRef = `${refPrefix}-${Date.now()}`;
        const kindTag =
          transferKind === 'INTERNAL' ? '' : ` [${transferKindLabel}]`;

        await tx
          .update(safes)
          .set({ currentBalance: fromAfter })
          .where(eq(safes.id, fromSafe.id));
        await tx
          .update(safes)
          .set({ currentBalance: toAfter })
          .where(eq(safes.id, toSafe.id));

        await tx.insert(safeTransactions).values([
          {
            safeId: fromSafe.id,
            userId: auth.dbUser.id,
            type: 'TRANSFER_OUT',
            amount: val,
            balanceBefore: fromBefore,
            balanceAfter: fromAfter,
            referenceId: transferRef,
            notes: `تحويل${kindTag} إلى ${toSafe.name}: ${fullNotes}`,
          },
          {
            safeId: toSafe.id,
            userId: auth.dbUser.id,
            type: 'TRANSFER_IN',
            amount: val,
            balanceBefore: toBefore,
            balanceAfter: toAfter,
            referenceId: transferRef,
            notes: `تحويل وارد${kindTag} من ${fromSafe.name}: ${fullNotes}`,
          },
        ]);

        let createdExpenseId: string | null = null;
        if (transferKind === 'EXPENSE') {
          let resolvedCategoryId = '';
          if (expenseCategoryIdInput) {
            const [catRow] = await tx
              .select({ id: expenseCategories.id })
              .from(expenseCategories)
              .where(eq(expenseCategories.id, expenseCategoryIdInput))
              .limit(1);
            if (catRow) resolvedCategoryId = catRow.id;
          }

          if (!resolvedCategoryId) {
            const defaultCatName = 'تحويلات ومصروفات خزائن';
            const [existingCat] = await tx
              .select({ id: expenseCategories.id })
              .from(expenseCategories)
              .where(eq(expenseCategories.name, defaultCatName))
              .limit(1);

            if (existingCat) {
              resolvedCategoryId = existingCat.id;
            } else {
              const [createdCat] = await tx
                .insert(expenseCategories)
                .values({
                  name: defaultCatName,
                  parentId: null,
                  isActive: true,
                })
                .returning({ id: expenseCategories.id });
              resolvedCategoryId = createdCat.id;
            }
          }

          const voucherNo = await generateNextExpenseVoucherNo(tx);
          const [expRow] = await tx
            .insert(expenses)
            .values({
              voucherNo,
              categoryId: resolvedCategoryId,
              safeId: fromSafe.id,
              amount: val,
              description: `[تحويل مصروف إلى ${toSafe.name} - ${transferRef}] ${fullNotes}`,
              expenseDate: new Date(),
              recordedById: auth.dbUser.id,
            })
            .returning({ id: expenses.id });

          createdExpenseId = expRow?.id || null;
        }

        return {
          fromAfter,
          toAfter,
          transferRef,
          transferKind,
          createdExpenseId,
        };
      });

      await logAudit({
        userId: auth.dbUser.id,
        action: 'SAFE_TRANSFER',
        entity: 'safes',
        entityId: safeId,
        newData: {
          fromSafeId: safeId,
          toSafeId: targetSafeId,
          amount: val,
          transferKind: result.transferKind,
          createdExpenseId: result.createdExpenseId,
          notes: fullNotes,
          transferRef: result.transferRef,
        },
      });

      revalidatePath('/dashboard/treasury');
      revalidatePath(`/dashboard/treasury/${safeId}`);
      revalidatePath(`/dashboard/treasury/${targetSafeId}`);
      revalidatePath('/dashboard/invoices/expenses');
      revalidatePath('/dashboard/finance');
      revalidatePath('/dashboard');

      return NextResponse.json({ success: true, ...result });
    }

    const allowedType =
      rawType === 'EXTERNAL_DEPOSIT'
        ? 'EXTERNAL_DEPOSIT'
        : rawType === 'INCOME'
          ? 'INCOME'
          : 'EXPENSE';

    const isInflow =
      allowedType === 'INCOME' || allowedType === 'EXTERNAL_DEPOSIT';

    const txResult = await db.transaction(async (tx) => {
      const [safe] = await tx.select().from(safes).where(eq(safes.id, safeId));
      if (!safe) throw new Error('الخزينة غير موجودة');
      if (!safe.isActive) {
        throw new Error('لا يمكن تسجيل حركة على خزنة غير نشطة');
      }

      const before = Number(safe.currentBalance ?? 0);
      const after =
        Math.round((isInflow ? before + val : before - val) * 100) / 100;

      await tx
        .update(safes)
        .set({ currentBalance: after })
        .where(eq(safes.id, safeId));

      const [createdTx] = await tx
        .insert(safeTransactions)
        .values({
          safeId,
          userId: auth.dbUser.id,
          type: allowedType,
          amount: val,
          balanceBefore: before,
          balanceAfter: after,
          notes: fullNotes,
        })
        .returning();

      return { createdTx, balanceAfter: after };
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: `SAFE_${allowedType}`,
      entity: 'safe_transactions',
      entityId: txResult.createdTx.id,
      newData: {
        safeId,
        type: allowedType,
        amount: val,
        balanceAfter: txResult.balanceAfter,
        notes: fullNotes,
      },
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath(`/dashboard/treasury/${safeId}`);
    revalidatePath('/dashboard/finance');
    revalidatePath('/dashboard');

    return NextResponse.json({
      success: true,
      transaction: txResult.createdTx,
      balanceAfter: txResult.balanceAfter,
    });
  } catch (error: any) {
    console.error('Treasury tx error:', error);
    return NextResponse.json(
      { error: error?.message || 'خطأ في الخادم' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const transactionId =
      typeof body?.transactionId === 'string' ? body.transactionId.trim() : '';
    const safeId = typeof body?.safeId === 'string' ? body.safeId.trim() : '';

    if (!transactionId) {
      return NextResponse.json(
        { error: 'معرف حركة الخزنة مطلوب' },
        { status: 400 }
      );
    }

    // Explicitly block any attempt to unset/undo the registered mark
    if (body?.isRegistered === false) {
      return NextResponse.json(
        { error: 'لا يمكن إلغاء علامة تم التسجيل بعد وضعها' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(safeTransactions)
      .where(eq(safeTransactions.id, transactionId))
      .limit(1);

    if (!existing || (safeId && existing.safeId !== safeId)) {
      return NextResponse.json(
        { error: 'حركة الخزنة غير موجودة' },
        { status: 404 }
      );
    }

    const canEditTargetSafe =
      hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, existing.safeId, 'edit') ||
      hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, existing.safeId, 'create');
    if (!canEditTargetSafe) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تأكيد تسجيل حركات هذه الخزنة' },
        { status: 403 }
      );
    }

    if (existing.isRegistered) {
      return NextResponse.json(
        {
          error: 'تم تسجيل هذه الحركة بالفعل ولا يمكن إلغاء العلامة',
          alreadyRegistered: true,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    // Atomic one-way update: only succeeds while isRegistered is still false
    const [updated] = await db
      .update(safeTransactions)
      .set({
        isRegistered: true,
        registeredAt: now,
        registeredById: auth.dbUser.id,
      })
      .where(
        and(
          eq(safeTransactions.id, transactionId),
          eq(safeTransactions.isRegistered, false)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        {
          error: 'تم تسجيل هذه الحركة بالفعل ولا يمكن إلغاء العلامة',
          alreadyRegistered: true,
        },
        { status: 409 }
      );
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'MARK_SAFE_TX_REGISTERED',
      entity: 'safe_transactions',
      entityId: updated.id,
      oldData: { isRegistered: false },
      newData: {
        isRegistered: true,
        registeredAt: updated.registeredAt,
        registeredById: auth.dbUser.id,
      },
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath(`/dashboard/treasury/${updated.safeId}`);

    return NextResponse.json({
      success: true,
      transaction: {
        id: updated.id,
        isRegistered: true,
        registeredAt: updated.registeredAt?.toISOString() || now.toISOString(),
        registeredById: updated.registeredById,
        registeredByName: auth.dbUser.fullName,
      },
    });
  } catch (error) {
    console.error('PATCH /api/finance/treasury-tx error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ علامة تم التسجيل' },
      { status: 500 }
    );
  }
}
