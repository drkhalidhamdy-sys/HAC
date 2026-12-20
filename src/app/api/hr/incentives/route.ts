import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { hrIncentives, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_TYPES = new Set(['BONUS', 'ALLOWANCE', 'PENALTY', 'DEDUCTION']);
const ALLOWED_STATUSES = new Set(['PENDING', 'APPROVED', 'APPLIED']);
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function checkIncentivesPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['hr:bonuses']?.[action]);
}

function revalidateIncentivePaths() {
  revalidatePath('/dashboard/hr/incentives');
  revalidatePath('/dashboard/hr/payroll');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkIncentivesPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الحوافز والجزاءات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type')?.trim() || '';
    const month = searchParams.get('month')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const employeeId = searchParams.get('employeeId')?.trim() || '';

    const conditions = [];
    if (type && ALLOWED_TYPES.has(type)) {
      conditions.push(eq(hrIncentives.type, type));
    }
    if (month && MONTH_REGEX.test(month)) {
      conditions.push(eq(hrIncentives.month, month));
    }
    if (status && ALLOWED_STATUSES.has(status)) {
      conditions.push(eq(hrIncentives.status, status));
    }
    if (employeeId) {
      conditions.push(eq(hrIncentives.employeeId, employeeId));
    }

    const rows = await db
      .select({
        id: hrIncentives.id,
        employeeId: hrIncentives.employeeId,
        employeeName: users.fullName,
        employeeDepartment: users.department,
        employeeJobTitle: users.jobTitle,
        type: hrIncentives.type,
        title: hrIncentives.title,
        amount: hrIncentives.amount,
        month: hrIncentives.month,
        status: hrIncentives.status,
        notes: hrIncentives.notes,
        createdAt: hrIncentives.createdAt,
      })
      .from(hrIncentives)
      .leftJoin(users, eq(hrIncentives.employeeId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(hrIncentives.month), desc(hrIncentives.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employeeName || 'موظف غير محدد',
        employeeDepartment: r.employeeDepartment || 'غير محدد',
        employeeJobTitle: r.employeeJobTitle || '',
        type: r.type,
        title: r.title,
        amount: Number(r.amount || 0),
        month: r.month,
        status: r.status,
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/hr/incentives error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب سجلات الحوافز والجزاءات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkIncentivesPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل الحوافز والجزاءات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const employeeId = String(body.employeeId || '').trim();
    const type = String(body.type || 'BONUS').trim().toUpperCase();
    const title = String(body.title || '').trim();
    const amount = Number(body.amount);
    const month = String(body.month || '').trim();
    const status = String(body.status || 'APPROVED').trim().toUpperCase();
    const notes = String(body.notes || '').trim();

    if (!employeeId) {
      return NextResponse.json({ error: 'يرجى اختيار الموظف' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: 'نوع الإجراء غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة الاعتماد غير صالحة' }, { status: 400 });
    }
    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان/سبب الإجراء (بحد أقصى 200 حرف)' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'يجب أن تكون القيمة أكبر من صفر' },
        { status: 400 }
      );
    }
    if (!MONTH_REGEX.test(month)) {
      return NextResponse.json(
        { error: 'يرجى اختيار شهر استحقاق صالح (YYYY-MM)' },
        { status: 400 }
      );
    }

    const [employee] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
      })
      .from(users)
      .where(eq(users.id, employeeId))
      .limit(1);

    if (!employee) {
      return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
    }

    const [created] = await db
      .insert(hrIncentives)
      .values({
        employeeId,
        type,
        title,
        amount,
        month,
        status,
        notes: notes || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_HR_INCENTIVE',
      entity: 'HR_INCENTIVE',
      entityId: created.id,
      newData: created,
    });

    revalidateIncentivePaths();

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        employeeId: created.employeeId,
        employeeName: employee.fullName,
        employeeDepartment: employee.department || 'غير محدد',
        employeeJobTitle: employee.jobTitle || '',
        type: created.type,
        title: created.title,
        amount: Number(created.amount || 0),
        month: created.month,
        status: created.status,
        notes: created.notes || '',
        createdAt: created.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/hr/incentives error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ سجل الحافز/الجزاء' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkIncentivesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الحوافز والجزاءات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(hrIncentives)
      .where(eq(hrIncentives.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof hrIncentives.$inferInsert> = {};

    if (body.employeeId !== undefined) {
      const nextEmployeeId = String(body.employeeId || '').trim();
      const [emp] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, nextEmployeeId))
        .limit(1);
      if (!emp) {
        return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
      }
      updates.employeeId = nextEmployeeId;
    }

    if (body.type !== undefined) {
      const nextType = String(body.type || '').trim().toUpperCase();
      if (!ALLOWED_TYPES.has(nextType)) {
        return NextResponse.json({ error: 'نوع الإجراء غير صالح' }, { status: 400 });
      }
      updates.type = nextType;
    }

    if (body.status !== undefined) {
      const nextStatus = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: 'حالة الاعتماد غير صالحة' }, { status: 400 });
      }
      updates.status = nextStatus;
    }

    if (body.title !== undefined) {
      const nextTitle = String(body.title || '').trim();
      if (!nextTitle || nextTitle.length > 200) {
        return NextResponse.json({ error: 'عنوان الإجراء غير صالح' }, { status: 400 });
      }
      updates.title = nextTitle;
    }

    if (body.amount !== undefined) {
      const nextAmount = Number(body.amount);
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
        return NextResponse.json(
          { error: 'يجب أن تكون القيمة أكبر من صفر' },
          { status: 400 }
        );
      }
      updates.amount = nextAmount;
    }

    if (body.month !== undefined) {
      const nextMonth = String(body.month || '').trim();
      if (!MONTH_REGEX.test(nextMonth)) {
        return NextResponse.json({ error: 'صيغة الشهر غير صالحة' }, { status: 400 });
      }
      updates.month = nextMonth;
    }

    if (body.notes !== undefined) {
      updates.notes = String(body.notes || '').trim() || null;
    }

    const [updated] = await db
      .update(hrIncentives)
      .set(updates)
      .where(eq(hrIncentives.id, id))
      .returning();

    const [employee] = await db
      .select({
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
      })
      .from(users)
      .where(eq(users.id, updated.employeeId))
      .limit(1);

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_HR_INCENTIVE',
      entity: 'HR_INCENTIVE',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidateIncentivePaths();

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        employeeId: updated.employeeId,
        employeeName: employee?.fullName || 'موظف غير محدد',
        employeeDepartment: employee?.department || 'غير محدد',
        employeeJobTitle: employee?.jobTitle || '',
        type: updated.type,
        title: updated.title,
        amount: Number(updated.amount || 0),
        month: updated.month,
        status: updated.status,
        notes: updated.notes || '',
        createdAt: updated.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/hr/incentives error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث السجل' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkIncentivesPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الحوافز والجزاءات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(hrIncentives)
      .where(eq(hrIncentives.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    await db.delete(hrIncentives).where(eq(hrIncentives.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'HR_INCENTIVE',
      entityId: id,
      snapshot: existing,
      reason: 'حذف سجل حافز/جزاء من شاشة الموارد البشرية',
    });

    revalidateIncentivePaths();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/hr/incentives error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف السجل' },
      { status: 500 }
    );
  }
}
