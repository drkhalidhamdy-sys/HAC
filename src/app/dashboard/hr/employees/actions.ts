'use server';

import { db } from "@/db/index.ts";
import { users } from "@/db/schema.ts";
import { eq } from "drizzle-orm";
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

  const email = input.email?.trim() || `emp_${Date.now()}@clinic.local`;

  try {
    const [created] = await db
      .insert(users)
      .values({
        fullName: name,
        email,
        phone: input.phone || "",
        role: input.role || "STAFF",
        passwordHash: "",
        jobTitle: input.jobTitle,
        department: input.department,
        baseSalary: Number(input.baseSalary || 0),
      })
      .returning();

    revalidatePath("/dashboard/hr/employees");
    revalidatePath("/dashboard/hr/payroll");
    revalidatePath("/dashboard/hr/attendance");
    revalidatePath("/dashboard/hr");

    return { success: true, id: created.id };
  } catch (error) {
    console.error("Failed to create employee:", error);
    throw new Error("تعذر إضافة الموظف");
  }
}

export async function deleteEmployeeAction(id: string) {
  try {
    await db.delete(users).where(eq(users.id, id));
    revalidatePath("/dashboard/hr/employees");
    revalidatePath("/dashboard/hr/payroll");
    revalidatePath("/dashboard/hr/attendance");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete employee:", error);
    throw new Error("تعذر حذف الموظف");
  }
}
