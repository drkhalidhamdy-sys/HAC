import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  centerSettings,
  hrDailyTasks,
  hrPointTransactions,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  doesHrDailyTaskApplyToUser,
  todayYmd,
  type HrConfirmationRefType,
  type HrTaskKind,
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from '@/lib/hr-daily-tasks';
import { getCurrentYearMonth, roundPoints } from '@/lib/hr-points';
import {
  awardManagerConfirmationPointsIfEligible,
  loadHrPointsConfig,
  removePointTransactionByKey,
  syncPointTransaction,
} from '@/lib/hr-points-server';
import {
  DUTY_FREQUENCY_LABELS,
  doesJobApplyToUser,
  getDutyPeriodKey,
  sanitizeDutyCompletions,
  sanitizeJobDescriptions,
  sanitizePersonalTasks,
  type DutyApprovalStatus,
  type DutyFrequency,
  type DutyPriority,
  type PersonalTaskRecord,
} from '@/lib/job-duties';
import { logAudit } from '@/lib/security';

function extractUserWidgets(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function mapDutyPriorityToHrPriority(priority: DutyPriority): HrTaskPriority {
  if (priority === 'high') return 'HIGH';
  if (priority === 'medium') return 'MEDIUM';
  return 'LOW';
}

async function ensureManagerConfirmationTask(params: {
  directManagerId: string;
  refType: HrConfirmationRefType;
  refId: string;
  employeeId: string;
  employeeName: string;
  employeeDepartment?: string | null;
  originalTitle: string;
  originalMetaLabel?: string;
  priority: HrTaskPriority;
}) {
  const existingOpen = await db
    .select()
    .from(hrDailyTasks)
    .where(
      and(
        eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
        eq(hrDailyTasks.confirmationRefType, params.refType),
        eq(hrDailyTasks.confirmationRefId, params.refId),
        eq(hrDailyTasks.confirmationEmployeeId, params.employeeId),
        eq(hrDailyTasks.status, 'PENDING')
      )
    )
    .limit(1);

  if (existingOpen[0]) {
    return existingOpen[0];
  }

  const [managerRow] = await db
    .select({ id: users.id, fullName: users.fullName, department: users.department })
    .from(users)
    .where(eq(users.id, params.directManagerId))
    .limit(1);

  if (!managerRow) {
    return null;
  }

  const title = `تأكيد تنفيذ مهمة: ${params.originalTitle} — بواسطة ${params.employeeName}`.slice(
    0,
    200
  );
  const deptPart = params.employeeDepartment
    ? ` (${params.employeeDepartment})`
    : '';
  const metaPart = params.originalMetaLabel
    ? ` (${params.originalMetaLabel})`
    : '';
  const description = `قام الموظف ${params.employeeName}${deptPart} بتنفيذ المهمة «${params.originalTitle}»${metaPart} وهو في انتظار تأكيدك كمدير مباشر.`;

  const [created] = await db
    .insert(hrDailyTasks)
    .values({
      title,
      description,
      targetType: 'EMPLOYEE',
      assignedToId: managerRow.id,
      directManagerId: null,
      departmentId: null,
      departmentName: managerRow.department || null,
      priority: params.priority,
      status: 'PENDING',
      taskKind: 'MANAGER_CONFIRMATION',
      confirmationRefType: params.refType,
      confirmationRefId: params.refId,
      confirmationEmployeeId: params.employeeId,
      points: 0,
      taskDate: todayYmd(),
      dueTime: null,
      createdById: params.employeeId,
    })
    .returning();

  return created;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const currentMonth = getCurrentYearMonth();
    const [settingsRows, allDailyTaskRows, userRows, pointsConfig, myTxRows] =
      await Promise.all([
        db
          .select({ printTemplates: centerSettings.printTemplates })
          .from(centerSettings)
          .where(eq(centerSettings.id, 'default'))
          .limit(1),
        db.select().from(hrDailyTasks).orderBy(desc(hrDailyTasks.createdAt)),
        db.select({ id: users.id, fullName: users.fullName }).from(users),
        loadHrPointsConfig(),
        db
          .select()
          .from(hrPointTransactions)
          .where(
            and(
              eq(hrPointTransactions.employeeId, auth.dbUser.id),
              eq(hrPointTransactions.month, currentMonth)
            )
          ),
      ]);

    const settingsRow = settingsRows[0];
    const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));

    const templates =
      settingsRow?.printTemplates &&
      typeof settingsRow.printTemplates === 'object' &&
      !Array.isArray(settingsRow.printTemplates)
        ? (settingsRow.printTemplates as Record<string, unknown>)
        : {};

    const allJobs = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const myJobs = allJobs.filter((job) => doesJobApplyToUser(job, auth.dbUser));

    const widgets = extractUserWidgets(auth.dbUser.dashboardWidgets);
    const completions = sanitizeDutyCompletions(widgets.jobDutyCompletions);
    const personalTasks = sanitizePersonalTasks(widgets.personalTasks);
    const now = new Date();

    const assignedDuties = myJobs.flatMap((job) =>
      job.duties.map((duty) => {
        const periodKey = getDutyPeriodKey(job.id, duty.id, duty.frequency, now);
        const state = completions[periodKey];
        const approvalStatus: DutyApprovalStatus =
          state?.approvalStatus ||
          (state?.done ? 'CONFIRMED' : 'PENDING_EXECUTION');
        const directManagerId = job.directManagerId || state?.directManagerId || '';
        const directManagerName = directManagerId
          ? userMap.get(directManagerId) || ''
          : '';
        return {
          periodKey,
          jobId: job.id,
          departmentName: job.departmentName,
          jobTitle: job.jobTitle,
          dutyId: duty.id,
          title: duty.title,
          details: duty.details,
          frequency: duty.frequency,
          priority: duty.priority,
          points: Number(duty.points || 0),
          done: approvalStatus === 'CONFIRMED',
          approvalStatus,
          directManagerId,
          directManagerName,
          executedAt: state?.executedAt || state?.completedAt || null,
          confirmedAt: state?.confirmedAt || null,
          confirmedByName:
            state?.confirmedByName ||
            (state?.confirmedById ? userMap.get(state.confirmedById) || '' : ''),
          completedAt: state?.completedAt || null,
        };
      })
    );

    const myRelevantDailyTasks = allDailyTaskRows
      .filter(
        (t) =>
          t.status !== 'CANCELLED' &&
          doesHrDailyTaskApplyToUser(t, {
            id: auth.dbUser.id,
            department: auth.dbUser.department,
          })
      )
      .map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description || '',
        targetType: (t.targetType === 'DEPARTMENT'
          ? 'DEPARTMENT'
          : 'EMPLOYEE') as HrTaskTargetType,
        departmentName: t.departmentName || '',
        priority: t.priority as HrTaskPriority,
        status: t.status as HrTaskStatus,
        taskKind: (t.taskKind === 'MANAGER_CONFIRMATION'
          ? 'MANAGER_CONFIRMATION'
          : 'STANDARD') as HrTaskKind,
        directManagerId: t.directManagerId || '',
        directManagerName: t.directManagerId
          ? userMap.get(t.directManagerId) || ''
          : '',
        confirmationRefType: (t.confirmationRefType === 'DAILY_TASK' ||
        t.confirmationRefType === 'JOB_DUTY'
          ? t.confirmationRefType
          : null) as HrConfirmationRefType | null,
        confirmationRefId: t.confirmationRefId || '',
        confirmationEmployeeId: t.confirmationEmployeeId || '',
        confirmationEmployeeName: t.confirmationEmployeeId
          ? userMap.get(t.confirmationEmployeeId) || ''
          : '',
        points:
          t.taskKind === 'MANAGER_CONFIRMATION'
            ? pointsConfig.enabled
              ? pointsConfig.managerConfirmationPoints
              : 0
            : Number(t.points || 0),
        taskDate: t.taskDate,
        dueTime: t.dueTime || '',
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        completedByName: t.completedById
          ? userMap.get(t.completedById) || ''
          : '',
        confirmedAt: t.confirmedAt ? t.confirmedAt.toISOString() : null,
        confirmedByName: t.confirmedById
          ? userMap.get(t.confirmedById) || ''
          : '',
        createdByName: t.createdById ? userMap.get(t.createdById) || '' : '',
      }));

    const managerConfirmationTasks = myRelevantDailyTasks.filter(
      (t) => t.taskKind === 'MANAGER_CONFIRMATION'
    );
    const assignedSpecialTasks = myRelevantDailyTasks.filter(
      (t) => t.taskKind !== 'MANAGER_CONFIRMATION'
    );

    let myTotalPoints = 0;
    let myTaskPoints = 0;
    let myInvoicePoints = 0;
    let myAppointmentPoints = 0;
    let myManagerConfirmationPoints = 0;
    for (const tx of myTxRows) {
      const p = Number(tx.points || 0);
      myTotalPoints = roundPoints(myTotalPoints + p);
      if (tx.sourceType === 'INVOICE' || tx.sourceType === 'INVOICE_REFUND') {
        myInvoicePoints = roundPoints(myInvoicePoints + p);
      } else if (
        tx.sourceType === 'JOB_DUTY' ||
        tx.sourceType === 'DAILY_TASK'
      ) {
        myTaskPoints = roundPoints(myTaskPoints + p);
      } else if (tx.sourceType === 'APPOINTMENT') {
        myAppointmentPoints = roundPoints(myAppointmentPoints + p);
      } else if (tx.sourceType === 'MANAGER_CONFIRMATION') {
        myManagerConfirmationPoints = roundPoints(
          myManagerConfirmationPoints + p
        );
      }
    }

    return NextResponse.json({
      employee: {
        id: auth.dbUser.id,
        fullName: auth.dbUser.fullName,
        email: auth.dbUser.email,
        department: auth.dbUser.department || '',
        jobTitle: auth.dbUser.jobTitle || '',
        role: auth.dbUser.role,
      },
      jobDescriptions: myJobs,
      assignedDuties,
      assignedSpecialTasks,
      managerConfirmationTasks,
      personalTasks,
      myPointsSummary: {
        enabled: pointsConfig.enabled,
        month: currentMonth,
        pointValueEgp: pointsConfig.pointValueEgp,
        totalPoints: myTotalPoints,
        taskPoints: myTaskPoints,
        invoicePoints: myInvoicePoints,
        appointmentPoints: myAppointmentPoints,
        managerConfirmationPoints: myManagerConfirmationPoints,
        estimatedAmountEgp: Math.max(
          0,
          roundPoints(myTotalPoints * pointsConfig.pointValueEgp)
        ),
      },
    });
  } catch (error) {
    console.error('GET /api/workspace/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل المهام الوظيفية الخاصة بك' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const kind = String(body?.kind || 'job_duty');

    // =========================================================================
    // 1. HR DAILY TASK OR AUTO-GENERATED MANAGER CONFIRMATION TASK
    // =========================================================================
    if (kind === 'hr_daily_task') {
      const taskId = String(body?.taskId || '').trim();
      const done = Boolean(body?.done);
      if (!taskId) {
        return NextResponse.json({ error: 'معرف المهمة مطلوب' }, { status: 400 });
      }

      const [existing] = await db
        .select()
        .from(hrDailyTasks)
        .where(eq(hrDailyTasks.id, taskId))
        .limit(1);

      if (!existing) {
        return NextResponse.json({ error: 'المهمة غير موجودة' }, { status: 404 });
      }

      // --- 1A. Direct Manager confirming an employee's executed task ---
      if (existing.taskKind === 'MANAGER_CONFIRMATION') {
        if (existing.assignedToId !== auth.dbUser.id) {
          return NextResponse.json(
            { error: 'هذه المهمة مخصصة للمدير المباشر فقط لتأكيد التنفيذ' },
            { status: 403 }
          );
        }

        if (!done) {
          return NextResponse.json(
            { error: 'لا يمكن التراجع عن مهمة التأكيد من هنا' },
            { status: 400 }
          );
        }

        const now = new Date();
        const nowIso = now.toISOString();

        const [updatedConf] = await db
          .update(hrDailyTasks)
          .set({
            status: 'COMPLETED',
            completedAt: now,
            completedById: auth.dbUser.id,
            confirmedAt: now,
            confirmedById: auth.dbUser.id,
            updatedAt: now,
          })
          .where(eq(hrDailyTasks.id, taskId))
          .returning();

        // Resolve the original task that was waiting for manager confirmation
        let managerConfirmSourceKey = `manager_confirm:task:${updatedConf.id}`;
        let managerConfirmTitle = existing.title;
        let managerConfirmEmployeeName = '';
        let managerConfirmMonth = getCurrentYearMonth(now);

        if (
          existing.confirmationRefType === 'DAILY_TASK' &&
          existing.confirmationRefId
        ) {
          const [origTask] = await db
            .select()
            .from(hrDailyTasks)
            .where(eq(hrDailyTasks.id, existing.confirmationRefId))
            .limit(1);

          if (origTask) {
            const [confirmedOrig] = await db
              .update(hrDailyTasks)
              .set({
                status: 'COMPLETED',
                confirmedAt: now,
                confirmedById: auth.dbUser.id,
                completedAt: origTask.completedAt || now,
                completedById:
                  origTask.completedById ||
                  existing.confirmationEmployeeId ||
                  origTask.assignedToId,
                updatedAt: now,
              })
              .where(eq(hrDailyTasks.id, origTask.id))
              .returning();

            const recipientId =
              existing.confirmationEmployeeId ||
              confirmedOrig.completedById ||
              confirmedOrig.assignedToId;
            const taskPts = Number(confirmedOrig.points || 0);
            const month =
              confirmedOrig.taskDate && /^\d{4}-\d{2}/.test(confirmedOrig.taskDate)
                ? confirmedOrig.taskDate.slice(0, 7)
                : getCurrentYearMonth();

            managerConfirmSourceKey = `manager_confirm:daily_task:${confirmedOrig.id}`;
            managerConfirmTitle = confirmedOrig.title;
            managerConfirmMonth = month;

            if (recipientId) {
              const [empRow] = await db
                .select({ fullName: users.fullName })
                .from(users)
                .where(eq(users.id, recipientId))
                .limit(1);
              managerConfirmEmployeeName = empRow?.fullName || '';
            }

            if (recipientId && taskPts > 0) {
              await syncPointTransaction({
                employeeId: recipientId,
                sourceType: 'DAILY_TASK',
                sourceKey: `daily_task:${confirmedOrig.id}`,
                title: `إنجاز مهمة يومية: ${confirmedOrig.title}`,
                points: taskPts,
                month,
                notes: `مؤكدة بواسطة المدير المباشر: ${auth.dbUser.fullName}`,
                createdById: auth.dbUser.id,
              });
            }
          }
        } else if (
          existing.confirmationRefType === 'JOB_DUTY' &&
          existing.confirmationRefId &&
          existing.confirmationEmployeeId
        ) {
          const periodKey = existing.confirmationRefId;
          const [empUser] = await db
            .select()
            .from(users)
            .where(eq(users.id, existing.confirmationEmployeeId))
            .limit(1);

          if (empUser) {
            managerConfirmSourceKey = `manager_confirm:job_duty:${empUser.id}:${periodKey}`;
            managerConfirmEmployeeName = empUser.fullName;

            const empWidgets = extractUserWidgets(empUser.dashboardWidgets);
            const empCompletions = sanitizeDutyCompletions(
              empWidgets.jobDutyCompletions
            );
            const prevEntry = empCompletions[periodKey];
            empCompletions[periodKey] = {
              done: true,
              approvalStatus: 'CONFIRMED',
              proof: '',
              completedAt: prevEntry?.executedAt || prevEntry?.completedAt || nowIso,
              executedAt: prevEntry?.executedAt || prevEntry?.completedAt || nowIso,
              confirmedAt: nowIso,
              confirmedById: auth.dbUser.id,
              confirmedByName: auth.dbUser.fullName,
              directManagerId: auth.dbUser.id,
              confirmationTaskId: updatedConf.id,
            };

            await db
              .update(users)
              .set({
                dashboardWidgets: {
                  ...empWidgets,
                  jobDutyCompletions: empCompletions,
                },
                updatedAt: now,
              })
              .where(eq(users.id, empUser.id));

            // Award points for this job duty upon manager confirmation
            const parts = periodKey.split(':');
            const jobId = parts.length >= 3 ? parts[1] : '';
            const dutyId = parts.length >= 3 ? parts.slice(2).join(':') : '';
            if (jobId && dutyId) {
              const [settingsRow] = await db
                .select({ printTemplates: centerSettings.printTemplates })
                .from(centerSettings)
                .where(eq(centerSettings.id, 'default'))
                .limit(1);
              const templates =
                settingsRow?.printTemplates &&
                typeof settingsRow.printTemplates === 'object' &&
                !Array.isArray(settingsRow.printTemplates)
                  ? (settingsRow.printTemplates as Record<string, unknown>)
                  : {};
              const allJobs = sanitizeJobDescriptions(templates.hrJobDescriptions);
              const matchedJob = allJobs.find((j) => j.id === jobId);
              const matchedDuty = matchedJob?.duties.find((d) => d.id === dutyId);
              if (matchedDuty) {
                managerConfirmTitle = matchedDuty.title;
              }
              if (matchedDuty && Number(matchedDuty.points || 0) > 0) {
                await syncPointTransaction({
                  employeeId: empUser.id,
                  sourceType: 'JOB_DUTY',
                  sourceKey: `job_duty:${empUser.id}:${periodKey}`,
                  title: `إنجاز مهمة وظيفية: ${matchedDuty.title}`,
                  points: Number(matchedDuty.points),
                  month: getCurrentYearMonth(),
                  notes: `مؤكدة بواسطة المدير المباشر: ${auth.dbUser.fullName}`,
                  createdById: auth.dbUser.id,
                });
              }
            }
          }
        }

        // Award reward points to the Direct Manager for confirming task execution
        if (existing.confirmationEmployeeId !== auth.dbUser.id) {
          await awardManagerConfirmationPointsIfEligible({
            sourceKey: managerConfirmSourceKey,
            managerId: auth.dbUser.id,
            taskTitle: managerConfirmTitle,
            employeeName: managerConfirmEmployeeName,
            month: managerConfirmMonth,
            createdById: auth.dbUser.id,
          });
        }

        await logAudit({
          userId: auth.dbUser.id,
          action: 'UPDATE',
          entity: 'hr_daily_tasks',
          entityId: taskId,
          oldData: existing,
          newData: updatedConf,
        });

        revalidatePath('/dashboard/hr/daily-tasks');
        revalidatePath('/dashboard/management/tasks');
        revalidatePath('/dashboard/hr/incentives');
        revalidatePath('/dashboard/hr/performance');
        revalidatePath('/dashboard/workspace/my-tasks');
        revalidatePath('/dashboard/workspace');

        return NextResponse.json({
          success: true,
          status: 'COMPLETED',
          message: 'تم تأكيد تنفيذ المهمة بنجاح واعتمادها للموظف',
          task: {
            id: updatedConf.id,
            status: updatedConf.status,
            confirmedAt: updatedConf.confirmedAt?.toISOString() || null,
            confirmedByName: auth.dbUser.fullName,
          },
        });
      }

      // --- 1B. Standard HR Daily Task executed by assigned employee ---
      const isAllowed = doesHrDailyTaskApplyToUser(existing, {
        id: auth.dbUser.id,
        department: auth.dbUser.department,
      });

      if (!isAllowed) {
        return NextResponse.json(
          { error: 'لا يمكنك تعديل مهمة غير مسندة إليك أو إلى قسمك' },
          { status: 403 }
        );
      }

      if (done) {
        const now = new Date();
        const needsManagerConfirmation = Boolean(
          existing.directManagerId && existing.directManagerId !== auth.dbUser.id
        );

        if (needsManagerConfirmation && existing.directManagerId) {
          const [updated] = await db
            .update(hrDailyTasks)
            .set({
              status: 'PENDING_MANAGER_CONFIRMATION',
              completionProof: null,
              completedAt: now,
              completedById: auth.dbUser.id,
              confirmedAt: null,
              confirmedById: null,
              updatedAt: now,
            })
            .where(eq(hrDailyTasks.id, taskId))
            .returning();

          await ensureManagerConfirmationTask({
            directManagerId: existing.directManagerId,
            refType: 'DAILY_TASK',
            refId: updated.id,
            employeeId: auth.dbUser.id,
            employeeName: auth.dbUser.fullName,
            employeeDepartment: auth.dbUser.department,
            originalTitle: updated.title,
            originalMetaLabel: updated.taskDate,
            priority: (updated.priority as HrTaskPriority) || 'MEDIUM',
          });

          const [mgr] = await db
            .select({ fullName: users.fullName })
            .from(users)
            .where(eq(users.id, existing.directManagerId))
            .limit(1);

          await logAudit({
            userId: auth.dbUser.id,
            action: 'UPDATE',
            entity: 'hr_daily_tasks',
            entityId: taskId,
            oldData: existing,
            newData: updated,
          });

          revalidatePath('/dashboard/hr/daily-tasks');
          revalidatePath('/dashboard/management/tasks');
          revalidatePath('/dashboard/workspace/my-tasks');
          revalidatePath('/dashboard/workspace');

          return NextResponse.json({
            success: true,
            status: 'PENDING_MANAGER_CONFIRMATION',
            message: mgr?.fullName
              ? `تم تسجيل التنفيذ — في انتظار تأكيد المدير المباشر (${mgr.fullName})`
              : 'تم تسجيل التنفيذ — في انتظار تأكيد المدير المباشر',
            directManagerName: mgr?.fullName || '',
            task: {
              id: updated.id,
              status: updated.status,
              completedAt: updated.completedAt?.toISOString() || null,
              completedByName: auth.dbUser.fullName,
            },
          });
        }

        // Self-managed or legacy task without a direct manager -> complete immediately
        const [updated] = await db
          .update(hrDailyTasks)
          .set({
            status: 'COMPLETED',
            completionProof: null,
            completedAt: now,
            completedById: auth.dbUser.id,
            confirmedAt: now,
            confirmedById: auth.dbUser.id,
            updatedAt: now,
          })
          .where(eq(hrDailyTasks.id, taskId))
          .returning();

        const taskPts = Number(updated.points || 0);
        if (taskPts > 0) {
          const month =
            updated.taskDate && /^\d{4}-\d{2}/.test(updated.taskDate)
              ? updated.taskDate.slice(0, 7)
              : getCurrentYearMonth();
          await syncPointTransaction({
            employeeId: auth.dbUser.id,
            sourceType: 'DAILY_TASK',
            sourceKey: `daily_task:${updated.id}`,
            title: `إنجاز مهمة يومية: ${updated.title}`,
            points: taskPts,
            month,
            notes: null,
            createdById: auth.dbUser.id,
          });
        }

        await logAudit({
          userId: auth.dbUser.id,
          action: 'UPDATE',
          entity: 'hr_daily_tasks',
          entityId: taskId,
          oldData: existing,
          newData: updated,
        });

        revalidatePath('/dashboard/hr/daily-tasks');
        revalidatePath('/dashboard/management/tasks');
        revalidatePath('/dashboard/hr/incentives');
        revalidatePath('/dashboard/hr/performance');
        revalidatePath('/dashboard/workspace/my-tasks');
        revalidatePath('/dashboard/workspace');

        return NextResponse.json({
          success: true,
          status: 'COMPLETED',
          message: 'تم إتمام المهمة بنجاح',
          task: {
            id: updated.id,
            status: updated.status,
            completedAt: updated.completedAt?.toISOString() || null,
            completedByName: auth.dbUser.fullName,
          },
        });
      }

      // Undo execution (only while still pending manager confirmation or legacy self-completed)
      if (
        existing.status === 'COMPLETED' &&
        existing.directManagerId &&
        existing.directManagerId !== auth.dbUser.id
      ) {
        return NextResponse.json(
          { error: 'تم تأكيد هذه المهمة من المدير المباشر ولا يمكن التراجع عنها' },
          { status: 403 }
        );
      }

      const [updated] = await db
        .update(hrDailyTasks)
        .set({
          status: 'PENDING',
          completionProof: null,
          completedAt: null,
          completedById: null,
          confirmedAt: null,
          confirmedById: null,
          updatedAt: new Date(),
        })
        .where(eq(hrDailyTasks.id, taskId))
        .returning();

      await db
        .delete(hrDailyTasks)
        .where(
          and(
            eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
            eq(hrDailyTasks.confirmationRefType, 'DAILY_TASK'),
            eq(hrDailyTasks.confirmationRefId, updated.id),
            eq(hrDailyTasks.status, 'PENDING')
          )
        );
      await removePointTransactionByKey(`daily_task:${updated.id}`);

      await logAudit({
        userId: auth.dbUser.id,
        action: 'UPDATE',
        entity: 'hr_daily_tasks',
        entityId: taskId,
        oldData: existing,
        newData: updated,
      });

      revalidatePath('/dashboard/hr/daily-tasks');
      revalidatePath('/dashboard/management/tasks');
      revalidatePath('/dashboard/workspace/my-tasks');
      revalidatePath('/dashboard/workspace');

      return NextResponse.json({
        success: true,
        status: 'PENDING',
        message: 'تم التراجع عن تنفيذ المهمة',
        task: {
          id: updated.id,
          status: updated.status,
          completedAt: null,
          completedByName: '',
        },
      });
    }

    const widgets = extractUserWidgets(auth.dbUser.dashboardWidgets);

    // =========================================================================
    // 2. PERSONAL TASK IN "مساحتي" — NO MANAGER CONFIRMATION, NO PROOF REQUIRED
    // =========================================================================
    if (kind === 'personal_task') {
      const taskId = String(body?.taskId || '').trim();
      const done = Boolean(body?.done);
      if (!taskId) {
        return NextResponse.json({ error: 'معرف المهمة مطلوب' }, { status: 400 });
      }
      const prevTasks = sanitizePersonalTasks(widgets.personalTasks);
      const nextTasks = prevTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              done,
              proof: '',
              completedAt: done ? new Date().toISOString() : undefined,
            }
          : t
      );

      await db
        .update(users)
        .set({
          dashboardWidgets: { ...widgets, personalTasks: nextTasks },
          updatedAt: new Date(),
        })
        .where(eq(users.id, auth.dbUser.id));

      revalidatePath('/dashboard/workspace');
      revalidatePath('/dashboard/workspace/my-tasks');
      return NextResponse.json({
        success: true,
        status: done ? 'COMPLETED' : 'PENDING',
        message: done ? 'تم إتمام المهمة الشخصية بنجاح' : 'تمت إعادة فتح المهمة الشخصية',
        personalTasks: nextTasks,
      });
    }

    // =========================================================================
    // 3. RECURRING JOB DUTY (HR JOB DESCRIPTION) — REQUIRES DIRECT MANAGER CONFIRMATION
    // =========================================================================
    const jobId = String(body?.jobId || '').trim();
    const dutyId = String(body?.dutyId || '').trim();
    const frequency = (body?.frequency || 'daily') as DutyFrequency;
    const done = Boolean(body?.done);

    if (!jobId || !dutyId) {
      return NextResponse.json(
        { error: 'بيانات المهمة الوظيفية مطلوبة' },
        { status: 400 }
      );
    }

    const [settingsRow] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      settingsRow?.printTemplates &&
      typeof settingsRow.printTemplates === 'object' &&
      !Array.isArray(settingsRow.printTemplates)
        ? (settingsRow.printTemplates as Record<string, unknown>)
        : {};
    const allJobs = sanitizeJobDescriptions(templates.hrJobDescriptions);
    const matchedJob = allJobs.find(
      (j) => j.id === jobId && doesJobApplyToUser(j, auth.dbUser)
    );
    const matchedDuty = matchedJob?.duties.find((d) => d.id === dutyId);

    if (!matchedJob || !matchedDuty) {
      return NextResponse.json(
        { error: 'المهمة الوظيفية غير موجودة أو غير مسندة إليك' },
        { status: 403 }
      );
    }

    const periodKey =
      typeof body?.periodKey === 'string' && body.periodKey.trim()
        ? body.periodKey.trim()
        : getDutyPeriodKey(jobId, dutyId, matchedDuty.frequency || frequency);

    const prevCompletions = sanitizeDutyCompletions(widgets.jobDutyCompletions);
    const nextCompletions = { ...prevCompletions };
    const dutySourceKey = `job_duty:${auth.dbUser.id}:${periodKey}`;
    const nowIso = new Date().toISOString();

    if (done) {
      const directManagerId = matchedJob.directManagerId || '';
      const needsManagerConfirmation = Boolean(
        directManagerId && directManagerId !== auth.dbUser.id
      );

      if (needsManagerConfirmation) {
        const confTask = await ensureManagerConfirmationTask({
          directManagerId,
          refType: 'JOB_DUTY',
          refId: periodKey,
          employeeId: auth.dbUser.id,
          employeeName: auth.dbUser.fullName,
          employeeDepartment: auth.dbUser.department || matchedJob.departmentName,
          originalTitle: matchedDuty.title,
          originalMetaLabel: `${matchedJob.jobTitle} · ${DUTY_FREQUENCY_LABELS[matchedDuty.frequency]}`,
          priority: mapDutyPriorityToHrPriority(matchedDuty.priority),
        });

        nextCompletions[periodKey] = {
          done: false,
          approvalStatus: 'PENDING_MANAGER_CONFIRMATION',
          proof: '',
          completedAt: nowIso,
          executedAt: nowIso,
          directManagerId,
          confirmationTaskId: confTask?.id,
        };

        await db
          .update(users)
          .set({
            dashboardWidgets: {
              ...widgets,
              jobDutyCompletions: nextCompletions,
            },
            updatedAt: new Date(),
          })
          .where(eq(users.id, auth.dbUser.id));

        const [mgr] = await db
          .select({ fullName: users.fullName })
          .from(users)
          .where(eq(users.id, directManagerId))
          .limit(1);

        revalidatePath('/dashboard/workspace');
        revalidatePath('/dashboard/workspace/my-tasks');
        revalidatePath('/dashboard/hr/daily-tasks');

        return NextResponse.json({
          success: true,
          status: 'PENDING_MANAGER_CONFIRMATION',
          message: mgr?.fullName
            ? `تم تسجيل التنفيذ — في انتظار تأكيد المدير المباشر (${mgr.fullName})`
            : 'تم تسجيل التنفيذ — في انتظار تأكيد المدير المباشر',
          directManagerName: mgr?.fullName || '',
          periodKey,
          entry: nextCompletions[periodKey],
        });
      }

      // Self-managed or legacy duty without direct manager -> confirm immediately
      nextCompletions[periodKey] = {
        done: true,
        approvalStatus: 'CONFIRMED',
        proof: '',
        completedAt: nowIso,
        executedAt: nowIso,
        confirmedAt: nowIso,
        confirmedById: auth.dbUser.id,
        confirmedByName: auth.dbUser.fullName,
        directManagerId: directManagerId || undefined,
      };

      await db
        .update(users)
        .set({
          dashboardWidgets: {
            ...widgets,
            jobDutyCompletions: nextCompletions,
          },
          updatedAt: new Date(),
        })
        .where(eq(users.id, auth.dbUser.id));

      if (Number(matchedDuty.points || 0) > 0) {
        await syncPointTransaction({
          employeeId: auth.dbUser.id,
          sourceType: 'JOB_DUTY',
          sourceKey: dutySourceKey,
          title: `إنجاز مهمة وظيفية: ${matchedDuty.title}`,
          points: Number(matchedDuty.points),
          month: getCurrentYearMonth(),
          notes: null,
          createdById: auth.dbUser.id,
        });
      }

      revalidatePath('/dashboard/workspace');
      revalidatePath('/dashboard/workspace/my-tasks');
      revalidatePath('/dashboard/hr/incentives');
      revalidatePath('/dashboard/hr/performance');

      return NextResponse.json({
        success: true,
        status: 'CONFIRMED',
        message: 'تم إتمام المهمة الوظيفية بنجاح',
        periodKey,
        entry: nextCompletions[periodKey],
      });
    }

    // Undo duty execution (block undo if already confirmed by direct manager)
    const prevEntry = prevCompletions[periodKey];
    if (
      prevEntry?.approvalStatus === 'CONFIRMED' &&
      matchedJob.directManagerId &&
      matchedJob.directManagerId !== auth.dbUser.id
    ) {
      return NextResponse.json(
        { error: 'تم تأكيد هذه المهمة من المدير المباشر ولا يمكن التراجع عنها' },
        { status: 403 }
      );
    }

    delete nextCompletions[periodKey];

    await db
      .update(users)
      .set({
        dashboardWidgets: {
          ...widgets,
          jobDutyCompletions: nextCompletions,
        },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    await db
      .delete(hrDailyTasks)
      .where(
        and(
          eq(hrDailyTasks.taskKind, 'MANAGER_CONFIRMATION'),
          eq(hrDailyTasks.confirmationRefType, 'JOB_DUTY'),
          eq(hrDailyTasks.confirmationRefId, periodKey),
          eq(hrDailyTasks.confirmationEmployeeId, auth.dbUser.id),
          eq(hrDailyTasks.status, 'PENDING')
        )
      );

    await removePointTransactionByKey(dutySourceKey);

    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');
    revalidatePath('/dashboard/hr/daily-tasks');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({
      success: true,
      status: 'PENDING_EXECUTION',
      message: 'تم التراجع عن تنفيذ المهمة',
      periodKey,
      entry: null,
    });
  } catch (error) {
    console.error('PATCH /api/workspace/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث حالة تنفيذ المهمة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const title = String(body?.title || '').trim();
    const priorityRaw = String(body?.priority || 'عادي');
    const priority: PersonalTaskRecord['priority'] =
      priorityRaw === 'عاجل' || priorityRaw === 'متوسط' ? priorityRaw : 'عادي';

    if (!title) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان المهمة' },
        { status: 400 }
      );
    }

    const widgets = extractUserWidgets(auth.dbUser.dashboardWidgets);
    const prevTasks = sanitizePersonalTasks(widgets.personalTasks);
    const created: PersonalTaskRecord = {
      id: crypto.randomUUID(),
      title,
      priority,
      done: false,
      proof: '',
      createdAt: new Date().toISOString(),
    };

    const nextTasks = [created, ...prevTasks].slice(0, 100);
    await db
      .update(users)
      .set({
        dashboardWidgets: { ...widgets, personalTasks: nextTasks },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');

    return NextResponse.json({
      success: true,
      task: created,
      personalTasks: nextTasks,
    });
  } catch (error) {
    console.error('POST /api/workspace/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر إضافة المهمة الشخصية' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const taskId = (searchParams.get('taskId') || '').trim();
    if (!taskId) {
      return NextResponse.json({ error: 'معرف المهمة مطلوب' }, { status: 400 });
    }

    const widgets = extractUserWidgets(auth.dbUser.dashboardWidgets);
    const nextTasks = sanitizePersonalTasks(widgets.personalTasks).filter(
      (t) => t.id !== taskId
    );

    await db
      .update(users)
      .set({
        dashboardWidgets: { ...widgets, personalTasks: nextTasks },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.dbUser.id));

    revalidatePath('/dashboard/workspace');
    revalidatePath('/dashboard/workspace/my-tasks');

    return NextResponse.json({ success: true, personalTasks: nextTasks });
  } catch (error) {
    console.error('DELETE /api/workspace/job-duties error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف المهمة' },
      { status: 500 }
    );
  }
}
