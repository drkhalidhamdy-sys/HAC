import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments, hrIncentives, users } from '@/db/schema.ts';
import { loadHrPointsDashboardData } from '@/lib/hr-points-server';
import IncentivesClient from './IncentivesClient';

export const dynamic = 'force-dynamic';

export default async function HrIncentivesPage() {
  const [incentiveRows, employeeRows, departmentRows, pointsData] =
    await Promise.all([
      db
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
        .orderBy(desc(hrIncentives.month), desc(hrIncentives.createdAt)),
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
      loadHrPointsDashboardData(),
    ]);

  const initialItems = incentiveRows.map((r) => ({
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
  }));

  const employees = employeeRows.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    department: u.department || '',
    jobTitle: u.jobTitle || '',
  }));

  const departmentNames = departmentRows.map((d) => d.name).filter(Boolean);

  return (
    <IncentivesClient
      initialItems={initialItems}
      employees={employees}
      departments={departmentNames}
      initialPointsData={JSON.parse(JSON.stringify(pointsData))}
    />
  );
}
