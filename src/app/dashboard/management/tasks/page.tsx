import { loadHrDailyTasksPayload } from "@/lib/hr-daily-tasks-server";
import ManagementTasksClient from "./ManagementTasksClient";

export const dynamic = "force-dynamic";

export default async function ManagementTasksPage() {
  let payload: Awaited<ReturnType<typeof loadHrDailyTasksPayload>> = {
    tasks: [],
    departments: [],
    employees: [],
  };

  try {
    payload = await loadHrDailyTasksPayload();
  } catch (error) {
    console.error("ManagementTasksPage load error:", error);
  }

  return (
    <ManagementTasksClient
      initialTasks={JSON.parse(JSON.stringify(payload.tasks))}
      initialDepartments={JSON.parse(JSON.stringify(payload.departments))}
      initialEmployees={JSON.parse(JSON.stringify(payload.employees))}
    />
  );
}
