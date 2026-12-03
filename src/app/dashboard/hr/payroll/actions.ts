'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

export async function recordEmployeePaymentAction(input: {
  employeeName: string;
  paymentType: "ADVANCE" | "SALARY" | "BONUS";
  amount: number;
  safeId: string;
  notes?: string;
}) {
  const amount = Number(input.amount || 0);
  if (amount <= 0) throw new Error("يرجى إدخال مبلغ صحيح أكبر من الصفر");

  const typeLabels: Record<string, string> = {
    ADVANCE: "سلفة موظف",
    SALARY: "صرف راتب",
    BONUS: "حافز ومكافأة",
  };

  let category = await (prisma as any).expenseCategory.findFirst({
    where: { name: "الرواتب والسلف والمكافآت" },
  });
  if (!category) {
    category = await (prisma as any).expenseCategory.create({
      data: { name: "الرواتب والسلف والمكافآت" },
    });
  }

  const tag = `[HR_${input.paymentType}:${input.employeeName}]`;
  const description = `${tag} ${typeLabels[input.paymentType]}: ${input.employeeName}${input.notes ? ` - ${input.notes}` : ""}`;

  await (prisma as any).expense.create({
    data: {
      amount,
      description,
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

  revalidatePath("/dashboard/hr/payroll");
  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard");
  return { success: true };
}
