import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments, hrPerformanceMetrics, users } from '@/db/schema.ts';
import { loadEmployeePointsByPeriodMap } from '@/lib/hr-points-server';
import PerformanceClient from './PerformanceClient';

export const dynamic = 'force-dynamic';

export default async function HrPerformancePage() {
  const [perfRows, employeeRows, departmentRows, pointsMapData] =
    await Promise.all([
      db
        .select({
          id: hrPerformanceMetrics.id,
          employeeId: hrPerformanceMetrics.employeeId,
          employeeName: users.fullName,
          employeeDepartment: users.department,
          employeeJobTitle: users.jobTitle,
          period: hrPerformanceMetrics.period,
          attendanceScore: hrPerformanceMetrics.attendanceScore,
          qualityScore: hrPerformanceMetrics.qualityScore,
          productivityScore: hrPerformanceMetrics.productivityScore,
          teamworkScore: hrPerformanceMetrics.teamworkScore,
          overallScore: hrPerformanceMetrics.overallScore,
          grade: hrPerformanceMetrics.grade,
          goals: hrPerformanceMetrics.goals,
          reviewerNotes: hrPerformanceMetrics.reviewerNotes,
          createdAt: hrPerformanceMetrics.createdAt,
        })
        .from(hrPerformanceMetrics)
        .leftJoin(users, eq(hrPerformanceMetrics.employeeId, users.id))
        .orderBy(
          desc(hrPerformanceMetrics.period),
          desc(hrPerformanceMetrics.createdAt)
        ),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          department: users.department,
          jobTitle: users.jobTitle,
        })
        .from(users)
        .orderBy(asc(users.fullName)),
      db
        .select({ name: departments.name })
        .from(departments)
        .orderBy(asc(departments.name)),
      loadEmployeePointsByPeriodMap(),
    ]);

  const initialItems = perfRows.map((r) => ({
    id: r.id,
    employeeId: r.employeeId,
    employeeName: r.employeeName || 'موظف غير محدد',
    employeeDepartment: r.employeeDepartment || 'غير محدد',
    employeeJobTitle: r.employeeJobTitle || '',
    period: r.period,
    attendanceScore: Number(r.attendanceScore || 0),
    qualityScore: Number(r.qualityScore || 0),
    productivityScore: Number(r.productivityScore || 0),
    teamworkScore: Number(r.teamworkScore || 0),
    overallScore: Number(r.overallScore || 0),
    grade: r.grade,
    goals: r.goals || '',
    reviewerNotes: r.reviewerNotes || '',
    createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
  }));

  const employees = employeeRows.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    department: u.department || '',
    jobTitle: u.jobTitle || '',
  }));

  const departmentNames = departmentRows.map((d) => d.name).filter(Boolean);

  return (
    <PerformanceClient
      initialItems={initialItems}
      employees={employees}
      departments={departmentNames}
      pointsByEmployeePeriod={pointsMapData.byEmployeePeriod}
      pointValueEgp={pointsMapData.pointValueEgp}
    />
  );
}
