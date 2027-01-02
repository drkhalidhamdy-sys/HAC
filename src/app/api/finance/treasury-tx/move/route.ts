import { NextResponse } from 'next/server';
import { and, asc, eq, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  expenses,
  invoices,
  payments,
  refunds,
  safes,
  safeTransactions,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasSafePermission } from '@/lib/permissions';
import { resolveServerUserPermissions } from '@/lib/role-templates';
import { getSafeTxMeta } from '@/lib/safes';
import { checkDateLockStatus } from '@/lib/period-lock';
import { logAudit } from '@/lib/security';

function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

function getSignedAmount(type: string, amount: number): number {
  const meta = getSafeTxMeta(type);
  const absAmt = Math.abs(Number(amount || 0));
  return meta.isInflow ? absAmt : -absAmt;
}

function sortLedgerRows<T extends { createdAt: Date; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (tDiff !== 0) return tDiff;
    return a.id.localeCompare(b.id);
  });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    const rawTransactionId =
      typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
    const rawPaymentId =
      typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
    const requestedSourceSafeId =
      typeof body.sourceSafeId === 'string' ? body.sourceSafeId.trim() : '';
    const targetSafeId =
      typeof body.targetSafeId === 'string' ? body.targetSafeId.trim() : '';
    const reason =
      typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';

    if ((!rawTransactionId && !rawPaymentId) || !targetSafeId) {
      return NextResponse.json(
        { error: 'يرجى تحديد المعاملة والخزنة المستهدفة' },
        { status: 400 }
      );
    }

    if (!reason || reason.length < 2) {
      return NextResponse.json(
        { error: 'يرجى كتابة سبب نقل المعاملة (حقل إلزامي للتوثيق)' },
        { status: 400 }
      );
    }

    // Resolve either direct safeTransactions row OR resolve from paymentId
    let existingTx: typeof safeTransactions.$inferSelect | null = null;
    let explicitPayment: typeof payments.$inferSelect | null = null;

    if (rawTransactionId) {
      const [found] = await db
        .select()
        .from(safeTransactions)
        .where(eq(safeTransactions.id, rawTransactionId))
        .limit(1);
      existingTx = found ?? null;
    } else if (rawPaymentId) {
      const [pay] = await db
        .select()
        .from(payments)
        .where(eq(payments.id, rawPaymentId))
        .limit(1);

      if (!pay || (requestedSourceSafeId && pay.safeId !== requestedSourceSafeId)) {
        return NextResponse.json(
          { error: 'إيصال التحصيل المطلوب نقله غير موجود في هذه الخزنة' },
          { status: 404 }
        );
      }
      explicitPayment = pay;

      const [inv] = await db
        .select({ invoiceNumber: invoices.invoiceNumber })
        .from(invoices)
        .where(eq(invoices.id, pay.invoiceId))
        .limit(1);

      if (inv?.invoiceNumber) {
        const candidates = await db
          .select()
          .from(safeTransactions)
          .where(
            and(
              eq(safeTransactions.safeId, pay.safeId),
              eq(safeTransactions.type, 'INCOME'),
              eq(safeTransactions.referenceId, inv.invoiceNumber)
            )
          );

        const payAmt = round2(Number(pay.amount || 0));
        const payTime = new Date(pay.paidAt).getTime();
        const byReceipt = candidates.find(
          (t) => pay.receiptNumber && (t.notes || '').includes(pay.receiptNumber)
        );
        const byAmount = candidates
          .filter((t) => Math.abs(Number(t.amount || 0) - payAmt) < 0.01)
          .sort(
            (a, b) =>
              Math.abs(new Date(a.createdAt).getTime() - payTime) -
              Math.abs(new Date(b.createdAt).getTime() - payTime)
          )[0];

        existingTx = byReceipt || byAmount || null;
      }
    }

    if (!existingTx && !explicitPayment) {
      return NextResponse.json(
        { error: 'المعاملة المطلوب نقلها غير موجودة في هذه الخزنة' },
        { status: 404 }
      );
    }

    const resolvedSourceSafeId = existingTx
      ? existingTx.safeId
      : explicitPayment!.safeId;

    if (requestedSourceSafeId && resolvedSourceSafeId !== requestedSourceSafeId) {
      return NextResponse.json(
        { error: 'المعاملة المطلوب نقلها غير موجودة في هذه الخزنة' },
        { status: 404 }
      );
    }

    if (existingTx?.type === 'OPENING_BALANCE') {
      return NextResponse.json(
        { error: 'لا يمكن نقل حركة الرصيد الافتتاحي إلى خزنة أخرى' },
        { status: 400 }
      );
    }

    if (resolvedSourceSafeId === targetSafeId) {
      return NextResponse.json(
        { error: 'يرجى اختيار خزنة مختلفة عن الخزنة الحالية للمعاملة' },
        { status: 400 }
      );
    }

    const isSuperAdmin = auth.dbUser.role === 'SUPER_ADMIN';
    const resolvedPerms = await resolveServerUserPermissions(
      auth.dbUser.role,
      auth.dbUser.permissions
    );

    const canEditSource =
      isSuperAdmin ||
      hasSafePermission(auth.dbUser.role, resolvedPerms, resolvedSourceSafeId, 'edit');
    const canEditTarget =
      isSuperAdmin ||
      hasSafePermission(auth.dbUser.role, resolvedPerms, targetSafeId, 'edit');

    if (!canEditSource || !canEditTarget) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'BLOCKED_UNAUTHORIZED_MOVE_SAFE_TX',
        entity: existingTx ? 'safe_transactions' : 'payments',
        entityId: existingTx ? existingTx.id : explicitPayment!.id,
        newData: {
          sourceSafeId: resolvedSourceSafeId,
          targetSafeId,
          role: auth.dbUser.role,
        },
      });
      return NextResponse.json(
        {
          error:
            'ليس لديك صلاحية تعديل على كلٍّ من الخزنة الحالية والخزنة المنقول إليها',
        },
        { status: 403 }
      );
    }

    if (existingTx?.isRegistered && !isSuperAdmin) {
      return NextResponse.json(
        {
          error:
            'هذه المعاملة مؤكد تسجيلها نهائياً ولا يمكن نقلها إلا بصلاحية المدير العام',
        },
        { status: 403 }
      );
    }

    const effectiveDate = existingTx
      ? existingTx.createdAt
      : explicitPayment!.paidAt;

    if (!isSuperAdmin) {
      const [sourceLock, targetLock] = await Promise.all([
        checkDateLockStatus({
          targetDate: effectiveDate,
          safeId: resolvedSourceSafeId,
        }),
        checkDateLockStatus({
          targetDate: effectiveDate,
          safeId: targetSafeId,
        }),
      ]);

      if (sourceLock.isLocked || targetLock.isLocked) {
        return NextResponse.json(
          {
            error:
              sourceLock.lockReason ||
              targetLock.lockReason ||
              'لا يمكن نقل معاملة ضمن فترة محاسبية مقفلة إلا بصلاحية المدير العام',
            code: 'PERIOD_LOCKED',
          },
          { status: 423 }
        );
      }
    }

    const result = await db.transaction(async (tx) => {
      const [[sourceSafe], [targetSafe]] = await Promise.all([
        tx.select().from(safes).where(eq(safes.id, resolvedSourceSafeId)).limit(1),
        tx.select().from(safes).where(eq(safes.id, targetSafeId)).limit(1),
      ]);

      if (!sourceSafe || !targetSafe) {
        throw new Error('إحدى الخزائن المحددة غير موجودة');
      }
      if (!targetSafe.isActive) {
        throw new Error('لا يمكن نقل المعاملة إلى خزنة غير نشطة');
      }

      // Edge case: payment record exists without a matching safe_transactions row
      if (!existingTx && explicitPayment) {
        const [payRow] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, explicitPayment.id))
          .limit(1);

        if (!payRow || payRow.safeId !== resolvedSourceSafeId) {
          throw new Error('تم نقل إيصال التحصيل بالفعل في عملية أخرى، يرجى تحديث الصفحة');
        }

        const payAmt = round2(Number(payRow.amount || 0));
        const sourceBefore = round2(Number(sourceSafe.currentBalance ?? 0));
        const sourceAfter = round2(sourceBefore - payAmt);
        const targetBefore = round2(Number(targetSafe.currentBalance ?? 0));
        const targetAfter = round2(targetBefore + payAmt);

        await tx
          .update(payments)
          .set({ safeId: targetSafe.id })
          .where(eq(payments.id, payRow.id));

        await tx
          .update(safes)
          .set({ currentBalance: sourceAfter })
          .where(eq(safes.id, sourceSafe.id));
        await tx
          .update(safes)
          .set({ currentBalance: targetAfter })
          .where(eq(safes.id, targetSafe.id));

        return {
          transactionId: payRow.id,
          type: 'INCOME',
          amount: payAmt,
          sourceSafeId: sourceSafe.id,
          sourceSafeName: sourceSafe.name,
          sourceBalanceBefore: sourceBefore,
          sourceBalanceAfter: sourceAfter,
          targetSafeId: targetSafe.id,
          targetSafeName: targetSafe.name,
          targetBalanceBefore: targetBefore,
          targetBalanceAfter: targetAfter,
          linkedEntity: { kind: 'payment', id: payRow.id },
        };
      }

      const [txRow] = await tx
        .select()
        .from(safeTransactions)
        .where(eq(safeTransactions.id, existingTx!.id))
        .limit(1);

      if (!txRow) {
        throw new Error('المعاملة لم تعد موجودة');
      }
      if (txRow.safeId !== resolvedSourceSafeId) {
        throw new Error('تم نقل هذه المعاملة بالفعل في عملية أخرى، يرجى تحديث الصفحة');
      }
      if (txRow.safeId === targetSafe.id) {
        throw new Error('المعاملة موجودة بالفعل في الخزنة المختارة');
      }

      // Guard paired transfers: prevent moving one leg onto the counterpart's safe
      let counterpartTx: typeof safeTransactions.$inferSelect | null = null;
      if (
        (txRow.type === 'TRANSFER_IN' || txRow.type === 'TRANSFER_OUT') &&
        txRow.referenceId
      ) {
        const counterparts = await tx
          .select()
          .from(safeTransactions)
          .where(
            and(
              eq(safeTransactions.referenceId, txRow.referenceId),
              ne(safeTransactions.id, txRow.id)
            )
          );
        const sameSafeCounterpart = counterparts.find(
          (c) => c.safeId === targetSafe.id
        );
        if (sameSafeCounterpart) {
          throw new Error(
            'لا يمكن نقل طرف التحويل إلى نفس الخزنة المقابلة في نفس عملية التحويل'
          );
        }
        counterpartTx = counterparts[0] ?? null;
      }

      // Read full ledgers of both safes before moving so base balances are preserved accurately
      const [sourceLedgerBefore, targetLedgerBefore] = await Promise.all([
        tx
          .select()
          .from(safeTransactions)
          .where(eq(safeTransactions.safeId, sourceSafe.id))
          .orderBy(asc(safeTransactions.createdAt), asc(safeTransactions.id)),
        tx
          .select()
          .from(safeTransactions)
          .where(eq(safeTransactions.safeId, targetSafe.id))
          .orderBy(asc(safeTransactions.createdAt), asc(safeTransactions.id)),
      ]);

      const sourceNetBefore = sourceLedgerBefore.reduce(
        (sum, r) => round2(sum + getSignedAmount(r.type, Number(r.amount || 0))),
        0
      );
      const targetNetBefore = targetLedgerBefore.reduce(
        (sum, r) => round2(sum + getSignedAmount(r.type, Number(r.amount || 0))),
        0
      );

      const sourceBaseBalance = round2(
        Number(sourceSafe.currentBalance ?? 0) - sourceNetBefore
      );
      const targetBaseBalance = round2(
        Number(targetSafe.currentBalance ?? 0) - targetNetBefore
      );

      // Build updated notes with transparent transfer trail
      const moveNoteTag = `[نُقلت من «${sourceSafe.name}» إلى «${targetSafe.name}»: ${reason}]`;
      const existingNotes = (txRow.notes || '').trim();
      const updatedNotes = existingNotes
        ? `${existingNotes} — ${moveNoteTag}`
        : moveNoteTag;

      // Move transaction row to target safe
      await tx
        .update(safeTransactions)
        .set({
          safeId: targetSafe.id,
          notes: updatedNotes,
        })
        .where(eq(safeTransactions.id, txRow.id));

      // Keep counterpart transfer note aligned with the new safe name if present
      if (counterpartTx && counterpartTx.notes) {
        let nextCounterNotes = counterpartTx.notes;
        if (
          txRow.type === 'TRANSFER_OUT' &&
          nextCounterNotes.includes(`من ${sourceSafe.name}`)
        ) {
          nextCounterNotes = nextCounterNotes.replace(
            `من ${sourceSafe.name}`,
            `من ${targetSafe.name}`
          );
        } else if (
          txRow.type === 'TRANSFER_IN' &&
          nextCounterNotes.includes(`إلى ${sourceSafe.name}`)
        ) {
          nextCounterNotes = nextCounterNotes.replace(
            `إلى ${sourceSafe.name}`,
            `إلى ${targetSafe.name}`
          );
        }
        if (nextCounterNotes !== counterpartTx.notes) {
          await tx
            .update(safeTransactions)
            .set({ notes: nextCounterNotes })
            .where(eq(safeTransactions.id, counterpartTx.id));
        }
      }

      // Synchronize linked financial entity (payment / expense / refund) so all reports & tabs stay consistent
      let linkedEntity: { kind: string; id: string } | null = null;
      const refId = (txRow.referenceId || '').trim();
      const txAmount = round2(Number(txRow.amount || 0));
      const txTime = new Date(txRow.createdAt).getTime();

      if (explicitPayment) {
        const [payRow] = await tx
          .select({ id: payments.id, safeId: payments.safeId })
          .from(payments)
          .where(eq(payments.id, explicitPayment.id))
          .limit(1);
        if (payRow && payRow.safeId === sourceSafe.id) {
          await tx
            .update(payments)
            .set({ safeId: targetSafe.id })
            .where(eq(payments.id, payRow.id));
          linkedEntity = { kind: 'payment', id: payRow.id };
        }
      } else if (txRow.type === 'INCOME' && refId) {
        const [inv] = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.invoiceNumber, refId))
          .limit(1);

        if (inv) {
          const candidatePayments = await tx
            .select()
            .from(payments)
            .where(
              and(
                eq(payments.invoiceId, inv.id),
                eq(payments.safeId, sourceSafe.id)
              )
            );

          if (candidatePayments.length > 0) {
            const matchedByReceipt = candidatePayments.find(
              (p) => p.receiptNumber && existingNotes.includes(p.receiptNumber)
            );
            const matchedByAmount = candidatePayments
              .filter((p) => Math.abs(Number(p.amount || 0) - txAmount) < 0.01)
              .sort(
                (a, b) =>
                  Math.abs(new Date(a.paidAt).getTime() - txTime) -
                  Math.abs(new Date(b.paidAt).getTime() - txTime)
              )[0];

            const chosenPayment = matchedByReceipt || matchedByAmount || null;
            if (chosenPayment) {
              await tx
                .update(payments)
                .set({ safeId: targetSafe.id })
                .where(eq(payments.id, chosenPayment.id));
              linkedEntity = { kind: 'payment', id: chosenPayment.id };
            }
          }
        }
      } else if (txRow.type === 'EXPENSE' && refId) {
        const [exp] = await tx
          .select({ id: expenses.id })
          .from(expenses)
          .where(
            and(
              eq(expenses.voucherNo, refId),
              eq(expenses.safeId, sourceSafe.id)
            )
          )
          .limit(1);

        if (exp) {
          await tx
            .update(expenses)
            .set({ safeId: targetSafe.id })
            .where(eq(expenses.id, exp.id));
          linkedEntity = { kind: 'expense', id: exp.id };
        }
      } else if (txRow.type === 'REFUND' && refId) {
        const [inv] = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.invoiceNumber, refId))
          .limit(1);

        if (inv) {
          const candidateRefunds = await tx
            .select()
            .from(refunds)
            .where(
              and(
                eq(refunds.invoiceId, inv.id),
                eq(refunds.safeId, sourceSafe.id)
              )
            );

          const chosenRefund = candidateRefunds
            .filter((r) => Math.abs(Number(r.amount || 0) - txAmount) < 0.01)
            .sort(
              (a, b) =>
                Math.abs(new Date(a.createdAt).getTime() - txTime) -
                Math.abs(new Date(b.createdAt).getTime() - txTime)
            )[0];

          if (chosenRefund) {
            await tx
              .update(refunds)
              .set({ safeId: targetSafe.id })
              .where(eq(refunds.id, chosenRefund.id));
            linkedEntity = { kind: 'refund', id: chosenRefund.id };
          }
        }
      }

      // Recalculate running balances chronologically on source safe
      const sourceLedgerAfter = sortLedgerRows(
        sourceLedgerBefore.filter((r) => r.id !== txRow.id)
      );
      let runningSource = sourceBaseBalance;
      for (const row of sourceLedgerAfter) {
        const before = runningSource;
        const after = round2(before + getSignedAmount(row.type, Number(row.amount || 0)));
        if (
          Math.abs(Number(row.balanceBefore) - before) > 0.001 ||
          Math.abs(Number(row.balanceAfter) - after) > 0.001
        ) {
          await tx
            .update(safeTransactions)
            .set({ balanceBefore: before, balanceAfter: after })
            .where(eq(safeTransactions.id, row.id));
        }
        runningSource = after;
      }

      // Recalculate running balances chronologically on target safe (including moved tx)
      const movedRowCopy = {
        ...txRow,
        safeId: targetSafe.id,
        notes: updatedNotes,
      };
      const targetLedgerAfter = sortLedgerRows([...targetLedgerBefore, movedRowCopy]);
      let runningTarget = targetBaseBalance;
      for (const row of targetLedgerAfter) {
        const before = runningTarget;
        const after = round2(before + getSignedAmount(row.type, Number(row.amount || 0)));
        if (
          row.id === txRow.id ||
          Math.abs(Number(row.balanceBefore) - before) > 0.001 ||
          Math.abs(Number(row.balanceAfter) - after) > 0.001
        ) {
          await tx
            .update(safeTransactions)
            .set({ balanceBefore: before, balanceAfter: after })
            .where(eq(safeTransactions.id, row.id));
        }
        runningTarget = after;
      }

      await tx
        .update(safes)
        .set({ currentBalance: runningSource })
        .where(eq(safes.id, sourceSafe.id));

      await tx
        .update(safes)
        .set({ currentBalance: runningTarget })
        .where(eq(safes.id, targetSafe.id));

      return {
        transactionId: txRow.id,
        type: txRow.type,
        amount: txAmount,
        sourceSafeId: sourceSafe.id,
        sourceSafeName: sourceSafe.name,
        sourceBalanceBefore: round2(Number(sourceSafe.currentBalance ?? 0)),
        sourceBalanceAfter: runningSource,
        targetSafeId: targetSafe.id,
        targetSafeName: targetSafe.name,
        targetBalanceBefore: round2(Number(targetSafe.currentBalance ?? 0)),
        targetBalanceAfter: runningTarget,
        linkedEntity,
      };
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'MOVE_SAFE_TRANSACTION',
      entity: 'safe_transactions',
      entityId: result.transactionId,
      oldData: {
        safeId: result.sourceSafeId,
        safeName: result.sourceSafeName,
        safeBalance: result.sourceBalanceBefore,
      },
      newData: {
        safeId: result.targetSafeId,
        safeName: result.targetSafeName,
        sourceBalanceAfter: result.sourceBalanceAfter,
        targetBalanceAfter: result.targetBalanceAfter,
        amount: result.amount,
        type: result.type,
        linkedEntity: result.linkedEntity,
        reason,
      },
    });

    revalidatePath('/dashboard/treasury');
    revalidatePath(`/dashboard/treasury/${result.sourceSafeId}`);
    revalidatePath(`/dashboard/treasury/${result.targetSafeId}`);
    revalidatePath('/dashboard/safes');
    revalidatePath('/dashboard/finance');
    revalidatePath('/dashboard/invoices/expenses');
    revalidatePath('/dashboard/invoices/list');
    revalidatePath('/dashboard/reports/treasury');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, ...result });
  } catch (error: unknown) {
    console.error('POST /api/finance/treasury-tx/move error:', error);
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'تعذر نقل المعاملة بين الخزائن';
    const isClientErr =
      message.includes('لا يمكن') ||
      message.includes('موجودة') ||
      message.includes('غير نشطة') ||
      message.includes('بالفعل');
    return NextResponse.json(
      { error: message },
      { status: isClientErr ? 400 : 500 }
    );
  }
}
