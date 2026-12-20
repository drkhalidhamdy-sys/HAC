import { NextResponse } from 'next/server';
import { asc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  liquidityAccounts,
  liquidityAccountSafes,
  safes,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

function checkTreasuryAccountPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['invoices:safes']?.[action]);
}

function revalidateTreasuryPaths() {
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard/finance');
  revalidatePath('/dashboard/finance/statements');
  revalidatePath('/dashboard');
}

function formatAccountName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  if (/^حساب(?:\s|$)/.test(cleaned)) {
    return cleaned;
  }
  return `حساب ${cleaned}`;
}

function parseSafeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        result.push(clean);
      }
    }
  }
  return result;
}

async function fetchHydratedLiquidityAccounts() {
  const [accountRows, linkRows, safeRows] = await Promise.all([
    db
      .select()
      .from(liquidityAccounts)
      .orderBy(asc(liquidityAccounts.createdAt), asc(liquidityAccounts.name)),
    db.select().from(liquidityAccountSafes),
    db.select().from(safes),
  ]);

  const safeById = new Map(safeRows.map((s) => [s.id, s]));
  const linksByAccount = new Map<string, string[]>();

  for (const link of linkRows) {
    if (!safeById.has(link.safeId)) continue;
    const list = linksByAccount.get(link.accountId) || [];
    if (!list.includes(link.safeId)) {
      list.push(link.safeId);
      linksByAccount.set(link.accountId, list);
    }
  }

  return accountRows.map((acc) => {
    const safeIds = linksByAccount.get(acc.id) || [];
    const totalLiquidity = safeIds.reduce((sum, safeId) => {
      const s = safeById.get(safeId);
      return sum + Number(s?.currentBalance ?? 0);
    }, 0);
    return {
      ...acc,
      safeIds,
      totalLiquidity,
    };
  });
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTreasuryAccountPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض حسابات السيولة' },
      { status: 403 }
    );
  }

  try {
    const accounts = await fetchHydratedLiquidityAccounts();
    return NextResponse.json({ accounts });
  } catch (error) {
    console.error('GET /api/finance/liquidity-accounts error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل حسابات السيولة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTreasuryAccountPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة حساب سيولة جديد' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const rawName = typeof body?.name === 'string' ? body.name.trim() : '';
    const nameWithoutPrefix = rawName.replace(/^حساب\s+/, '').trim();
    const name = formatAccountName(rawName);
    const description =
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 400)
        : null;
    const isActive =
      body?.isActive === undefined ? true : Boolean(body.isActive);
    const safeIds = parseSafeIds(body?.safeIds);

    if (!nameWithoutPrefix || nameWithoutPrefix.length < 2 || name.length > 120) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم صحيح للحساب (من حرفين إلى 120 حرفاً)' },
        { status: 400 }
      );
    }

    if (safeIds.length === 0) {
      return NextResponse.json(
        { error: 'يرجى اختيار خزنة واحدة على الأقل لربطها بهذا الحساب' },
        { status: 400 }
      );
    }

    const existingAccounts = await db.select().from(liquidityAccounts);
    const duplicate = existingAccounts.find(
      (a) => formatAccountName(a.name).toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return NextResponse.json(
        { error: 'يوجد حساب بنفس الاسم بالفعل، يرجى اختيار اسم مختلف' },
        { status: 409 }
      );
    }

    const validSafes = await db
      .select({ id: safes.id, currentBalance: safes.currentBalance })
      .from(safes)
      .where(inArray(safes.id, safeIds));

    if (validSafes.length !== safeIds.length) {
      return NextResponse.json(
        { error: 'بعض الخزائن المختارة غير موجودة، يرجى تحديث الصفحة والمحاولة مرة أخرى' },
        { status: 400 }
      );
    }

    const created = await db.transaction(async (tx) => {
      const [newAccount] = await tx
        .insert(liquidityAccounts)
        .values({
          name,
          description,
          isActive,
          createdById: auth.dbUser.id,
        })
        .returning();

      await tx.insert(liquidityAccountSafes).values(
        safeIds.map((safeId) => ({
          accountId: newAccount.id,
          safeId,
        }))
      );

      return newAccount;
    });

    const totalLiquidity = validSafes.reduce(
      (sum, s) => sum + Number(s.currentBalance ?? 0),
      0
    );

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_LIQUIDITY_ACCOUNT',
      entity: 'liquidity_accounts',
      entityId: created.id,
      newData: { ...created, safeIds },
    });

    revalidateTreasuryPaths();

    return NextResponse.json(
      {
        success: true,
        account: { ...created, safeIds, totalLiquidity },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/finance/liquidity-accounts error:', error);
    return NextResponse.json(
      { error: 'تعذر إنشاء حساب السيولة الجديد' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTreasuryAccountPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل حسابات السيولة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الحساب مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(liquidityAccounts)
      .where(eq(liquidityAccounts.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'حساب السيولة غير موجود' }, { status: 404 });
    }

    const updatePayload: Partial<typeof liquidityAccounts.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) {
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const nameWithoutPrefix = rawName.replace(/^حساب\s+/, '').trim();
      const cleanName = formatAccountName(rawName);
      if (!nameWithoutPrefix || nameWithoutPrefix.length < 2 || cleanName.length > 120) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم صحيح للحساب (من حرفين إلى 120 حرفاً)' },
          { status: 400 }
        );
      }
      if (cleanName.toLowerCase() !== formatAccountName(existing.name).toLowerCase()) {
        const allAccounts = await db.select().from(liquidityAccounts);
        const dup = allAccounts.find(
          (a) =>
            a.id !== id &&
            formatAccountName(a.name).toLowerCase() === cleanName.toLowerCase()
        );
        if (dup) {
          return NextResponse.json(
            { error: 'يوجد حساب آخر بنفس الاسم بالفعل' },
            { status: 409 }
          );
        }
      }
      updatePayload.name = cleanName;
    }

    if (body.description !== undefined) {
      updatePayload.description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 400)
          : null;
    }

    if (body.isActive !== undefined) {
      updatePayload.isActive = Boolean(body.isActive);
    }

    let nextSafeIds: string[] | null = null;
    if (body.safeIds !== undefined) {
      const parsed = parseSafeIds(body.safeIds);
      if (parsed.length === 0) {
        return NextResponse.json(
          { error: 'يرجى اختيار خزنة واحدة على الأقل لربطها بهذا الحساب' },
          { status: 400 }
        );
      }
      const validSafes = await db
        .select({ id: safes.id })
        .from(safes)
        .where(inArray(safes.id, parsed));
      if (validSafes.length !== parsed.length) {
        return NextResponse.json(
          { error: 'بعض الخزائن المختارة غير موجودة' },
          { status: 400 }
        );
      }
      nextSafeIds = parsed;
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(liquidityAccounts)
        .set(updatePayload)
        .where(eq(liquidityAccounts.id, id))
        .returning();

      if (nextSafeIds !== null) {
        await tx
          .delete(liquidityAccountSafes)
          .where(eq(liquidityAccountSafes.accountId, id));

        await tx.insert(liquidityAccountSafes).values(
          nextSafeIds.map((safeId) => ({
            accountId: id,
            safeId,
          }))
        );
      }

      return row;
    });

    const currentLinks = await db
      .select({ safeId: liquidityAccountSafes.safeId })
      .from(liquidityAccountSafes)
      .where(eq(liquidityAccountSafes.accountId, id));
    const finalSafeIds = currentLinks.map((l) => l.safeId);

    const linkedSafes =
      finalSafeIds.length > 0
        ? await db
            .select({ currentBalance: safes.currentBalance })
            .from(safes)
            .where(inArray(safes.id, finalSafeIds))
        : [];
    const totalLiquidity = linkedSafes.reduce(
      (sum, s) => sum + Number(s.currentBalance ?? 0),
      0
    );

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_LIQUIDITY_ACCOUNT',
      entity: 'liquidity_accounts',
      entityId: id,
      oldData: existing,
      newData: { ...updated, safeIds: finalSafeIds },
    });

    revalidateTreasuryPaths();

    return NextResponse.json({
      success: true,
      account: { ...updated, safeIds: finalSafeIds, totalLiquidity },
    });
  } catch (error) {
    console.error('PATCH /api/finance/liquidity-accounts error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث حساب السيولة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTreasuryAccountPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف حسابات السيولة' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الحساب مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(liquidityAccounts)
      .where(eq(liquidityAccounts.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'حساب السيولة غير موجود' }, { status: 404 });
    }

    await db.delete(liquidityAccounts).where(eq(liquidityAccounts.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'liquidity_accounts',
      entityId: id,
      snapshot: existing,
      reason: 'حذف حساب تجميع سيولة',
    });

    revalidateTreasuryPaths();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/finance/liquidity-accounts error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف حساب السيولة' },
      { status: 500 }
    );
  }
}
