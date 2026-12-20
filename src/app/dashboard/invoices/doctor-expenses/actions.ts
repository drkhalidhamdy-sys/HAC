'use server';

import { db } from "@/db/index.ts";
import { doctors, expenseCategories, expenses, safes } from "@/db/schema.ts";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { generateNextExpenseVoucherNo } from "@/lib/expense-voucher";
import { resolveServerActionUser } from "@/lib/server-action-auth";

export async function recordDoctorExpenseAction(input: {
  doctorId: string;
  safeId: string;
  title: string;
  totalAmount: number;
  centerSharePercent: number;
  notes?: string;
  authToken?: string;
}) {
  const total = Number(input.totalAmount || 0);
  if (total <= 0) throw new Error("يرجى إدخال مبلغ صحيح أكبر من الصفر");

  const centerPct = Math.min(100, Math.max(0, Number(input.centerSharePercent || 0)));
  const centerAmount = Number(((total * centerPct) / 100).toFixed(2));
  const doctorAmount = Number((total - centerAmount).toFixed(2));
  const actor = await resolveServerActionUser(input.authToken);

  try {
    const [doctor] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, input.doctorId))
      .limit(1);
    const docName = doctor?.fullName || "طبيب";

    const [existingCat] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.name, "مصروفات أطباء وعيادات"))
      .limit(1);

    let category = existingCat;
    if (!category) {
      const [createdCat] = await db
        .insert(expenseCategories)
        .values({ name: "مصروفات أطباء وعيادات" })
        .returning();
      category = createdCat;
    }

    const description = `[DOC_EXP:${input.doctorId}|CENTER:${centerAmount}|DOC:${doctorAmount}|PCT:${centerPct}%] ${input.title} - د. ${docName}${input.notes ? ` (${input.notes})` : ""}`;
    const voucherNo = await generateNextExpenseVoucherNo(db);

    await db.insert(expenses).values({
      voucherNo,
      amount: total,
      description,
      categoryId: category.id,
      safeId: input.safeId || null,
      recordedById: actor?.id ?? null,
    });

    if (input.safeId) {
      await db
        .update(safes)
        .set({ currentBalance: sql`${safes.currentBalance} - ${total}` })
        .where(eq(safes.id, input.safeId));
    }

    revalidatePath("/dashboard/invoices/expenses");
    revalidatePath("/dashboard/invoices/doctor-expenses");
    revalidatePath("/dashboard/doctors/statement");
    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard");

    return { success: true, centerAmount, doctorAmount };
  } catch (error) {
    console.error("Failed to record doctor expense:", error);
    throw new Error("تعذر تسجيل مصروف الطبيب");
  }
}

export async function recordDoctorPayoutAction(input: {
  doctorId: string;
  safeId: string;
  amount: number;
  notes?: string;
  authToken?: string;
}) {
  const amount = Number(input.amount || 0);
  if (amount <= 0) throw new Error("يرجى إدخال مبلغ صحيح");

  const actor = await resolveServerActionUser(input.authToken);

  try {
    const [doctor] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, input.doctorId))
      .limit(1);
    const docName = doctor?.fullName || "طبيب";

    const [existingCat] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.name, "دفعات ومستحقات أطباء"))
      .limit(1);

    let category = existingCat;
    if (!category) {
      const [createdCat] = await db
        .insert(expenseCategories)
        .values({ name: "دفعات ومستحقات أطباء" })
        .returning();
      category = createdCat;
    }

    const voucherNo = await generateNextExpenseVoucherNo(db);

    await db.insert(expenses).values({
      voucherNo,
      amount,
      description: `[DOC_PAYOUT:${input.doctorId}] صرف مستحقات د. ${docName}${input.notes ? ` - ${input.notes}` : ""}`,
      categoryId: category.id,
      safeId: input.safeId || null,
      recordedById: actor?.id ?? null,
    });

    if (input.safeId) {
      await db
        .update(safes)
        .set({ currentBalance: sql`${safes.currentBalance} - ${amount}` })
        .where(eq(safes.id, input.safeId));
    }

    revalidatePath("/dashboard/invoices/expenses");
    revalidatePath("/dashboard/doctors/statement");
    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to record doctor payout:", error);
    throw new Error("تعذر صرف مستحقات الطبيب");
  }
}
