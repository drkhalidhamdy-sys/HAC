import { getDepartmentsList } from "../departments/actions";
import { prisma } from "@/lib/security";
import EmployeesClient from "./EmployeesClient";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  let employees: any[] = [];
  try {
    employees = await (prisma as any).user.findMany({
      orderBy: { createdAt: "desc" },
    });
  } catch {
    employees = await (prisma as any).user.findMany();
  }

  const departments = await getDepartmentsList();
  return <EmployeesClient departments={JSON.parse(JSON.stringify(departments))} employees={JSON.parse(JSON.stringify(employees))} />;
}
