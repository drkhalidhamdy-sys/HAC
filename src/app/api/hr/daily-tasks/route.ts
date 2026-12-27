import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { departments, hrDailyTasks, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  ALLOWED_HR_TASK_PRIORITIES,
  ALLOWED_HR_TASK_STATUSES,
  ALLOWED_HR_TASK_TARGETS,
  checkHrDailyTasksPermission,
  todayYmd,
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from '@/lib/hr-daily-tasks';
import { loadHrDailyTasksPayload } from '@/lib/hr-daily-tasks-server';
import { getCurrentYearMonth, sanitizePointsValue } from '@/lib/hr-points';
import {
  awardManagerConfirmationPointsIfEligible,
  removePointTransactionByKey,
  syncPointTransaction,
} from '@/lib/hr-points-server';
import { logAudit, logDeletion } from '@/lib/security';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}$/;

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrDailyTasksPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض المهام اليومية في الموارد البشرية' },
      { status: 403 }
    );
  }

  try {
    const payload = await loadHrDailyTasksPayload();
    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/hr/daily-tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل المهام اليومية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrDailyTasksPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تكليف مهام يومية جديدة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    const targetType: HrTaskTargetType =
      typeof body?.targetType === 'string' &&
      ALLOWED_HR_TASK_TARGETS.has(body.targetType as HrTaskTargetType)
        ? (body.targetType as HrTaskTargetType)
        : 'EMPLOYEE';
    const priority: HrTaskPriority =
      typeof body?.priority === 'string' &&
      ALLOWED_HR_TASK_PRIORITIES.has(body.priority as HrTaskPriority)
        ? (body.priority as HrTaskPriority)
        : 'MEDIUM';
    const taskDateRaw =
      typeof body?.taskDate === 'string' ? body.taskDate.trim() : '';
    const taskDate = DATE_REGEX.test(taskDateRaw) ? taskDateRaw : todayYmd();
    const dueTimeRaw =
      typeof body?.dueTime === 'string' ? body.dueTime.trim() : '';
    const dueTime = TIME_REGEX.test(dueTimeRaw) ? dueTimeRaw : null;
    const points = sanitizePointsValue(body?.points, 0);
    const directManagerIdRaw =
      typeof body?.directManagerId === 'string'
        ? body.directManagerId.trim()
        : '';

    if (!title || title.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان واضح للمهمة اليومية' },
        { status: 400 }
      );
    }

    if (!directManagerIdRaw) {
      return NextResponse.json(
        {
          error:
            'اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)',
        },
        { status: 400 }
      );
    }

    const [managerRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, directManagerIdRaw))
      .limit(1);

    if (!managerRow) {
      return NextResponse.json(
        { error: 'المدير المباشر المحدد غير موجود' },
        { status: 400 }
      );
    }

    let validAssignedToId: string | null = null;
    let validDepartmentId: string | null = null;
    let validDepartmentName: string | null = null;

    if (targetType === 'EMPLOYEE') {
      const assignedToIdRaw =
        typeof body?.assignedToId === 'string' ? body.assignedToId.trim() : '';
      if (!assignedToIdRaw) {
        return NextResponse.json(
          { error: 'يرجى اختيار الموظف المكلف بالمهمة' },
          { status: 400 }
        );
      }
      const [emp] = await db
        .select({ id: users.id, department: users.department })
        .from(users)
        .where(eq(users.id, assignedToIdRaw))
        .limit(1);
      if (!emp) {
        return NextResponse.json(
          { error: 'الموظف المحدد غير موجود' },
          { status: 400 }
        );
      }
      validAssignedToId = emp.id;
      validDepartmentName = emp.department || null;

      const explicitDeptId =
        typeof body?.departmentId === 'string' ? body.departmentId.trim() : '';

      if (explicitDeptId) {
        const [deptRow] = await db
          .select({ id: departments.id, name: departments.name })
          .from(departments)
          .where(eq(departments.id, explicitDeptId))
          .limit(1);
        if (!deptRow) {
          return NextResponse.json(
            { error: 'القسم المحدد غير موجود' },
            { status: 400 }
          );
        }
        validDepartmentId = deptRow.id;
        validDepartmentName = deptRow.name;
      } else if (emp.department) {
        const [deptRow] = await db
          .select({ id: departments.id, name: departments.name })
          .from(departments)
          .where(eq(departments.name, emp.department))
          .limit(1);
        if (deptRow) {
          validDepartmentId = deptRow.id;
          validDepartmentName = deptRow.name;
        }
      }
    } else {
      const departmentIdRaw =
        typeof body?.departmentId === 'string' ? body.departmentId.trim() : '';
      if (!departmentIdRaw) {
        return NextResponse.json(
          { error: 'يرجى اختيار القسم المكلف بالمهمة' },
          { status: 400 }
        );
      }
      const [deptRow] = await db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(eq(departments.id, departmentIdRaw))
        .limit(1);
      if (!deptRow) {
        return NextResponse.json(
          { error: 'القسم المحدد غير موجود' },
          { status: 400 }
        );
      }
      validDepartmentId = deptRow.id;
      validDepartmentName = deptRow.name;
    }

    const [created] = await db
      .insert(hrDailyTasks)
      .values({
        title: title.slice(0, 200),
        description: description ? description.slice(0, 1200) : null,
        targetType,
        assignedToId: validAssignedToId,
        directManagerId: managerRow.id,
        departmentId: validDepartmentId,
        departmentName: validDepartmentName,
        priority,
        status: 'PENDING',
        taskKind: 'STANDARD',
        points,
        taskDate,
        dueTime,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE',
      entity: 'hr_daily_tasks',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/hr/daily-tasks');
    revalidatePath('/dashboard/management/tasks');
    revalidatePath('/dashboard/workspace/my-tasks');
    revalidatePath('/dashboard/workspace');

    const payload = await loadHrDailyTasksPayload();
    return NextResponse.json(
      { success: true, task: created, ...payload },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/hr/daily-tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ المهمة اليومية الجديدة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrDailyTasksPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل المهام اليومية' },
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
      .from(hrDailyTasks)
      .where(eq(hrDailyTasks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المهمة المطلوبة غير موجودة' },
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
      updatePayload.description = desc ? desc.slice(0, 1200) : null;
    }

    if (body?.directManagerId !== undefined && existing.taskKind !== 'MANAGER_CONFIRMATION') {
      const managerIdRaw =
        typeof body.directManagerId === 'string'
          ? body.directManagerId.trim()
          : '';
      if (!managerIdRaw) {
        return NextResponse.json(
          {
            error:
              'اختيار المدير المباشر إجباري (يمكن اختيار أي مستخدم من أي قسم)',
          },
          { status: 400 }
        );
      }
      const [managerRow] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, managerIdRaw))
        .limit(1);
      if (!managerRow) {
        return NextResponse.json(
          { error: 'المدير المباشر المحدد غير موجود' },
          { status: 400 }
        );
      }
      updatePayload.directManagerId = managerRow.id;
    }

    if (
      typeof body?.priority === 'string' &&
      ALLOWED_HR_TASK_PRIORITIES.has(body.priority as HrTaskPriority)
    ) {
      updatePayload.priority = body.priority;
    }

    if (
      typeof body?.taskDate === 'string' &&
      DATE_REGEX.test(body.taskDate.trim())
    ) {
      updatePayload.taskDate = body.taskDate.trim();
    }

    if (body?.dueTime !== undefined) {
      const dueTimeRaw =
        typeof body.dueTime === 'string' ? body.dueTime.trim() : '';
      updatePayload.dueTime = TIME_REGEX.test(dueTimeRaw) ? dueTimeRaw : null;
    }

    if (body?.points !== undefined) {
      updatePayload.points = sanitizePointsValue(body.points, 0);
    }

    const nextTargetType: HrTaskTargetType =
      typeof body?.targetType === 'string' &&
      ALLOWED_HR_TASK_TARGETS.has(body.targetType as HrTaskTargetType)
        ? (body.targetType as HrTaskTargetType)
        : (existing.targetType as HrTaskTargetType);

    if (
      body?.targetType !== undefined ||
      body?.assignedToId !== undefined ||
      body?.departmentId !== undefined
    ) {
      updatePayload.targetType = nextTargetType;
      if (nextTargetType === 'EMPLOYEE') {
        const assignedToIdRaw =
          typeof body?.assignedToId === 'string'
            ? body.assignedToId.trim()
            : existing.assignedToId || '';
        if (!assignedToIdRaw) {
          return NextResponse.json(
            { error: 'يرجى اختيار الموظف المكلف بالمهمة' },
            { status: 400 }
          );
        }
        const [emp] = await db
          .select({ id: users.id, department: users.department })
          .from(users)
          .where(eq(users.id, assignedToIdRaw))
          .limit(1);
        if (!emp) {
          return NextResponse.json(
            { error: 'الموظف المحدد غير موجود' },
            { status: 400 }
          );
        }
        updatePayload.assignedToId = emp.id;
        updatePayload.departmentId = null;
        updatePayload.departmentName = emp.department || null;

        if (emp.department) {
          const [deptRow] = await db
            .select({ id: departments.id, name: departments.name })
            .from(departments)
            .where(eq(departments.name, emp.department))
            .limit(1);
          if (deptRow) {
            updatePayload.departmentId = deptRow.id;
            updatePayload.departmentName = deptRow.name;
          }
        }
      } else {
        const departmentIdRaw =
          typeof body?.departmentId === 'string'
            ? body.departmentId.trim()
            : existing.departmentId || '';
        if (!departmentIdRaw) {
          return NextResponse.json(
            { error: 'يرجى اختيار القسم المكلف بالمهمة' },
            { status: 400 }
          );
        }
        const [deptRow] = await db
          .select({ id: departments.id, name: departments.name })
          .from(departments)
          .where(eq(departments.id, departmentIdRaw))
          .limit(1);
        if (!deptRow) {
          return NextResponse.json(
            { error: 'القسم المحدد غير موجود' },
            { status: 400 }
          );
        }
        updatePayload.assignedToId = null;
        updatePayload.departmentId = deptRow.id;
        updatePayload.departmentName = deptRow.name;
      }
    }

    if (
      typeof body?.status === 'string' &&
      ALLOWED_HR_TASK_STATUSES.has(body.status as HrTaskStatus)
    ) {
      updatePayload.status = body.status;
      const now = new Date();
      if (body.status === 'COMPLETED') {
        updatePayload.completedAt = existing.completedAt || now;
        updatePayload.completedById = existing.completedById || auth.dbUser.id;
        updatePayload.confirmedAt = now;
        updatePayload.confirmedById = auth.dbUser.id;
      } else if (body.status === 'PENDING_MANAGER_CONFIRMATION') {
        updatePayload.completedAt = existing.completedAt || now;
        updatePayload.completedById = existing.completedById || auth.dbUser.id;
        updatePayload.confirmedAt = null;
        updatePayload.confirmedById = null;
      } else {
        updatePayload.completedAt = null;
        updatePayload.completedById = null;
        updatePayload.confirmedAt = null;
        updatePayload.confirmedById = null;
        updatePayload.completionProof = null;
      }
    }

    const [updated] = await db
      .update(hrDailyTasks)
      .set(updatePayload)
      .where(eq(hrDailyTasks.id, id))
      .returning();

    // If a STANDARD task was marked COMPLETED or reopened from HR/Management, keep linked confirmation tasks in sync
    if (existing.taskKind !== 'MANAGER_CONFIRMATION') {
      if (updated.status === 'COMPLETED') {
        await db
          .update(hrDailyTasks)
          .set({
            status: 'COMPLETED',
            completedAt: new Date(),
            completedById: auth.dbUser.id,
            confirmedAt: new Date(),
            confirmedById: auth.dbUser.id,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
              eq(hrDailyTasks.confirmationRefType, 'DAILY_TASK'),
              eq(hrDailyTasks.confirmationRefId, updated.id)
            )
          );
      } else if (updated.status === 'PENDING' || updated.status === 'CANCELLED') {
        await db
          .delete(hrDailyTasks)
          .where(
            and(
              eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
              eq(hrDailyTasks.confirmationRefType, 'DAILY_TASK'),
              eq(hrDailyTasks.confirmationRefId, updated.id)
            )
          );
      }
    }

    // Sync employee points ledger for this daily task (only when COMPLETED/confirmed)
    const taskPts = Number(updated.points || 0);
    const taskMonth =
      updated.taskDate && /^\d{4}-\d{2}/.test(updated.taskDate)
        ? updated.taskDate.slice(0, 7)
        : getCurrentYearMonth();

    if (
      updated.taskKind !== 'MANAGER_CONFIRMATION' &&
      updated.status === 'COMPLETED' &&
      taskPts > 0
    ) {
      const recipientId = updated.completedById || updated.assignedToId;
      if (recipientId) {
        await syncPointTransaction({
          employeeId: recipientId,
          sourceType: 'DAILY_TASK',
          sourceKey: `daily_task:${updated.id}`,
          title: `إنجاز مهمة يومية: ${updated.title}`,
          points: taskPts,
          month: taskMonth,
          notes: 'مؤكدة من المدير المباشر',
          createdById: auth.dbUser.id,
        });
      }
    } else if (updated.taskKind !== 'MANAGER_CONFIRMATION') {
      await removePointTransactionByKey(`daily_task:${updated.id}`);
    }

    // Sync Direct Manager confirmation points when confirmed/reopened via HR Daily Tasks
    if (updated.taskKind !== 'MANAGER_CONFIRMATION') {
      if (updated.status === 'COMPLETED') {
        const executedById = updated.completedById || updated.assignedToId;
        if (
          updated.directManagerId &&
          updated.directManagerId === auth.dbUser.id &&
          executedById !== auth.dbUser.id
        ) {
          let empName = '';
          if (executedById) {
            const [empRow] = await db
              .select({ fullName: users.fullName })
              .from(users)
              .where(eq(users.id, executedById))
              .limit(1);
            empName = empRow?.fullName || '';
          }
          await awardManagerConfirmationPointsIfEligible({
            sourceKey: `manager_confirm:daily_task:${updated.id}`,
            managerId: auth.dbUser.id,
            taskTitle: updated.title,
            employeeName: empName,
            month: taskMonth,
            createdById: auth.dbUser.id,
          });
        }
      } else {
        await removePointTransactionByKey(
          `manager_confirm:daily_task:${updated.id}`
        );
      }
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE',
      entity: 'hr_daily_tasks',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/hr/daily-tasks');
    revalidatePath('/dashboard/management/tasks');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');
    revalidatePath('/dashboard/workspace/my-tasks');
    revalidatePath('/dashboard/workspace');

    const payload = await loadHrDailyTasksPayload();
    return NextResponse.json({ success: true, task: updated, ...payload });
  } catch (error) {
    console.error('PATCH /api/hr/daily-tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث المهمة اليومية' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrDailyTasksPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف المهام اليومية' },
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
      .from(hrDailyTasks)
      .where(eq(hrDailyTasks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'المهمة غير موجودة' },
        { status: 404 }
      );
    }

    // Delete any linked auto-generated confirmation tasks as well
    await db
      .delete(hrDailyTasks)
      .where(
        and(
          eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
          eq(hrDailyTasks.confirmationRefType, 'DAILY_TASK'),
          eq(hrDailyTasks.confirmationRefId, id)
        )
      );

    await db.delete(hrDailyTasks).where(eq(hrDailyTasks.id, id));
    await removePointTransactionByKey(`daily_task:${id}`);
    await removePointTransactionByKey(`manager_confirm:daily_task:${id}`);

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'hr_daily_tasks',
      entityId: id,
      snapshot: existing,
      reason: 'حذف مهمة يومية خاصة من الموارد البشرية',
    });

    revalidatePath('/dashboard/hr/daily-tasks');
    revalidatePath('/dashboard/management/tasks');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');
    revalidatePath('/dashboard/workspace/my-tasks');
    revalidatePath('/dashboard/workspace');

    const payload = await loadHrDailyTasksPayload();
    return NextResponse.json({ success: true, ...payload });
  } catch (error) {
    console.error('DELETE /api/hr/daily-tasks error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف المهمة اليومية' },
      { status: 500 }
    );
  }
}
