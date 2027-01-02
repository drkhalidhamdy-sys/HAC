import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  expenses,
  payments,
  refunds,
  safeClosings,
  safes,
  safeTransactions,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canViewSafeBalance,
  hasExplicitSafePermissions,
  hasSafePermission,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import { normalizeSafeType } from '@/lib/safes';
import { logAudit, logDeletion } from '@/lib/security';

function checkSafePermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['invoices:safes']?.[action]);
}

function revalidateSafePaths(safeId?: string) {
  revalidatePath('/dashboard/treasury');
  if (safeId) {
    revalidatePath(`/dashboard/treasury/${safeId}`);
  }
  revalidatePath('/dashboard/settings/users-roles');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/invoices/list');
  revalidatePath('/dashboard/invoices/expenses');
  revalidatePath('/dashboard/finance');
  revalidatePath('/dashboard/finance/statements');
  revalidatePath('/dashboard');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const canViewSafesModule = checkSafePermission(auth.dbUser, 'view');
  const eff = resolveEffectivePermissions(auth.dbUser.role, auth.dbUser.permissions);
  const canUseSafesForPayments = Boolean(
    canViewSafesModule ||
      eff.subModules['invoices:list']?.view ||
      eff.subModules['invoices:list']?.create ||
      eff.subModules['invoices:list']?.edit ||
      eff.subModules['invoices:receivables']?.view ||
      eff.subModules['invoices:receivables']?.edit ||
      eff.subModules['invoices:expenses']?.create ||
      eff.subModules['invoices:payables']?.edit
  );

  if (!canUseSafesForPayments) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الخزائن' },
      { status: 403 }
    );
  }

  try {
    const rows = await db
      .select()
      .from(safes)
      .orderBy(asc(safes.createdAt), asc(safes.name));

    const visibleRows = canViewSafesModule
      ? rows.filter((s) =>
          hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, s.id, 'view')
        )
      : rows.filter((s) => {
          if (!s.isActive) return false;
          if (hasExplicitSafePermissions(eff)) {
            return hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, s.id, 'view');
          }
          return true;
        });

    const allowSafeBalance = canViewSafeBalance(
      auth.dbUser.role,
      auth.dbUser.permissions
    );

    return NextResponse.json({
      safes: allowSafeBalance
        ? visibleRows
        : visibleRows.map((s) => ({ ...s, currentBalance: null })),
      canViewSafeBalance: allowSafeBalance,
    });
  } catch (error) {
    console.error('GET /api/finance/safes error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة الخزائن' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSafePermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة خزنة جديدة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const type = normalizeSafeType(
      typeof body?.type === 'string' ? body.type.trim() : 'CASH'
    );
    const initialBalanceRaw =
      body?.initialBalance !== undefined ? Number(body.initialBalance) : 0;
    const isLinkedToAccounts =
      body?.isLinkedToAccounts === undefined
        ? true
        : Boolean(body.isLinkedToAccounts);
    const isActive =
      body?.isActive === undefined ? true : Boolean(body.isActive);
    const notes =
      typeof body?.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 400)
        : null;

    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم صحيح للخزنة (حرفان على الأقل)' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(initialBalanceRaw) || initialBalanceRaw < 0) {
      return NextResponse.json(
        { error: 'الرصيد الافتتاحي يجب أن يكون رقماً غير سالب' },
        { status: 400 }
      );
    }

    const initialBalance = Math.round(initialBalanceRaw * 100) / 100;

    const existingAll = await db.select().from(safes);
    const duplicate = existingAll.find(
      (s) => s.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return NextResponse.json(
        { error: 'توجد خزنة بنفس الاسم بالفعل، يرجى اختيار اسم مختلف' },
        { status: 409 }
      );
    }

    const created = await db.transaction(async (tx) => {
      const [newSafe] = await tx
        .insert(safes)
        .values({
          name,
          type,
          currentBalance: initialBalance,
          isLinkedToAccounts,
          isActive,
          notes,
        })
        .returning();

      if (initialBalance > 0) {
        await tx.insert(safeTransactions).values({
          safeId: newSafe.id,
          userId: auth.dbUser.id,
          type: 'OPENING_BALANCE',
          amount: initialBalance,
          balanceBefore: 0,
          balanceAfter: initialBalance,
          notes: 'الرصيد الافتتاحي عند إنشاء الخزنة',
        });
      }

      return newSafe;
    });

    // If a non-SUPER_ADMIN creator already uses explicit per-safe permissions, grant them access to the safe they just created
    if (auth.dbUser.role !== 'SUPER_ADMIN') {
      const actorEff = resolveEffectivePermissions(
        auth.dbUser.role,
        auth.dbUser.permissions
      );
      if (hasExplicitSafePermissions(actorEff)) {
        const nextPermissions = {
          ...actorEff,
          safes: {
            ...(actorEff.safes || {}),
            [created.id]: { view: true, create: true, edit: true, delete: true },
          },
        };
        await db
          .update(users)
          .set({ permissions: nextPermissions, updatedAt: new Date() })
          .where(eq(users.id, auth.dbUser.id));
      }
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_SAFE',
      entity: 'safes',
      entityId: created.id,
      newData: created,
    });

    revalidateSafePaths(created.id);

    return NextResponse.json({ success: true, safe: created }, { status: 201 });
  } catch (error: any) {
    console.error('POST /api/finance/safes error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر إنشاء الخزنة الجديدة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الخزنة مطلوب' }, { status: 400 });
    }

    if (!hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, id, 'edit')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل هذه الخزنة' },
        { status: 403 }
      );
    }

    const [existing] = await db
      .select()
      .from(safes)
      .where(eq(safes.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الخزنة غير موجودة' }, { status: 404 });
    }

    const updatePayload: Partial<typeof safes.$inferInsert> = {};

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName || cleanName.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم صحيح للخزنة' },
          { status: 400 }
        );
      }
      if (cleanName.toLowerCase() !== existing.name.trim().toLowerCase()) {
        const allSafes = await db.select().from(safes);
        const dup = allSafes.find(
          (s) =>
            s.id !== id &&
            s.name.trim().toLowerCase() === cleanName.toLowerCase()
        );
        if (dup) {
          return NextResponse.json(
            { error: 'توجد خزنة أخرى بنفس الاسم بالفعل' },
            { status: 409 }
          );
        }
      }
      updatePayload.name = cleanName;
    }

    if (body.type !== undefined) {
      updatePayload.type = normalizeSafeType(
        typeof body.type === 'string' ? body.type.trim() : existing.type
      );
    }

    if (body.isLinkedToAccounts !== undefined) {
      updatePayload.isLinkedToAccounts = Boolean(body.isLinkedToAccounts);
    }

    if (body.isActive !== undefined) {
      updatePayload.isActive = Boolean(body.isActive);
    }

    if (body.notes !== undefined) {
      updatePayload.notes =
        typeof body.notes === 'string' && body.notes.trim()
          ? body.notes.trim().slice(0, 400)
          : null;
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ success: true, safe: existing });
    }

    const [updated] = await db
      .update(safes)
      .set(updatePayload)
      .where(eq(safes.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_SAFE',
      entity: 'safes',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidateSafePaths(id);

    return NextResponse.json({ success: true, safe: updated });
  } catch (error: any) {
    console.error('PATCH /api/finance/safes error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث بيانات الخزنة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الخزنة مطلوب' }, { status: 400 });
    }

    if (!hasSafePermission(auth.dbUser.role, auth.dbUser.permissions, id, 'delete')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية حذف هذه الخزنة' },
        { status: 403 }
      );
    }

    const [existing] = await db
      .select()
      .from(safes)
      .where(eq(safes.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الخزنة غير موجودة' }, { status: 404 });
    }

    const [txRef, payRef, expRef, refRef, closeRef] = await Promise.all([
      db
        .select({ id: safeTransactions.id })
        .from(safeTransactions)
        .where(eq(safeTransactions.safeId, id))
        .limit(1),
      db
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.safeId, id))
        .limit(1),
      db
        .select({ id: expenses.id })
        .from(expenses)
        .where(eq(expenses.safeId, id))
        .limit(1),
      db
        .select({ id: refunds.id })
        .from(refunds)
        .where(eq(refunds.safeId, id))
        .limit(1),
      db
        .select({ id: safeClosings.id })
        .from(safeClosings)
        .where(eq(safeClosings.safeId, id))
        .limit(1),
    ]);

    if (
      txRef.length > 0 ||
      payRef.length > 0 ||
      expRef.length > 0 ||
      refRef.length > 0 ||
      closeRef.length > 0
    ) {
      return NextResponse.json(
        {
          error:
            'لا يمكن حذف هذه الخزنة لوجود حركات مالية أو مصروفات أو سجلات جرد مرتبطة بها. يمكنك تعطيلها بدلاً من الحذف.',
        },
        { status: 409 }
      );
    }

    await db.delete(safes).where(eq(safes.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'safes',
      entityId: id,
      snapshot: existing,
      reason: 'حذف خزنة بدون حركات مالية',
    });

    revalidateSafePaths(id);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/finance/safes error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الخزنة' },
      { status: 500 }
    );
  }
}
