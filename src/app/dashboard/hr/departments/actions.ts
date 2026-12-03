'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

const INITIAL_DEPARTMENTS = [
  { id: "dept-1", name: "الاستقبال وخدمة العملاء", managerName: "مشرف الاستقبال", description: "استقبال المرضى وتنظيم المواعيد" },
  { id: "dept-2", name: "العيادات والتمريض", managerName: "رئيس التمريض", description: "الطاقم الطبي والتمريض بالعيادات" },
  { id: "dept-3", name: "الحسابات والخزينة", managerName: "المدير المالي", description: "التحصيل والفواتير والمرتبات" },
  { id: "dept-4", name: "الصيدلية والمخازن", managerName: "مسؤول المخزن", description: "إدارة الأدوية والمستلزمات الطبية" },
  { id: "dept-5", name: "الإدارة والشؤون الإدارية", managerName: "مدير المركز", description: "الإشراف العام والموارد البشرية" },
];

export async function getDepartmentsList() {
  const models = Prisma.dmmf.datamodel.models;
  const deptModel = models.find((m) => m.name === "Department");

  if (deptModel) {
    try {
      const rows = await (prisma as any).department.findMany({
        orderBy: { createdAt: "desc" },
      });
      if (rows.length > 0) return rows;
    } catch {}
  }

  const settingModel = models.find((m) => m.name === "SystemSetting" || m.name === "Setting");
  if (settingModel) {
    const delegate = settingModel.name.charAt(0).toLowerCase() + settingModel.name.slice(1);
    try {
      const rec = await (prisma as any)[delegate].findUnique({
        where: { key: "HR_DEPARTMENTS" },
      });
      if (rec?.value) {
        const parsed = JSON.parse(rec.value);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
  }

  return INITIAL_DEPARTMENTS;
}

export async function createDepartmentAction(input: {
  name: string;
  managerName?: string;
  description?: string;
}) {
  if (!input.name.trim()) throw new Error("يرجى إدخال اسم القسم");

  const models = Prisma.dmmf.datamodel.models;
  const deptModel = models.find((m) => m.name === "Department");

  if (deptModel) {
    const fields = deptModel.fields.map((f) => f.name);
    const data: any = { name: input.name.trim() };
    if (fields.includes("managerName")) data.managerName = input.managerName?.trim() || "";
    if (fields.includes("description")) data.description = input.description?.trim() || "";
    await (prisma as any).department.create({ data });
  } else {
    const current = await getDepartmentsList();
    const updated = [
      {
        id: "dept-" + Date.now(),
        name: input.name.trim(),
        managerName: input.managerName?.trim() || "",
        description: input.description?.trim() || "",
      },
      ...current,
    ];

    const settingModel = models.find((m) => m.name === "SystemSetting" || m.name === "Setting");
    if (settingModel) {
      const delegate = settingModel.name.charAt(0).toLowerCase() + settingModel.name.slice(1);
      await (prisma as any)[delegate].upsert({
        where: { key: "HR_DEPARTMENTS" },
        update: { value: JSON.stringify(updated) },
        create: { key: "HR_DEPARTMENTS", value: JSON.stringify(updated) },
      });
    }
  }

  revalidatePath("/dashboard/hr/departments");
  revalidatePath("/dashboard/hr");
  revalidatePath("/dashboard/hr/employees");
  return { success: true };
}
