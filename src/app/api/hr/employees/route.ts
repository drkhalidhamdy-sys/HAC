import { NextResponse } from "next/server";
import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

function resolveValidRole(rawRole: string) {
  const enums = Prisma.dmmf.datamodel.enums || [];
  const roleEnum = enums.find((e) => e.name.toLowerCase().includes("role"));
  const allowed = roleEnum ? roleEnum.values.map((v) => v.name) : [];

  if (allowed.length === 0) return rawRole || "RECEPTIONIST";
  if (allowed.includes(rawRole)) return rawRole;

  const upper = rawRole.toUpperCase();
  if (allowed.includes(upper)) return upper;

  const map: Record<string, string[]> = {
    "مدير": ["ADMIN", "SUPER_ADMIN", "MANAGER"],
    "محاسب": ["ACCOUNTANT", "FINANCE", "ADMIN", "STAFF"],
    "استقبال": ["RECEPTIONIST", "RECEPTION", "STAFF", "USER"],
    "طبيب": ["DOCTOR", "PHYSICIAN", "STAFF"],
    "ممرض": ["NURSE", "STAFF", "USER"],
    "صيدلي": ["PHARMACIST", "STAFF", "USER"],
  };

  for (const [arKey, candidates] of Object.entries(map)) {
    if (rawRole.includes(arKey)) {
      const match = candidates.find((c) => allowed.includes(c));
      if (match) return match;
    }
  }

  return allowed.find((v) => v !== "SUPER_ADMIN") || allowed[0];
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    const jobTitle = String(body.jobTitle || "").trim();
    const department = String(body.department || "").trim();
    const baseSalary = Number(body.baseSalary || 0);
    const rawRole = String(body.role || "RECEPTIONIST").trim();
    let email = String(body.email || "").trim();

    if (!name) {
      return NextResponse.json({ error: "يرجى إدخال اسم الموظف بالكامل" }, { status: 400 });
    }
    if (!department) {
      return NextResponse.json({ error: "يرجى اختيار القسم الذي يعمل به الموظف" }, { status: 400 });
    }

    if (!email) {
      email = `emp_${Date.now()}@medical-center.local`;
    }

    const userModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "User");
    const fields = userModel ? userModel.fields : [];
    const fieldNames = fields.map((f) => f.name);
    const hashedPassword = await bcrypt.hash("123456", 10);
    const validRole = resolveValidRole(rawRole);

    const data: any = {};

    // التعيين الديناميكي لاسم الموظف حسب اسم الحقل الفعلي في schema.prisma
    if (fieldNames.includes("name")) data.name = name;
    if (fieldNames.includes("fullName")) data.fullName = name;
    if (fieldNames.includes("username")) data.username = name;
    if (fieldNames.includes("firstName")) data.firstName = name;

    if (fieldNames.includes("email")) data.email = email;
    if (fieldNames.includes("password")) data.password = hashedPassword;
    if (fieldNames.includes("passwordHash")) data.passwordHash = hashedPassword;
    if (fieldNames.includes("phone")) data.phone = phone || null;
    if (fieldNames.includes("mobile")) data.mobile = phone || null;
    if (fieldNames.includes("role")) data.role = validRole;
    if (fieldNames.includes("jobTitle")) data.jobTitle = jobTitle || rawRole;
    if (fieldNames.includes("title")) data.title = jobTitle || rawRole;
    if (fieldNames.includes("department")) data.department = department;
    if (fieldNames.includes("departmentId")) data.departmentId = department;
    if (fieldNames.includes("specialty")) data.specialty = department;
    if (fieldNames.includes("baseSalary")) data.baseSalary = baseSalary;
    if (fieldNames.includes("salary")) data.salary = baseSalary;
    if (fieldNames.includes("isActive")) data.isActive = true;

    // تعبئة أي حقل إجباري غير علائقي أو علاقة إجبارية (مثل centerId / clinicId / branchId)
    for (const f of fields) {
      if (f.isRequired && !f.hasDefaultValue && !f.relationName && data[f.name] === undefined) {
        if (f.name.endsWith("Id")) {
          const parentModelName = f.name.replace(/Id$/, "");
          const delegate = parentModelName.charAt(0).toLowerCase() + parentModelName.slice(1);
          try {
            const firstParent = await (prisma as any)[delegate]?.findFirst?.();
            if (firstParent?.id) {
              data[f.name] = firstParent.id;
              continue;
            }
          } catch {}
        }
        if (f.type === "String") data[f.name] = department || name;
        else if (f.type === "Int" || f.type === "Float") data[f.name] = 0;
        else if (f.type === "Boolean") data[f.name] = true;
      }
    }

    const created = await (prisma as any).user.create({ data });
    return NextResponse.json({ success: true, employee: created });
  } catch (err: any) {
    // إرجاع آخر سطرين من رسالة Prisma لتوضيح السبب الدقيق إن وُجد
    const lines = String(err?.message || "").split("\n").filter(Boolean);
    const conciseError = lines.slice(-3).join(" | ") || "حدث خطأ أثناء حفظ بيانات الموظف";
    return NextResponse.json({ error: conciseError }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "معرف الموظف مطلوب" }, { status: 400 });
    }
    await (prisma as any).user.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "تعذر حذف الموظف" }, { status: 500 });
  }
}
