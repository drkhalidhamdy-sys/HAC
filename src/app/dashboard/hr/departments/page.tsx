import { db } from "@/db/index.ts";
import { users } from "@/db/schema.ts";
import { getDepartmentsList, getJobPositionsList } from "./actions";
import DepartmentsClient from "./DepartmentsClient";

export const dynamic = "force-dynamic";

export default async function DepartmentsPage() {
  const [departments, jobPositions] = await Promise.all([
    getDepartmentsList(),
    getJobPositionsList(),
  ]);

  let employees: { id: string; name: string; department: string }[] = [];
  try {
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        department: users.department,
      })
      .from(users);
    employees = rows.map((u) => ({
      id: u.id,
      name: u.fullName,
      department: u.department || "",
    }));
  } catch (error) {
    console.error("DepartmentsPage query error:", error);
  }

  return (
    <DepartmentsClient
      departments={JSON.parse(JSON.stringify(departments))}
      jobPositions={JSON.parse(JSON.stringify(jobPositions))}
      employees={JSON.parse(JSON.stringify(employees))}
    />
  );
}
