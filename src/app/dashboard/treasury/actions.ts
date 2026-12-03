'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

function buildRequiredData(modelName: string, provided: Record<string, any>) {
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === modelName);
  const data: Record<string, any> = {};

  if (!model) return provided;

  for (const field of model.fields) {
    if (field.kind === "object" || field.isId || field.hasDefaultValue || field.isUpdatedAt) continue;

    if (provided[field.name] !== undefined) {
      data[field.name] = provided[field.name];
      continue;
    }

    if (field.isRequired) {
      if (field.kind === "enum") {
        const enumDef = Prisma.dmmf.datamodel.enums.find((e) => e.name === field.type);
        data[field.name] = enumDef?.values[0]?.name || "CASH";
      } else if (field.type === "String") {
        data[field.name] = provided.description || provided.name || "GENERAL-" + Date.now();
      } else if (field.type === "Int" || field.type === "Float" || field.type === "Decimal") {
        data[field.name] = provided.amount ?? provided.balance ?? 0;
      } else if (field.type === "Boolean") {
        data[field.name] = true;
      } else if (field.type === "DateTime") {
        data[field.name] = new Date();
      }
    }
  }
  return data;
}

export async function createSafeAction(name: string, initialBalance: number) {
  const data = buildRequiredData("Safe", {
    name,
    balance: initialBalance,
    currentBalance: initialBalance,
  });
  await (prisma as any).safe.create({ data });
  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard/invoices");
  return { success: true };
}

export async function recordExpenseAction(input: {
  category: string;
  amount: number;
  description: string;
  safeId: string;
}) {
  // التحقق من وجود جدول تصنيفات المصروفات وإيجاد أو إنشاء التصنيف
  let resolvedCategoryId: string | undefined = undefined;
  const catModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "ExpenseCategory");

  if (catModel && (prisma as any).expenseCategory) {
    let existingCat = await (prisma as any).expenseCategory.findFirst({
      where: { name: input.category },
    });
    if (!existingCat) {
      const catData = buildRequiredData("ExpenseCategory", { name: input.category });
      existingCat = await (prisma as any).expenseCategory.create({ data: catData });
    }
    resolvedCategoryId = existingCat.id;
  }

  const data = buildRequiredData("Expense", {
    category: input.category,
    categoryId: resolvedCategoryId,
    amount: input.amount,
    description: input.description,
    title: input.description || input.category,
    safeId: input.safeId || undefined,
  });

  await (prisma as any).expense.create({ data });

  if (input.safeId) {
    const balanceField = Prisma.dmmf.datamodel.models
      .find((m) => m.name === "Safe")
      ?.fields.some((f) => f.name === "currentBalance")
      ? "currentBalance"
      : "balance";

    await (prisma as any).safe.update({
      where: { id: input.safeId },
      data: { [balanceField]: { decrement: input.amount } },
    });
  }

  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/finance");
  return { success: true };
}

export async function refundInvoiceAction(input: {
  invoiceId: string;
  safeId: string;
  reason: string;
}) {
  const inv = await (prisma as any).invoice.findUnique({
    where: { id: input.invoiceId },
  });
  if (!inv) throw new Error("الفاتورة غير موجودة");

  const refundAmount = Number(inv.paidAmount || inv.netAmount || inv.totalAmount || 0);

  await (prisma as any).invoice.update({
    where: { id: input.invoiceId },
    data: {
      status: "REFUNDED",
      notes: `${inv.notes || ""} | مرتجع (${refundAmount} ج.م): ${input.reason}`,
    },
  });

  if (input.safeId && refundAmount > 0) {
    const balanceField = Prisma.dmmf.datamodel.models
      .find((m) => m.name === "Safe")
      ?.fields.some((f) => f.name === "currentBalance")
      ? "currentBalance"
      : "balance";

    await (prisma as any).safe.update({
      where: { id: input.safeId },
      data: { [balanceField]: { decrement: refundAmount } },
    });
  }

  revalidatePath("/dashboard/treasury");
  revalidatePath("/dashboard/invoices");
  return { success: true, refundAmount };
}

export async function closeShiftAction(input: {
  safeId: string;
  totalIncome: number;
  totalExpenses: number;
  totalRefunds: number;
  netBalance: number;
  actualCash: number;
  notes: string;
}) {
  const variance = input.actualCash - input.netBalance;
  const data = buildRequiredData("ShiftClosing", {
    safeId: input.safeId || undefined,
    totalIncome: input.totalIncome,
    totalExpenses: input.totalExpenses,
    totalRefunds: input.totalRefunds,
    netBalance: input.netBalance,
    actualCash: input.actualCash,
    variance,
    notes: input.notes,
  });

  await (prisma as any).shiftClosing.create({ data });
  revalidatePath("/dashboard/treasury");
  return { success: true, variance };
}
