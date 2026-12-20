import { loadHrDailyTasksPayload } from '@/lib/hr-daily-tasks-server';
import HrDailyTasksClient from './HrDailyTasksClient';

export const dynamic = 'force-dynamic';

export default async function HrDailyTasksPage() {
  const payload = await loadHrDailyTasksPayload();

  return (
    <HrDailyTasksClient
      initialTasks={JSON.parse(JSON.stringify(payload.tasks))}
      initialDepartments={JSON.parse(JSON.stringify(payload.departments))}
      initialEmployees={JSON.parse(JSON.stringify(payload.employees))}
    />
  );
}
