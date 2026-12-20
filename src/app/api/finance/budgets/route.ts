import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  expenseCategories,
  financialBudgets,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_TYPES = new Set(['EXPENSE', 'REVENUE']);
const ALLOWED_STATUSES = new Set(['DRAFT', 'ACTIVE', 'CLOSED']);
const PERIOD_REGEX = /^(\d{4}|\d{4}-(0[1-9]|1[0-2]))$/;

function checkBudgetsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['finance:budgets']?.[action]);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkBudgetsPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الميزانيات التقديرية' },
      { status: 403 }
    );
  }

  try {
    const rows = await db
      .select({
        id: financialBudgets.id,
        title: financialBudgets.title,
        period: financialBudgets.period,
        type: financialBudgets.type,
        categoryId: financialBudgets.categoryId,
        categoryName: expenseCategories.name,
        specialtyId: financialBudgets.specialtyId,
        specialtyName: specialties.name,
        plannedAmount: financialBudgets.plannedAmount,
        manualActualAmount: financialBudgets.manualActualAmount,
        status: financialBudgets.status,
        notes: financialBudgets.notes,
        createdAt: financialBudgets.createdAt,
      })
      .from(financialBudgets)
      .leftJoin(
        expenseCategories,
        eq(financialBudgets.categoryId, expenseCategories.id)
      )
      .leftJoin(specialties, eq(financialBudgets.specialtyId, specialties.id))
      .orderBy(desc(financialBudgets.period), desc(financialBudgets.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        title: r.title,
        period: r.period,
        type: r.type,
        categoryId: r.categoryId || '',
        categoryName: r.categoryName || '',
        specialtyId: r.specialtyId || '',
        specialtyName: r.specialtyName || '',
        plannedAmount: Number(r.plannedAmount || 0),
        manualActualAmount:
          r.manualActualAmount !== null && r.manualActualAmount !== undefined
            ? Number(r.manualActualAmount)
            : null,
        status: r.status,
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/finance/budgets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب الميزانيات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkBudgetsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة بنود الميزانية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const title = String(body.title || '').trim();
    const period = String(body.period || '').trim();
    const type = String(body.type || 'EXPENSE').trim().toUpperCase();
    const status = String(body.status || 'ACTIVE').trim().toUpperCase();
    const categoryId =
      type === 'EXPENSE' ? String(body.categoryId || '').trim() || null : null;
    const specialtyId =
      type === 'REVENUE' ? String(body.specialtyId || '').trim() || null : null;
    const plannedAmount = Number(body.plannedAmount);
    const manualActualAmount =
      body.manualActualAmount !== '' &&
      body.manualActualAmount !== null &&
      body.manualActualAmount !== undefined
        ? Number(body.manualActualAmount)
        : null;
    const notes = String(body.notes || '').trim();

    if (!title || title.length > 200) {
      return NextResponse.json({ error: 'يرجى إدخال اسم بند الميزانية' }, { status: 400 });
    }
    if (!PERIOD_REGEX.test(period)) {
      return NextResponse.json(
        { error: 'صيغة الفترة يجب أن تكون شهراً (YYYY-MM) أو سنة (YYYY)' },
        { status: 400 }
      );
    }
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'نوع الميزانية غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة الميزانية غير صالحة' }, { status: 400 });
    }
    if (!Number.isFinite(plannedAmount) || plannedAmount <= 0) {
      return NextResponse.json(
        { error: 'المبلغ المخطط يجب أن يكون أكبر من صفر' },
        { status: 400 }
      );
    }
    if (
      manualActualAmount !== null &&
      (!Number.isFinite(manualActualAmount) || manualActualAmount < 0)
    ) {
      return NextResponse.json(
        { error: 'المبلغ الفعلي اليدوي غير صالح' },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(financialBudgets)
      .values({
        title,
        period,
        type,
        categoryId,
        specialtyId,
        plannedAmount,
        manualActualAmount,
        status,
        notes: notes || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    let categoryName = '';
    if (created.categoryId) {
      const [cat] = await db
        .select({ name: expenseCategories.name })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, created.categoryId))
        .limit(1);
      if (cat) categoryName = cat.name;
    }

    let specialtyName = '';
    if (created.specialtyId) {
      const [sp] = await db
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, created.specialtyId))
        .limit(1);
      if (sp) specialtyName = sp.name;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_FINANCIAL_BUDGET',
      entity: 'FINANCIAL_BUDGET',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/finance/budgets');
    revalidatePath('/dashboard/finance/analysis');

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        title: created.title,
        period: created.period,
        type: created.type,
        categoryId: created.categoryId || '',
        categoryName,
        specialtyId: created.specialtyId || '',
        specialtyName,
        plannedAmount: Number(created.plannedAmount || 0),
        manualActualAmount:
          created.manualActualAmount !== null &&
          created.manualActualAmount !== undefined
            ? Number(created.manualActualAmount)
            : null,
        status: created.status,
        notes: created.notes || '',
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/finance/budgets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ بند الميزانية' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkBudgetsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الميزانيات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف البند مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(financialBudgets)
      .where(eq(financialBudgets.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'بند الميزانية غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof financialBudgets.$inferInsert> = {};

    if (body.title !== undefined) {
      const t = String(body.title || '').trim();
      if (!t || t.length > 200) {
        return NextResponse.json({ error: 'اسم البند غير صالح' }, { status: 400 });
      }
      updates.title = t;
    }
    if (body.period !== undefined) {
      const p = String(body.period || '').trim();
      if (!PERIOD_REGEX.test(p)) {
        return NextResponse.json({ error: 'صيغة الفترة غير صالحة' }, { status: 400 });
      }
      updates.period = p;
    }
    if (body.type !== undefined) {
      const tp = String(body.type || '').trim().toUpperCase();
      if (!ALLOWED_TYPES.has(tp)) {
        return NextResponse.json({ error: 'نوع الميزانية غير صالح' }, { status: 400 });
      }
      updates.type = tp;
    }
    if (body.status !== undefined) {
      const st = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(st)) {
        return NextResponse.json({ error: 'الحالة غير صالحة' }, { status: 400 });
      }
      updates.status = st;
    }
    if (body.categoryId !== undefined) {
      updates.categoryId = String(body.categoryId || '').trim() || null;
    }
    if (body.specialtyId !== undefined) {
      updates.specialtyId = String(body.specialtyId || '').trim() || null;
    }
    if (body.plannedAmount !== undefined) {
      const pa = Number(body.plannedAmount);
      if (!Number.isFinite(pa) || pa <= 0) {
        return NextResponse.json({ error: 'المبلغ المخطط غير صالح' }, { status: 400 });
      }
      updates.plannedAmount = pa;
    }
    if (body.manualActualAmount !== undefined) {
      if (body.manualActualAmount === '' || body.manualActualAmount === null) {
        updates.manualActualAmount = null;
      } else {
        const ma = Number(body.manualActualAmount);
        if (!Number.isFinite(ma) || ma < 0) {
          return NextResponse.json({ error: 'المبلغ الفعلي غير صالح' }, { status: 400 });
        }
        updates.manualActualAmount = ma;
      }
    }
    if (body.notes !== undefined) {
      updates.notes = String(body.notes || '').trim() || null;
    }

    const [updated] = await db
      .update(financialBudgets)
      .set(updates)
      .where(eq(financialBudgets.id, id))
      .returning();

    let categoryName = '';
    if (updated.categoryId) {
      const [cat] = await db
        .select({ name: expenseCategories.name })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, updated.categoryId))
        .limit(1);
      if (cat) categoryName = cat.name;
    }

    let specialtyName = '';
    if (updated.specialtyId) {
      const [sp] = await db
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, updated.specialtyId))
        .limit(1);
      if (sp) specialtyName = sp.name;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_FINANCIAL_BUDGET',
      entity: 'FINANCIAL_BUDGET',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/finance/budgets');
    revalidatePath('/dashboard/finance/analysis');

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        title: updated.title,
        period: updated.period,
        type: updated.type,
        categoryId: updated.categoryId || '',
        categoryName,
        specialtyId: updated.specialtyId || '',
        specialtyName,
        plannedAmount: Number(updated.plannedAmount || 0),
        manualActualAmount:
          updated.manualActualAmount !== null &&
          updated.manualActualAmount !== undefined
            ? Number(updated.manualActualAmount)
            : null,
        status: updated.status,
        notes: updated.notes || '',
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/finance/budgets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الميزانية' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkBudgetsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف بنود الميزانية' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف البند مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(financialBudgets)
      .where(eq(financialBudgets.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'بند الميزانية غير موجود' }, { status: 404 });
    }

    await db.delete(financialBudgets).where(eq(financialBudgets.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'FINANCIAL_BUDGET',
      entityId: id,
      snapshot: existing,
      reason: 'حذف بند ميزانية من قسم المالية',
    });

    revalidatePath('/dashboard/finance/budgets');
    revalidatePath('/dashboard/finance/analysis');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/finance/budgets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف البند' },
      { status: 500 }
    );
  }
}
