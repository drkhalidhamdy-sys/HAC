import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { departments, hrTrainings, users } from '@/db/schema.ts';
import TrainingClient from './TrainingClient';

export const dynamic = 'force-dynamic';

export default async function HrTrainingPage() {
  const [trainingRows, employeeRows, departmentRows] = await Promise.all([
    db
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
      .orderBy(desc(hrTrainings.createdAt)),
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
  ]);

  const initialItems = trainingRows.map((r) => ({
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
  }));

  const employees = employeeRows.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    department: u.department || '',
    jobTitle: u.jobTitle || '',
  }));

  const departmentNames = departmentRows.map((d) => d.name).filter(Boolean);

  return (
    <TrainingClient
      initialItems={initialItems}
      employees={employees}
      departments={departmentNames}
    />
  );
}
