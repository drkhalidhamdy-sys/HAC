import { asc, desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments, hrDailyTasks, users } from '@/db/schema.ts';
import { DEFAULT_HR_DEPARTMENTS } from '@/lib/hr-schedules';
import {
  ALLOWED_HR_TASK_PRIORITIES,
  ALLOWED_HR_TASK_STATUSES,
  ALLOWED_HR_TASK_TARGETS,
  type HrConfirmationRefType,
  type HrDailyTaskDepartment,
  type HrDailyTaskEmployee,
  type HrDailyTaskRecord,
  type HrTaskKind,
  type HrTaskPriority,
  type HrTaskStatus,
  type HrTaskTargetType,
} from '@/lib/hr-daily-tasks';

export async function loadHrDailyTasksPayload(): Promise<{
  tasks: HrDailyTaskRecord[];
  departments: HrDailyTaskDepartment[];
  employees: HrDailyTaskEmployee[];
}> {
  let deptRows = await db
    .select()
    .from(departments)
    .orderBy(asc(departments.createdAt), asc(departments.name));

  if (deptRows.length === 0) {
    deptRows = await db
      .insert(departments)
      .values(DEFAULT_HR_DEPARTMENTS)
      .returning();
  }

  const [taskRows, allUsers] = await Promise.all([
    db.select().from(hrDailyTasks).orderBy(desc(hrDailyTasks.createdAt)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        jobTitle: users.jobTitle,
        department: users.department,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(asc(users.fullName)),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const deptMap = new Map(deptRows.map((d) => [d.id, d]));

  const tasks: HrDailyTaskRecord[] = taskRows.map((t) => {
    const assignee = t.assignedToId ? userMap.get(t.assignedToId) : null;
    const directManager = t.directManagerId
      ? userMap.get(t.directManagerId)
      : null;
    const dept = t.departmentId ? deptMap.get(t.departmentId) : null;
    const creator = t.createdById ? userMap.get(t.createdById) : null;
    const completer = t.completedById ? userMap.get(t.completedById) : null;
    const confirmer = t.confirmedById ? userMap.get(t.confirmedById) : null;
    const confirmationEmployee = t.confirmationEmployeeId
      ? userMap.get(t.confirmationEmployeeId)
      : null;

    const targetType: HrTaskTargetType = ALLOWED_HR_TASK_TARGETS.has(
      t.targetType as HrTaskTargetType
    )
      ? (t.targetType as HrTaskTargetType)
      : 'EMPLOYEE';

    const priority: HrTaskPriority = ALLOWED_HR_TASK_PRIORITIES.has(
      t.priority as HrTaskPriority
    )
      ? (t.priority as HrTaskPriority)
      : 'MEDIUM';

    const status: HrTaskStatus = ALLOWED_HR_TASK_STATUSES.has(
      t.status as HrTaskStatus
    )
      ? (t.status as HrTaskStatus)
      : 'PENDING';

    const taskKind: HrTaskKind =
      t.taskKind === 'MANAGER_CONFIRMATION'
        ? 'MANAGER_CONFIRMATION'
        : 'STANDARD';

    const confirmationRefType: HrConfirmationRefType | null =
      t.confirmationRefType === 'DAILY_TASK' ||
      t.confirmationRefType === 'JOB_DUTY'
        ? t.confirmationRefType
        : null;

    return {
      id: t.id,
      title: t.title,
      description: t.description || '',
      targetType,
      assignedToId: t.assignedToId || '',
      assignedToName: assignee?.fullName || '',
      assignedToJobTitle: assignee?.jobTitle || '',
      directManagerId: t.directManagerId || '',
      directManagerName: directManager?.fullName || '',
      departmentId: t.departmentId || '',
      departmentName:
        dept?.name || t.departmentName || assignee?.department || '',
      priority,
      status,
      taskKind,
      confirmationRefType,
      confirmationRefId: t.confirmationRefId || '',
      confirmationEmployeeId: t.confirmationEmployeeId || '',
      confirmationEmployeeName: confirmationEmployee?.fullName || '',
      points: Number(t.points || 0),
      taskDate: t.taskDate,
      dueTime: t.dueTime || '',
      completionProof: t.completionProof || '',
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      completedByName: completer?.fullName || '',
      confirmedAt: t.confirmedAt ? t.confirmedAt.toISOString() : null,
      confirmedByName: confirmer?.fullName || '',
      createdByName: creator?.fullName || '',
      createdAt: t.createdAt ? t.createdAt.toISOString() : '',
    };
  });

  const activeEmployees: HrDailyTaskEmployee[] = allUsers
    .filter((u) => u.isActive)
    .map((u) => ({
      id: u.id,
      fullName: u.fullName,
      jobTitle: u.jobTitle || '',
      department: u.department || '',
      role: u.role,
    }));

  return {
    tasks,
    departments: deptRows.map((d) => ({
      id: d.id,
      name: d.name,
      managerName: d.managerName || '',
    })),
    employees: activeEmployees,
  };
}
