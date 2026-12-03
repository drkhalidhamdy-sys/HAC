import { prisma } from "@/lib/security";
import { getDepartmentsList } from "./actions";
import DepartmentsClient from "./DepartmentsClient";

export const dynamic = "force-dynamic";

export default async function DepartmentsPage() {
  const departments = await getDepartmentsList();
  let employees: any[] = [];
  try {
    employees = await (prisma as any).user.findMany();
  } catch {}

  return (
    <DepartmentsClient
      departments={JSON.parse(JSON.stringify(departments))}
      employees={JSON.parse(JSON.stringify(employees))}
    />
  );
}
