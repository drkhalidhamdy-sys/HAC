import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { patients, receptionTasks, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_CATEGORIES = new Set([
  'CONFIRMATION',
  'FOLLOW_UP',
  'COLLECTION',
  'FILES',
  'SHIFT_HANDOVER',
  'GENERAL',
]);

const ALLOWED_PRIORITIES = new Set(['URGENT', 'HIGH', 'MEDIUM', 'LOW']);
const ALLOWED_STATUSES = new Set([
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
]);
const ALLOWED_SHIFTS = new Set(['MORNING', 'EVENING', 'ALL']);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}$/;

function todayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hasReceptionTaskPermission(
  dbUser: { role: string; permissions?: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['appointments:rec-tasks']?.[action]);
}

async function fetchHydratedTasks() {
  const [taskRows, userRows, patientRows] = await Promise.all([
    db.select().from(receptionTasks).orderBy(desc(receptionTasks.createdAt)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        jobTitle: users.jobTitle,
        department: users.department,
      })
      .from(users),
    db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        phone: patients.phone,
        fileNumber: patients.fileNumber,
      })
      .from(patients),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const patientMap = new Map(patientRows.map((p) => [p.id, p]));

  return taskRows.map((t) => {
    const assignee = t.assignedToId ? userMap.get(t.assignedToId) : null;
    const creator = t.createdById ? userMap.get(t.createdById) : null;
    const completer = t.completedById ? userMap.get(t.completedById) : null;
    const patient = t.patientId ? patientMap.get(t.patientId) : null;

    return {
      id: t.id,
      title: t.title,
      description: t.description || '',
      category: t.category,
      priority: t.priority,
      status: t.status,
      shift: t.shift,
      dueDate: t.dueDate,
      dueTime: t.dueTime || '',
      assignedToId: t.assignedToId || '',
      assignedToName: assignee?.fullName || '',
      patientId: t.patientId || '',
      patientName: patient?.fullName || '',
      patientPhone: patient?.phone || '',
      completionProof: t.completionProof || '',
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      completedByName: completer?.fullName || '',
      createdByName: creator?.fullName || '',
      createdAt: t.createdAt ? t.createdAt.toISOString() : '',
    };
  });
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasReceptionTaskPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض مهام الاستقبال' },
      { status: 403 }
    );
  }

  try {
    const tasks = await fetchHydratedTasks();
    return NextResponse.json({ tasks });
  } catch (error) {
    console.error('GET /api/appointments/tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة مهام الاستقبال' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasReceptionTaskPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة مهام استقبال' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    const category =
      typeof body?.category === 'string' && ALLOWED_CATEGORIES.has(body.category)
        ? body.category
        : 'GENERAL';
    const priority =
      typeof body?.priority === 'string' && ALLOWED_PRIORITIES.has(body.priority)
        ? body.priority
        : 'MEDIUM';
    const shift =
      typeof body?.shift === 'string' && ALLOWED_SHIFTS.has(body.shift)
        ? body.shift
        : 'ALL';
    const dueDateRaw =
      typeof body?.dueDate === 'string' ? body.dueDate.trim() : '';
    const dueDate = DATE_REGEX.test(dueDateRaw) ? dueDateRaw : todayYMD();
    const dueTimeRaw =
      typeof body?.dueTime === 'string' ? body.dueTime.trim() : '';
    const dueTime = TIME_REGEX.test(dueTimeRaw) ? dueTimeRaw : null;

    const assignedToIdRaw =
      typeof body?.assignedToId === 'string' ? body.assignedToId.trim() : '';
    const patientIdRaw =
      typeof body?.patientId === 'string' ? body.patientId.trim() : '';

    if (!title || title.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان واضح للمهمة' },
        { status: 400 }
      );
    }

    let validAssignedToId: string | null = null;
    if (assignedToIdRaw) {
      const [u] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, assignedToIdRaw))
        .limit(1);
      if (!u) {
        return NextResponse.json(
          { error: 'الموظف المحدد غير موجود' },
          { status: 400 }
        );
      }
      validAssignedToId = u.id;
    }

    let validPatientId: string | null = null;
    if (patientIdRaw) {
      const [p] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(eq(patients.id, patientIdRaw))
        .limit(1);
      if (!p) {
        return NextResponse.json(
          { error: 'المريض المحدد غير موجود' },
          { status: 400 }
        );
      }
      validPatientId = p.id;
    }

    const [created] = await db
      .insert(receptionTasks)
      .values({
        title: title.slice(0, 200),
        description: description ? description.slice(0, 1000) : null,
        category,
        priority,
        status: 'PENDING',
        shift,
        dueDate,
        dueTime,
        assignedToId: validAssignedToId,
        patientId: validPatientId,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE',
      entity: 'reception_tasks',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/appointments/tasks');
    const tasks = await fetchHydratedTasks();

    return NextResponse.json({ success: true, task: created, tasks }, { status: 201 });
  } catch (error) {
    console.error('POST /api/appointments/tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ المهمة الجديدة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasReceptionTaskPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل مهام الاستقبال' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json(
        { error: 'معرف المهمة مطلوب للتحديث' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(receptionTasks)
      .where(eq(receptionTasks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المهمة غير موجودة' },
        { status: 404 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (typeof body?.title === 'string') {
      const trimmed = body.title.trim();
      if (trimmed.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال عنوان واضح للمهمة' },
          { status: 400 }
        );
      }
      updatePayload.title = trimmed.slice(0, 200);
    }

    if (body?.description !== undefined) {
      const desc =
        typeof body.description === 'string' ? body.description.trim() : '';
      updatePayload.description = desc ? desc.slice(0, 1000) : null;
    }

    if (typeof body?.category === 'string' && ALLOWED_CATEGORIES.has(body.category)) {
      updatePayload.category = body.category;
    }

    if (typeof body?.priority === 'string' && ALLOWED_PRIORITIES.has(body.priority)) {
      updatePayload.priority = body.priority;
    }

    if (typeof body?.shift === 'string' && ALLOWED_SHIFTS.has(body.shift)) {
      updatePayload.shift = body.shift;
    }

    if (typeof body?.dueDate === 'string' && DATE_REGEX.test(body.dueDate.trim())) {
      updatePayload.dueDate = body.dueDate.trim();
    }

    if (body?.dueTime !== undefined) {
      const dueTimeRaw =
        typeof body.dueTime === 'string' ? body.dueTime.trim() : '';
      updatePayload.dueTime = TIME_REGEX.test(dueTimeRaw) ? dueTimeRaw : null;
    }

    if (body?.assignedToId !== undefined) {
      const assignedToIdRaw =
        typeof body.assignedToId === 'string' ? body.assignedToId.trim() : '';
      if (!assignedToIdRaw) {
        updatePayload.assignedToId = null;
      } else {
        const [u] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, assignedToIdRaw))
          .limit(1);
        if (!u) {
          return NextResponse.json(
            { error: 'الموظف المحدد غير موجود' },
            { status: 400 }
          );
        }
        updatePayload.assignedToId = u.id;
      }
    }

    if (body?.patientId !== undefined) {
      const patientIdRaw =
        typeof body.patientId === 'string' ? body.patientId.trim() : '';
      if (!patientIdRaw) {
        updatePayload.patientId = null;
      } else {
        const [p] = await db
          .select({ id: patients.id })
          .from(patients)
          .where(eq(patients.id, patientIdRaw))
          .limit(1);
        if (!p) {
          return NextResponse.json(
            { error: 'المريض المحدد غير موجود' },
            { status: 400 }
          );
        }
        updatePayload.patientId = p.id;
      }
    }

    if (typeof body?.status === 'string' && ALLOWED_STATUSES.has(body.status)) {
      updatePayload.status = body.status;
      if (body.status === 'COMPLETED') {
        const proof =
          typeof body?.completionProof === 'string'
            ? body.completionProof.trim()
            : '';
        updatePayload.completionProof = proof
          ? proof.slice(0, 500)
          : existing.completionProof || 'تم التنفيذ';
        updatePayload.completedAt = new Date();
        updatePayload.completedById = auth.dbUser.id;
      } else {
        updatePayload.completedAt = null;
        updatePayload.completedById = null;
        if (body.status === 'PENDING' || body.status === 'IN_PROGRESS') {
          updatePayload.completionProof = null;
        }
      }
    } else if (typeof body?.completionProof === 'string') {
      updatePayload.completionProof = body.completionProof.trim().slice(0, 500) || null;
    }

    const [updated] = await db
      .update(receptionTasks)
      .set(updatePayload)
      .where(eq(receptionTasks.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE',
      entity: 'reception_tasks',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/appointments/tasks');
    const tasks = await fetchHydratedTasks();

    return NextResponse.json({ success: true, task: updated, tasks });
  } catch (error) {
    console.error('PATCH /api/appointments/tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث المهمة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!hasReceptionTaskPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف مهام الاستقبال' },
      { status: 403 }
    );
  }

  try {
    const url = new URL(req.url);
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json(
        { error: 'معرف المهمة مطلوب للحذف' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(receptionTasks)
      .where(eq(receptionTasks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المهمة غير موجودة' },
        { status: 404 }
      );
    }

    await db.delete(receptionTasks).where(eq(receptionTasks.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'reception_tasks',
      entityId: id,
      snapshot: existing,
      reason: 'حذف مهمة من قائمة مهام الاستقبال',
    });

    revalidatePath('/dashboard/appointments/tasks');
    const tasks = await fetchHydratedTasks();

    return NextResponse.json({ success: true, tasks });
  } catch (error) {
    console.error('DELETE /api/appointments/tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف المهمة' },
      { status: 500 }
    );
  }
}
