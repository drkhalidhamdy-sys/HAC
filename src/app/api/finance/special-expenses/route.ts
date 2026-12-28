import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { auditLogs, specialExpenseTypes } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';
import { fetchSpecialExpensesContext } from '@/lib/special-expenses';

function hasExpensesAccess(
  role: string,
  permissions: unknown,
  action: 'view' | 'create' | 'edit' | 'delete' = 'view'
) {
  return hasPermission(role, permissions, 'invoices', 'expenses', action);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الوصول لإدارة المصروفات الخاصة' },
      { status: 403 }
    );
  }

  try {
    const context = await fetchSpecialExpensesContext();
    return NextResponse.json(context);
  } catch (error) {
    console.error('GET /api/finance/special-expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات المصروفات الخاصة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل أو إضافة المصروفات الخاصة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const centerPctRaw = Number(body?.centerSharePercent);
    const notes = typeof body?.notes === 'string' ? body.notes.trim() : null;

    if (!name || name.length < 2 || name.length > 120) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المصروف الخاص (بين حرفين و 120 حرفاً)' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(centerPctRaw) || centerPctRaw < 0 || centerPctRaw > 100) {
      return NextResponse.json(
        { error: 'يرجى إدخال نسبة مئوية صحيحة للمركز بين 0 و 100' },
        { status: 400 }
      );
    }

    const centerSharePercent = Number(centerPctRaw.toFixed(2));
    const doctorSharePercent = Number((100 - centerSharePercent).toFixed(2));

    const [duplicate] = await db
      .select()
      .from(specialExpenseTypes)
      .where(eq(specialExpenseTypes.name, name))
      .limit(1);

    if (duplicate) {
      return NextResponse.json(
        { error: 'يوجد مصروف خاص مسجل بهذا الاسم بالفعل' },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(specialExpenseTypes)
      .values({
        name,
        kind: 'SHARED_SPLIT',
        centerSharePercent,
        doctorSharePercent,
        isSystem: false,
        isActive: true,
        notes: notes || null,
      })
      .returning();

    await db.insert(auditLogs).values({
      userId: auth.dbUser.id,
      action: 'CREATE_SPECIAL_EXPENSE_TYPE',
      entity: 'special_expense_types',
      entityId: created.id,
      newData: {
        name: created.name,
        centerSharePercent,
        doctorSharePercent,
      },
    });

    revalidatePath('/dashboard/invoices/expenses');

    return NextResponse.json({ success: true, item: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/finance/special-expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر إضافة المصروف الخاص الجديد' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل المصروفات الخاصة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف المصروف الخاص مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(specialExpenseTypes)
      .where(eq(specialExpenseTypes.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المصروف الخاص غير موجود' },
        { status: 404 }
      );
    }

    const updates: Partial<typeof specialExpenseTypes.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (!existing.isSystem && typeof body?.name === 'string' && body.name.trim()) {
      const nextName = body.name.trim();
      if (nextName !== existing.name) {
        const [dup] = await db
          .select()
          .from(specialExpenseTypes)
          .where(eq(specialExpenseTypes.name, nextName))
          .limit(1);
        if (dup) {
          return NextResponse.json(
            { error: 'يوجد مصروف خاص آخر بنفس الاسم' },
            { status: 409 }
          );
        }
        updates.name = nextName;
      }
    }

    if (
      !existing.isSystem &&
      body?.centerSharePercent !== undefined &&
      body?.centerSharePercent !== null
    ) {
      const centerPctRaw = Number(body.centerSharePercent);
      if (!Number.isFinite(centerPctRaw) || centerPctRaw < 0 || centerPctRaw > 100) {
        return NextResponse.json(
          { error: 'يرجى إدخال نسبة مئوية صحيحة بين 0 و 100' },
          { status: 400 }
        );
      }
      updates.centerSharePercent = Number(centerPctRaw.toFixed(2));
      updates.doctorSharePercent = Number((100 - updates.centerSharePercent).toFixed(2));
    }

    if (typeof body?.isActive === 'boolean') {
      updates.isActive = body.isActive;
    }

    if (typeof body?.notes === 'string') {
      updates.notes = body.notes.trim() || null;
    }

    const [updated] = await db
      .update(specialExpenseTypes)
      .set(updates)
      .where(eq(specialExpenseTypes.id, id))
      .returning();

    await db.insert(auditLogs).values({
      userId: auth.dbUser.id,
      action: 'UPDATE_SPECIAL_EXPENSE_TYPE',
      entity: 'special_expense_types',
      entityId: id,
      oldData: {
        name: existing.name,
        centerSharePercent: existing.centerSharePercent,
        isActive: existing.isActive,
      },
      newData: {
        name: updated.name,
        centerSharePercent: updated.centerSharePercent,
        isActive: updated.isActive,
      },
    });

    revalidatePath('/dashboard/invoices/expenses');

    return NextResponse.json({ success: true, item: updated });
  } catch (error) {
    console.error('PATCH /api/finance/special-expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث المصروف الخاص' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (
    !hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'edit') ||
    !hasExpensesAccess(auth.dbUser.role, auth.dbUser.permissions, 'delete')
  ) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف المصروفات الخاصة' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف المصروف الخاص مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(specialExpenseTypes)
      .where(eq(specialExpenseTypes.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المصروف الخاص غير موجود' },
        { status: 404 }
      );
    }

    if (existing.isSystem) {
      return NextResponse.json(
        { error: 'لا يمكن حذف بنود الربط الأساسية (سلفة موظف / مستحقات طبيب)، يمكنك إيقافها مؤقتاً' },
        { status: 400 }
      );
    }

    await db.delete(specialExpenseTypes).where(eq(specialExpenseTypes.id, id));

    await db.insert(auditLogs).values({
      userId: auth.dbUser.id,
      action: 'DELETE_SPECIAL_EXPENSE_TYPE',
      entity: 'special_expense_types',
      entityId: id,
      oldData: {
        name: existing.name,
        centerSharePercent: existing.centerSharePercent,
        doctorSharePercent: existing.doctorSharePercent,
      },
    });

    revalidatePath('/dashboard/invoices/expenses');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/finance/special-expenses error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف المصروف الخاص' },
      { status: 500 }
    );
  }
}
