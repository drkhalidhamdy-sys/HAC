'use server';

import { db } from "@/db/index.ts";
import {
  expenseCategories,
  expenses,
  safes,
  safeTransactions,
} from "@/db/schema.ts";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { generateNextExpenseVoucherNo } from "@/lib/expense-voucher";
import { resolveServerActionUser } from "@/lib/server-action-auth";

export async function recordEmployeePaymentAction(input: {
  employeeName: string;
  paymentType: "ADVANCE" | "SALARY" | "BONUS";
  amount: number;
  safeId: string;
  notes?: string;
  authToken?: string;
}) {
  const employeeName = String(input.employeeName || "").trim();
  if (!employeeName) throw new Error("يرجى اختيار الموظف أولاً");

  const amount = Number(input.amount || 0);
  if (amount <= 0) throw new Error("يرجى إدخال مبلغ صحيح أكبر من الصفر");

  const actor = await resolveServerActionUser(input.authToken);

  const typeLabels: Record<string, string> = {
    ADVANCE: "سلفة موظف",
    SALARY: "صرف راتب",
    BONUS: "حافز ومكافأة",
  };

  try {
    await db.transaction(async (tx) => {
      const [existingCategory] = await tx
        .select()
        .from(expenseCategories)
        .where(eq(expenseCategories.name, "الرواتب والسلف والمكافآت"))
        .limit(1);

      let category = existingCategory;
      if (!category) {
        const [createdCategory] = await tx
          .insert(expenseCategories)
          .values({ name: "الرواتب والسلف والمكافآت" })
          .returning();
        category = createdCategory;
      }

      const tag = `[HR_${input.paymentType}:${employeeName}]`;
      const description = `${tag} ${typeLabels[input.paymentType]}: ${employeeName}${input.notes ? ` - ${input.notes.trim()}` : ""}`;
      const voucherNo = await generateNextExpenseVoucherNo(tx);

      if (input.safeId) {
        const [safe] = await tx
          .select()
          .from(safes)
          .where(eq(safes.id, input.safeId))
          .limit(1);

        if (safe) {
          const before = Number(safe.currentBalance ?? 0);
          const after = Number((before - amount).toFixed(2));
          await tx
            .update(safes)
            .set({ currentBalance: after })
            .where(eq(safes.id, safe.id));

          if (actor?.id) {
            await tx.insert(safeTransactions).values({
              safeId: safe.id,
              userId: actor.id,
              type: "EXPENSE",
              amount,
              balanceBefore: before,
              balanceAfter: after,
              notes: `[مصروف: ${category.name}] ${description}`,
            });
          }
        }
      }

      await tx.insert(expenses).values({
        voucherNo,
        amount,
        description,
        categoryId: category.id,
        safeId: input.safeId || null,
        recordedById: actor?.id ?? null,
      });
    });

    revalidatePath("/dashboard/hr/payroll");
    revalidatePath("/dashboard/invoices/expenses");
    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to record employee payment:", error);
    throw new Error("تعذر تسجيل الدفعة المالية للموظف");
  }
}
