import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { patients, receptionTasks, users } from '@/db/schema.ts';
import ReceptionTasksClient from './ReceptionTasksClient';

export const dynamic = 'force-dynamic';

export default async function ReceptionTasksPage() {
  const [taskRows, userRows, patientRows] = await Promise.all([
    db.select().from(receptionTasks).orderBy(desc(receptionTasks.createdAt)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        jobTitle: users.jobTitle,
        department: users.department,
        isActive: users.isActive,
      })
      .from(users)
      .orderBy(asc(users.fullName)),
    db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        phone: patients.phone,
        fileNumber: patients.fileNumber,
      })
      .from(patients)
      .orderBy(desc(patients.createdAt))
      .limit(300),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const patientMap = new Map(patientRows.map((p) => [p.id, p]));

  const initialTasks = taskRows.map((t) => {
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

  const activeStaff = userRows
    .filter((u) => u.isActive)
    .map((u) => ({
      id: u.id,
      fullName: u.fullName,
      jobTitle: u.jobTitle || '',
      department: u.department || '',
    }));

  return (
    <ReceptionTasksClient
      initialTasks={initialTasks}
      staff={activeStaff}
      patients={patientRows.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        phone: p.phone,
        fileNumber: p.fileNumber,
      }))}
    />
  );
}
