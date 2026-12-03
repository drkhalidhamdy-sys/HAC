'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

export async function createEmployeeAction(input: {
  name: string;
  phone?: string;
  email?: string;
  jobTitle: string;
  department: string;
  baseSalary: number;
  role: string;
}) {
  const name = input.name?.trim();
  if (!name) throw new Error("يرجى إدخال اسم الموظف");

  const email =
    input.email?.trim() ||
    `emp_${Date.now()}@clinic.local`;

  const userModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "User");
  const fields = userModel?.fields.map((f) => f.name) || [];

  const data: any = {};
  if (fields.includes("name")) data.name = name;
  if (fields.includes("fullName")) data.fullName = name;
  if (fields.includes("email")) data.email = email;
  if (fields.includes("phone")) data.phone = input.phone || "";
  if (fields.includes("role")) data.role = input.role || "STAFF";
  if (fields.includes("password")) data.password = "123456";
  if (fields.includes("passwordHash")) data.passwordHash = "123456";

  // حفظ المسمى الوظيفي والقسم والراتب الأساسي في الحقول المتاحة أو داخل سجل الموظف
  if (fields.includes("jobTitle")) data.jobTitle = input.jobTitle;
  if (fields.includes("department")) data.department = input.department;
  if (fields.includes("salary")) data.salary = Number(input.baseSalary || 0);
  if (fields.includes("baseSalary")) data.baseSalary = Number(input.baseSalary || 0);

  const created = await (prisma as any).user.create({ data });

  revalidatePath("/dashboard/hr/employees");
  revalidatePath("/dashboard/hr/payroll");
  revalidatePath("/dashboard/hr/attendance");
  revalidatePath("/dashboard/hr");

  return { success: true, id: created.id };
}

export async function deleteEmployeeAction(id: string) {
  await (prisma as any).user.delete({ where: { id } });
  revalidatePath("/dashboard/hr/employees");
  revalidatePath("/dashboard/hr/payroll");
  revalidatePath("/dashboard/hr/attendance");
  return { success: true };
}
