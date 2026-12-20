import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { expenseCategories, expenses } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rows = await db
      .select()
      .from(expenseCategories)
      .orderBy(asc(expenseCategories.name));

    return NextResponse.json({ categories: rows });
  } catch (error) {
    console.error('GET /api/finance/expense-categories error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب بنود المصروفات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const parentId =
      typeof body?.parentId === 'string' && body.parentId.trim()
        ? body.parentId.trim()
        : null;

    if (!name) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم بند المصروف' },
        { status: 400 }
      );
    }

    if (parentId) {
      const [parentRow] = await db
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.id, parentId))
        .limit(1);

      if (!parentRow) {
        return NextResponse.json(
          { error: 'البند الرئيسي المحدد غير موجود' },
          { status: 404 }
        );
      }
      if (parentRow.parentId) {
        return NextResponse.json(
          { error: 'لا يمكن إضافة بند فرعي تحت بند فرعي آخر' },
          { status: 400 }
        );
      }
    }

    const existingAll = await db.select().from(expenseCategories);
    const duplicate = existingAll.find(
      (c) =>
        c.name.trim().toLowerCase() === name.toLowerCase() &&
        (c.parentId || null) === parentId
    );
    if (duplicate) {
      return NextResponse.json(
        { error: 'يوجد بند مصروف بنفس الاسم بالفعل' },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(expenseCategories)
      .values({
        name,
        parentId,
        isActive: true,
      })
      .returning();

    revalidatePath('/dashboard/invoices/expenses');

    return NextResponse.json({ success: true, category: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/finance/expense-categories error:', error);
    return NextResponse.json(
      { error: 'تعذر إضافة بند المصروف' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json(
        { error: 'معرف البند مطلوب' },
        { status: 400 }
      );
    }

    const [child] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.parentId, id))
      .limit(1);

    if (child) {
      return NextResponse.json(
        { error: 'لا يمكن حذف بند رئيسي يحتوي على بنود فرعية؛ احذف البنود الفرعية أولاً' },
        { status: 400 }
      );
    }

    const [usedExpense] = await db
      .select({ id: expenses.id })
      .from(expenses)
      .where(eq(expenses.categoryId, id))
      .limit(1);

    if (usedExpense) {
      return NextResponse.json(
        { error: 'لا يمكن حذف هذا البند لوجود سندات مصروفات مسجلة عليه' },
        { status: 400 }
      );
    }

    await db.delete(expenseCategories).where(eq(expenseCategories.id, id));
    revalidatePath('/dashboard/invoices/expenses');

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/finance/expense-categories error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف بند المصروف' },
      { status: 500 }
    );
  }
}
