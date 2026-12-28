import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import {
  hrAttendanceRecords,
  hrDailyTasks,
  hrDepartmentSchedules,
  hrFaceTemplates,
  hrIncentives,
  hrPerformanceMetrics,
  hrPointTransactions,
  hrTrainings,
  users,
} from "@/db/schema.ts";
import { extractSafeAvatarUrl } from "@/lib/user-avatar";
import { resolveEffectivePermissions } from "@/lib/permissions";
import { getDepartmentsList, getJobPositionsList } from "../../departments/actions";
import EmployeeDetailClient from "./EmployeeDetailClient";

export const dynamic = "force-dynamic";

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!id) notFound();

  const [empRow] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      email: users.email,
      phone: users.phone,
      role: users.role,
      permissions: users.permissions,
      department: users.department,
      jobTitle: users.jobTitle,
      biometricId: users.biometricId,
      baseSalary: users.baseSalary,
      dashboardWidgets: users.dashboardWidgets,
      isActive: users.isActive,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!empRow) {
    notFound();
  }

  const [
    attendanceRows,
    incentiveRows,
    pointRows,
    taskRows,
    scheduleRows,
    performanceRows,
    trainingRows,
    faceTemplateRows,
    departments,
    jobPositions,
  ] = await Promise.all([
    db
      .select()
      .from(hrAttendanceRecords)
      .where(eq(hrAttendanceRecords.employeeId, id))
      .orderBy(desc(hrAttendanceRecords.workDate))
      .limit(30)
      .catch(() => []),
    db
      .select()
      .from(hrIncentives)
      .where(eq(hrIncentives.employeeId, id))
      .orderBy(desc(hrIncentives.createdAt))
      .limit(25)
      .catch(() => []),
    db
      .select()
      .from(hrPointTransactions)
      .where(eq(hrPointTransactions.employeeId, id))
      .orderBy(desc(hrPointTransactions.createdAt))
      .limit(25)
      .catch(() => []),
    db
      .select()
      .from(hrDailyTasks)
      .where(eq(hrDailyTasks.assignedToId, id))
      .orderBy(desc(hrDailyTasks.taskDate))
      .limit(25)
      .catch(() => []),
    db
      .select()
      .from(hrDepartmentSchedules)
      .where(eq(hrDepartmentSchedules.staffId, id))
      .catch(() => []),
    db
      .select()
      .from(hrPerformanceMetrics)
      .where(eq(hrPerformanceMetrics.employeeId, id))
      .orderBy(desc(hrPerformanceMetrics.createdAt))
      .limit(10)
      .catch(() => []),
    db
      .select()
      .from(hrTrainings)
      .where(eq(hrTrainings.employeeId, id))
      .orderBy(desc(hrTrainings.createdAt))
      .limit(15)
      .catch(() => []),
    db
      .select({
        sampleCount: hrFaceTemplates.sampleCount,
        enrolledAt: hrFaceTemplates.enrolledAt,
      })
      .from(hrFaceTemplates)
      .where(eq(hrFaceTemplates.employeeId, id))
      .limit(1)
      .catch(() => []),
    getDepartmentsList().catch(() => []),
    getJobPositionsList().catch(() => []),
  ]);

  const faceTemplate = faceTemplateRows[0] || null;

  const effectiveRole = empRow.role || "EMPLOYEE";
  const employee = {
    id: empRow.id,
    name: empRow.fullName,
    fullName: empRow.fullName,
    username: empRow.username || "",
    email: empRow.email || "",
    phone: empRow.phone || "",
    role: effectiveRole,
    permissions: resolveEffectivePermissions(effectiveRole, empRow.permissions),
    department: empRow.department || "",
    jobTitle: empRow.jobTitle || "",
    biometricId: empRow.biometricId || "",
    faceEnrolled: Boolean(faceTemplate),
    faceSampleCount: faceTemplate?.sampleCount ?? 0,
    baseSalary: Number(empRow.baseSalary || 0),
    avatarUrl: extractSafeAvatarUrl(empRow.dashboardWidgets),
    isActive: empRow.isActive !== false,
    createdAt: empRow.createdAt ? empRow.createdAt.toISOString() : null,
    updatedAt: empRow.updatedAt ? empRow.updatedAt.toISOString() : null,
  };

  return (
    <EmployeeDetailClient
      employee={JSON.parse(JSON.stringify(employee))}
      attendance={JSON.parse(JSON.stringify(attendanceRows))}
      incentives={JSON.parse(JSON.stringify(incentiveRows))}
      points={JSON.parse(JSON.stringify(pointRows))}
      tasks={JSON.parse(JSON.stringify(taskRows))}
      schedules={JSON.parse(JSON.stringify(scheduleRows))}
      performances={JSON.parse(JSON.stringify(performanceRows))}
      trainings={JSON.parse(JSON.stringify(trainingRows))}
      departments={JSON.parse(JSON.stringify(departments))}
      jobPositions={JSON.parse(JSON.stringify(jobPositions))}
    />
  );
}
