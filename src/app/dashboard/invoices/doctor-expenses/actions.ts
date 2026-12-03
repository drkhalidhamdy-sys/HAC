'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

export async function recordDoctorExpenseAction(input: {
  doctorId: string;
  safeId: string;
  title: string;
  totalAmount: number;
  centerSharePercent: number;
  notes?: string;
}) {
  const total = Number(input.totalAmount || 0);
  if (total <= 0) throw new Error("يرجى إدخال مبلغ صحيح أكبر من الصفر");

  const centerPct = Math.min(100, Math.max(0, Number(input.centerSharePercent || 0)));
  const doctorPct = 100 - centerPct;
  const centerAmount = Number(((total * centerPct) / 100).toFixed(2));
  const doctorAmount = Number((total - centerAmount).toFixed(2));

  const doctor = await (prisma as any).doctor.findUnique({ where: { id: input.doctorId } });
  const docName = doctor?.name || "طبيب";

  // التأكد من وجود تصنيف مصروفات الأطباء
  let category = await (prisma as any).expenseCategory.findFirst({
    where: { name: "مصروفات أطباء وعيادات" },
  });
  if (!category) {
    category = await (prisma as any).expenseCategory.create({
      data: { name: "مصروفات أطباء وعيادات" },
    });
  }

  // تسجيل المصروف في جدول المصروفات مع تفاصيل التقسيم
  const description = `[DOC_EXP:${input.doctorId}|CENTER:${centerAmount}|DOC:${doctorAmount}|PCT:${centerPct}%] ${input.title} - د. ${docName}${input.notes ? ` (${input.notes})` : ""}`;

  await (prisma as any).expense.create({
    data: {
      amount: total,
      description,
      categoryId: category.id,
      safeId: input.safeId || undefined,
    },
  });

  // خصم إجمالي المصروف الخارج من الخزينة
  if (input.safeId) {
    const balanceField = Prisma.dmmf.datamodel.models
      .find((m) => m.name === "Safe")
      ?.fields.some((f) => f.name === "currentBalance")
      ? "currentBalance"
      : "balance";

    await (prisma as any).safe.update({
      where: { id: input.safeId },
      data: { [balanceField]: { decrement: total } },
    });
  }

  revalidatePath("/dashboard/invoices/doctor-expenses");
  revalidatePath("/dashboard/doctors/statement");
  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard");

  return { success: true, centerAmount, doctorAmount };
}

export async function recordDoctorPayoutAction(input: {
  doctorId: string;
  safeId: string;
  amount: number;
  notes?: string;
}) {
  const amount = Number(input.amount || 0);
  if (amount <= 0) throw new Error("يرجى إدخال مبلغ صحيح");

  const doctor = await (prisma as any).doctor.findUnique({ where: { id: input.doctorId } });
  const docName = doctor?.name || "طبيب";

  let category = await (prisma as any).expenseCategory.findFirst({
    where: { name: "دفعات ومستحقات أطباء" },
  });
  if (!category) {
    category = await (prisma as any).expenseCategory.create({
      data: { name: "دفعات ومستحقات أطباء" },
    });
  }

  await (prisma as any).expense.create({
    data: {
      amount,
      description: `[DOC_PAYOUT:${input.doctorId}] صرف مستحقات د. ${docName}${input.notes ? ` - ${input.notes}` : ""}`,
      categoryId: category.id,
      safeId: input.safeId || undefined,
    },
  });

  if (input.safeId) {
    const balanceField = Prisma.dmmf.datamodel.models
      .find((m) => m.name === "Safe")
      ?.fields.some((f) => f.name === "currentBalance")
      ? "currentBalance"
      : "balance";

    await (prisma as any).safe.update({
      where: { id: input.safeId },
      data: { [balanceField]: { decrement: amount } },
    });
  }

  revalidatePath("/dashboard/doctors/statement");
  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard");
  return { success: true };
}
