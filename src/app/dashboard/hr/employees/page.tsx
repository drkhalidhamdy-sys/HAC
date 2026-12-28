import { getDepartmentsList, getJobPositionsList } from "../departments/actions";
import { db } from "@/db/index.ts";
import { users } from "@/db/schema.ts";
import { desc } from "drizzle-orm";
import { extractSafeAvatarUrl } from "@/lib/user-avatar";
import { resolveEffectivePermissions } from "@/lib/permissions";
import EmployeesClient from "./EmployeesClient";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  let employees: any[] = [];
  try {
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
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
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    employees = rows.map((u) => {
      const effectiveRole = u.role || "EMPLOYEE";
      return {
        id: u.id,
        name: u.fullName,
        fullName: u.fullName,
        email: u.email || "",
        phone: u.phone || "",
        role: effectiveRole,
        permissions: resolveEffectivePermissions(effectiveRole, u.permissions),
        department: u.department || "",
        jobTitle: u.jobTitle || "",
        biometricId: u.biometricId || "",
        baseSalary: Number(u.baseSalary || 0),
        avatarUrl: extractSafeAvatarUrl(u.dashboardWidgets),
        isActive: u.isActive !== false,
        createdAt: u.createdAt ? u.createdAt.toISOString() : null,
      };
    });
  } catch (error) {
    console.error("EmployeesPage query error:", error);
  }

  const [departments, jobPositions] = await Promise.all([
    getDepartmentsList(),
    getJobPositionsList(),
  ]);

  return (
    <EmployeesClient
      departments={JSON.parse(JSON.stringify(departments))}
      jobPositions={JSON.parse(JSON.stringify(jobPositions))}
      employees={JSON.parse(JSON.stringify(employees))}
    />
  );
}
