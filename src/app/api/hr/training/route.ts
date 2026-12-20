import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { hrTrainings, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_CATEGORIES = new Set(['CLINICAL', 'QUALITY', 'ADMIN', 'SAFETY', 'TECH']);
const ALLOWED_STATUSES = new Set(['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);

function checkTrainingPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['hr:training']?.[action]);
}

function parseOptionalDate(val: unknown): Date | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTrainingPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض برامج التدريب والتطوير' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const employeeId = searchParams.get('employeeId')?.trim() || '';

    const conditions = [];
    if (category && ALLOWED_CATEGORIES.has(category)) {
      conditions.push(eq(hrTrainings.category, category));
    }
    if (status && ALLOWED_STATUSES.has(status)) {
      conditions.push(eq(hrTrainings.status, status));
    }
    if (employeeId) {
      conditions.push(eq(hrTrainings.employeeId, employeeId));
    }

    const rows = await db
      .select({
        id: hrTrainings.id,
        employeeId: hrTrainings.employeeId,
        employeeName: users.fullName,
        employeeDepartment: users.department,
        employeeJobTitle: users.jobTitle,
        title: hrTrainings.title,
        provider: hrTrainings.provider,
        category: hrTrainings.category,
        startDate: hrTrainings.startDate,
        endDate: hrTrainings.endDate,
        hours: hrTrainings.hours,
        cost: hrTrainings.cost,
        status: hrTrainings.status,
        certificateNo: hrTrainings.certificateNo,
        notes: hrTrainings.notes,
        createdAt: hrTrainings.createdAt,
      })
      .from(hrTrainings)
      .leftJoin(users, eq(hrTrainings.employeeId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(hrTrainings.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employeeName || 'موظف غير محدد',
        employeeDepartment: r.employeeDepartment || 'غير محدد',
        employeeJobTitle: r.employeeJobTitle || '',
        title: r.title,
        provider: r.provider || '',
        category: r.category,
        startDate: r.startDate ? r.startDate.toISOString().slice(0, 10) : '',
        endDate: r.endDate ? r.endDate.toISOString().slice(0, 10) : '',
        hours: Number(r.hours || 0),
        cost: Number(r.cost || 0),
        status: r.status,
        certificateNo: r.certificateNo || '',
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/hr/training error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب سجلات التدريب' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTrainingPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة دورات تدريبية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const employeeId = String(body.employeeId || '').trim();
    const title = String(body.title || '').trim();
    const provider = String(body.provider || '').trim();
    const category = String(body.category || 'CLINICAL').trim().toUpperCase();
    const status = String(body.status || 'PLANNED').trim().toUpperCase();
    const startDate = parseOptionalDate(body.startDate);
    const endDate = parseOptionalDate(body.endDate);
    const hours = Math.round(Number(body.hours || 0));
    const cost = Number(body.cost || 0);
    const certificateNo = String(body.certificateNo || '').trim();
    const notes = String(body.notes || '').trim();

    if (!employeeId) {
      return NextResponse.json({ error: 'يرجى اختيار الموظف' }, { status: 400 });
    }
    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الدورة أو البرنامج التدريبي' },
        { status: 400 }
      );
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return NextResponse.json({ error: 'تصنيف التدريب غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة التدريب غير صالحة' }, { status: 400 });
    }
    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json(
        { error: 'تاريخ النهاية يجب أن يكون بعد أو مساوياً لتاريخ البداية' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(hours) || hours < 0) {
      return NextResponse.json(
        { error: 'عدد الساعات التدريبية يجب أن يكون رقماً موجباً أو صفراً' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(cost) || cost < 0) {
      return NextResponse.json(
        { error: 'التكلفة يجب أن تكون رقماً موجباً أو صفراً' },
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
      .insert(hrTrainings)
      .values({
        employeeId,
        title,
        provider: provider || null,
        category,
        startDate,
        endDate,
        hours,
        cost,
        status,
        certificateNo: certificateNo || null,
        notes: notes || null,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_HR_TRAINING',
      entity: 'HR_TRAINING',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/hr/training');

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        employeeId: created.employeeId,
        employeeName: employee.fullName,
        employeeDepartment: employee.department || 'غير محدد',
        employeeJobTitle: employee.jobTitle || '',
        title: created.title,
        provider: created.provider || '',
        category: created.category,
        startDate: created.startDate ? created.startDate.toISOString().slice(0, 10) : '',
        endDate: created.endDate ? created.endDate.toISOString().slice(0, 10) : '',
        hours: Number(created.hours || 0),
        cost: Number(created.cost || 0),
        status: created.status,
        certificateNo: created.certificateNo || '',
        notes: created.notes || '',
        createdAt: created.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/hr/training error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ الدورة التدريبية' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTrainingPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الدورات التدريبية' },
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
      .from(hrTrainings)
      .where(eq(hrTrainings.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof hrTrainings.$inferInsert> = {};

    if (body.employeeId !== undefined) {
      const nextEmpId = String(body.employeeId || '').trim();
      const [emp] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, nextEmpId))
        .limit(1);
      if (!emp) {
        return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
      }
      updates.employeeId = nextEmpId;
    }

    if (body.title !== undefined) {
      const nextTitle = String(body.title || '').trim();
      if (!nextTitle || nextTitle.length > 200) {
        return NextResponse.json({ error: 'اسم الدورة غير صالح' }, { status: 400 });
      }
      updates.title = nextTitle;
    }

    if (body.provider !== undefined) {
      updates.provider = String(body.provider || '').trim() || null;
    }

    if (body.category !== undefined) {
      const nextCat = String(body.category || '').trim().toUpperCase();
      if (!ALLOWED_CATEGORIES.has(nextCat)) {
        return NextResponse.json({ error: 'تصنيف التدريب غير صالح' }, { status: 400 });
      }
      updates.category = nextCat;
    }

    if (body.status !== undefined) {
      const nextStatus = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: 'حالة التدريب غير صالحة' }, { status: 400 });
      }
      updates.status = nextStatus;
    }

    const nextStart =
      body.startDate !== undefined ? parseOptionalDate(body.startDate) : existing.startDate;
    const nextEnd =
      body.endDate !== undefined ? parseOptionalDate(body.endDate) : existing.endDate;

    if (nextStart && nextEnd && nextEnd < nextStart) {
      return NextResponse.json(
        { error: 'تاريخ النهاية يجب أن يكون بعد أو مساوياً لتاريخ البداية' },
        { status: 400 }
      );
    }
    if (body.startDate !== undefined) updates.startDate = nextStart;
    if (body.endDate !== undefined) updates.endDate = nextEnd;

    if (body.hours !== undefined) {
      const h = Math.round(Number(body.hours || 0));
      if (!Number.isFinite(h) || h < 0) {
        return NextResponse.json({ error: 'عدد الساعات غير صالح' }, { status: 400 });
      }
      updates.hours = h;
    }

    if (body.cost !== undefined) {
      const c = Number(body.cost || 0);
      if (!Number.isFinite(c) || c < 0) {
        return NextResponse.json({ error: 'التكلفة غير صالحة' }, { status: 400 });
      }
      updates.cost = c;
    }

    if (body.certificateNo !== undefined) {
      updates.certificateNo = String(body.certificateNo || '').trim() || null;
    }

    if (body.notes !== undefined) {
      updates.notes = String(body.notes || '').trim() || null;
    }

    const [updated] = await db
      .update(hrTrainings)
      .set(updates)
      .where(eq(hrTrainings.id, id))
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
      action: 'UPDATE_HR_TRAINING',
      entity: 'HR_TRAINING',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/hr/training');

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        employeeId: updated.employeeId,
        employeeName: employee?.fullName || 'موظف غير محدد',
        employeeDepartment: employee?.department || 'غير محدد',
        employeeJobTitle: employee?.jobTitle || '',
        title: updated.title,
        provider: updated.provider || '',
        category: updated.category,
        startDate: updated.startDate ? updated.startDate.toISOString().slice(0, 10) : '',
        endDate: updated.endDate ? updated.endDate.toISOString().slice(0, 10) : '',
        hours: Number(updated.hours || 0),
        cost: Number(updated.cost || 0),
        status: updated.status,
        certificateNo: updated.certificateNo || '',
        notes: updated.notes || '',
        createdAt: updated.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/hr/training error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث السجل' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkTrainingPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الدورات التدريبية' },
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
      .from(hrTrainings)
      .where(eq(hrTrainings.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    await db.delete(hrTrainings).where(eq(hrTrainings.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'HR_TRAINING',
      entityId: id,
      snapshot: existing,
      reason: 'حذف سجل تدريبي من شاشة التدريب والتطوير',
    });

    revalidatePath('/dashboard/hr/training');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/hr/training error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف السجل' },
      { status: 500 }
    );
  }
}
