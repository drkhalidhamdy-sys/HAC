'use server';

import { db } from "@/db/index.ts";
import { centerSettings, departments } from "@/db/schema.ts";
import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  sanitizeJobPositions,
  type DepartmentJobPosition,
} from "@/lib/job-duties";

const INITIAL_DEPARTMENTS = [
  { id: "dept-1", name: "الاستقبال وخدمة العملاء", managerName: "مشرف الاستقبال", description: "استقبال المرضى وتنظيم المواعيد" },
  { id: "dept-2", name: "العيادات والتمريض", managerName: "رئيس التمريض", description: "الطاقم الطبي والتمريض بالعيادات" },
  { id: "dept-3", name: "الحسابات والخزينة", managerName: "المدير المالي", description: "التحصيل والفواتير والمرتبات" },
  { id: "dept-4", name: "الصيدلية والمخازن", managerName: "مسؤول المخزن", description: "إدارة الأدوية والمستلزمات الطبية" },
  { id: "dept-5", name: "الإدارة والشؤون الإدارية", managerName: "مدير المركز", description: "الإشراف العام والموارد البشرية" },
];

export async function getDepartmentsList() {
  try {
    const rows = await db
      .select()
      .from(departments)
      .orderBy(desc(departments.createdAt));

    if (rows.length > 0) return rows;
  } catch (error) {
    console.error("Failed to fetch departments:", error);
  }

  return INITIAL_DEPARTMENTS;
}

export async function getJobPositionsList(): Promise<DepartmentJobPosition[]> {
  try {
    const [row] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, "default"))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === "object" &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    return sanitizeJobPositions(templates.hrJobPositions);
  } catch (error) {
    console.error("Failed to fetch job positions:", error);
    return sanitizeJobPositions(undefined);
  }
}

export async function createDepartmentAction(input: {
  name: string;
  managerName?: string;
  description?: string;
}) {
  if (!input.name.trim()) throw new Error("يرجى إدخال اسم القسم");

  try {
    await db.insert(departments).values({
      name: input.name.trim(),
      managerName: input.managerName?.trim() || "",
      description: input.description?.trim() || "",
    });
  } catch (error) {
    console.error("Failed to create department:", error);
    throw new Error("تعذر إضافة القسم");
  }

  revalidatePath("/dashboard/hr/departments");
  revalidatePath("/dashboard/hr");
  revalidatePath("/dashboard/hr/employees");
  revalidatePath("/dashboard/hr/job-duties");
  return { success: true };
}

export async function createJobPositionAction(input: {
  departmentName: string;
  title: string;
}) {
  const departmentName = input.departmentName.trim();
  const title = input.title.trim();
  if (!departmentName) throw new Error("يرجى اختيار القسم أولاً");
  if (!title) throw new Error("يرجى إدخال اسم الوظيفة");

  const [existing] = await db
    .select()
    .from(centerSettings)
    .where(eq(centerSettings.id, "default"))
    .limit(1);

  const existingTemplates =
    existing?.printTemplates &&
    typeof existing.printTemplates === "object" &&
    !Array.isArray(existing.printTemplates)
      ? (existing.printTemplates as Record<string, unknown>)
      : {};

  const prevList = sanitizeJobPositions(existingTemplates.hrJobPositions);
  const alreadyExists = prevList.some(
    (p) => p.departmentName === departmentName && p.title === title
  );
  if (alreadyExists) {
    throw new Error("هذه الوظيفة مضافة بالفعل داخل هذا القسم");
  }

  const created: DepartmentJobPosition = {
    id: crypto.randomUUID(),
    departmentName,
    title,
    createdAt: new Date().toISOString(),
  };

  const nextTemplates = {
    ...existingTemplates,
    hrJobPositions: [created, ...prevList],
  };

  if (existing) {
    await db
      .update(centerSettings)
      .set({ printTemplates: nextTemplates, updatedAt: new Date() })
      .where(eq(centerSettings.id, "default"));
  } else {
    await db.insert(centerSettings).values({
      id: "default",
      centerName: "المركز الطبي المتكامل",
      printTemplates: nextTemplates,
    });
  }

  revalidatePath("/dashboard/hr/departments");
  revalidatePath("/dashboard/hr/job-duties");
  revalidatePath("/dashboard/hr/employees");
  return { success: true, position: created };
}

export async function deleteJobPositionAction(id: string) {
  const cleanId = id.trim();
  if (!cleanId) throw new Error("معرف الوظيفة مطلوب");

  const [existing] = await db
    .select()
    .from(centerSettings)
    .where(eq(centerSettings.id, "default"))
    .limit(1);

  const existingTemplates =
    existing?.printTemplates &&
    typeof existing.printTemplates === "object" &&
    !Array.isArray(existing.printTemplates)
      ? (existing.printTemplates as Record<string, unknown>)
      : {};

  const prevList = sanitizeJobPositions(existingTemplates.hrJobPositions);
  const nextList = prevList.filter((p) => p.id !== cleanId);

  const nextTemplates = {
    ...existingTemplates,
    hrJobPositions: nextList,
  };

  if (existing) {
    await db
      .update(centerSettings)
      .set({ printTemplates: nextTemplates, updatedAt: new Date() })
      .where(eq(centerSettings.id, "default"));
  } else {
    await db.insert(centerSettings).values({
      id: "default",
      centerName: "المركز الطبي المتكامل",
      printTemplates: nextTemplates,
    });
  }

  revalidatePath("/dashboard/hr/departments");
  revalidatePath("/dashboard/hr/job-duties");
  revalidatePath("/dashboard/hr/employees");
  return { success: true };
}
