'use server';

import { db } from "@/db/index.ts";
import { expenseCategories, expenses, invoices, safes, shiftClosings } from "@/db/schema.ts";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { generateNextExpenseVoucherNo } from "@/lib/expense-voucher";
import { resolveServerActionUser } from "@/lib/server-action-auth";
import { canUserCreateRefundServer } from "@/lib/role-templates";
import { reverseDoctorInvoiceEarnings } from "@/lib/doctor-earnings";
import { logAudit } from "@/lib/security";

export async function createSafeAction(name: string, initialBalance: number) {
  try {
    await db.insert(safes).values({
      name: name.trim(),
      currentBalance: Number(initialBalance || 0),
      isActive: true,
    });
    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard/invoices");
    return { success: true };
  } catch (error) {
    console.error("Failed to create safe:", error);
    throw new Error("تعذر إنشاء الخزينة");
  }
}

export async function recordExpenseAction(input: {
  category: string;
  amount: number;
  description: string;
  safeId: string;
  authToken?: string;
}) {
  try {
    const actor = await resolveServerActionUser(input.authToken);
    const [existingCat] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.name, input.category))
      .limit(1);

    let category = existingCat;
    if (!category) {
      const [createdCat] = await db
        .insert(expenseCategories)
        .values({ name: input.category })
        .returning();
      category = createdCat;
    }

    const voucherNo = await generateNextExpenseVoucherNo(db);

    await db.insert(expenses).values({
      voucherNo,
      categoryId: category.id,
      amount: Number(input.amount || 0),
      description: input.description,
      safeId: input.safeId || null,
      recordedById: actor?.id ?? null,
    });

    if (input.safeId) {
      await db
        .update(safes)
        .set({ currentBalance: sql`${safes.currentBalance} - ${Number(input.amount || 0)}` })
        .where(eq(safes.id, input.safeId));
    }

    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard/invoices/expenses");
    revalidatePath("/dashboard/invoices");
    revalidatePath("/dashboard/finance");
    return { success: true };
  } catch (error) {
    console.error("Failed to record expense:", error);
    throw new Error("تعذر تسجيل المصروف");
  }
}

export async function refundInvoiceAction(input: {
  invoiceId: string;
  safeId: string;
  reason: string;
  authToken?: string;
}) {
  try {
    const actor = await resolveServerActionUser(input.authToken);
    if (!actor) {
      throw new Error("غير مصرح بتنفيذ المرتجع — يرجى تسجيل الدخول أولاً");
    }

    const allowedToRefund = await canUserCreateRefundServer(
      actor.role,
      actor.permissions
    );
    if (!allowedToRefund) {
      await logAudit({
        userId: actor.id,
        action: "BLOCKED_UNAUTHORIZED_REFUND",
        entity: "Invoice",
        entityId: input.invoiceId || "unknown",
        newData: { role: actor.role, source: "refundInvoiceAction" },
      }).catch(() => {});
      throw new Error("ليس لديك صلاحية إرجاع الفواتير واعتماد المرتجعات المالية");
    }

    const [inv] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.id, input.invoiceId))
      .limit(1);

    if (!inv) throw new Error("الفاتورة غير موجودة");
    if (inv.status === "REFUNDED" || inv.status === "CANCELLED") {
      throw new Error("هذه الفاتورة مرتجعة أو ملغاة بالفعل");
    }

    const refundAmount = Number(inv.paidAmount || 0);
    const trimmedReason = String(input.reason || "").trim();
    if (!trimmedReason) {
      throw new Error("سبب المرتجع إلزامي");
    }

    await db
      .update(invoices)
      .set({
        status: "REFUNDED",
        paidAmount: 0,
        notes: `${inv.notes || ""} | مرتجع (${refundAmount} ج.م): ${trimmedReason}`,
      })
      .where(eq(invoices.id, input.invoiceId));

    if (input.safeId && refundAmount > 0) {
      await db
        .update(safes)
        .set({ currentBalance: sql`${safes.currentBalance} - ${refundAmount}` })
        .where(eq(safes.id, input.safeId));
    }

    await reverseDoctorInvoiceEarnings(db, inv.id, trimmedReason);
    await logAudit({
      userId: actor.id,
      action: "REFUND_INVOICE",
      entity: "Invoice",
      entityId: inv.id,
      oldData: { status: inv.status, paidAmount: inv.paidAmount },
      newData: { status: "REFUNDED", refundAmount, reason: trimmedReason },
    });

    revalidatePath("/dashboard/treasury");
    revalidatePath("/dashboard/invoices");
    revalidatePath("/dashboard/invoices/list");
    revalidatePath("/dashboard/invoices/daily-report");
    revalidatePath("/dashboard/doctors/statement");
    return { success: true, refundAmount };
  } catch (error) {
    console.error("Failed to refund invoice:", error);
    throw error instanceof Error ? error : new Error("تعذر تنفيذ المرتجع");
  }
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
  try {
    const variance = input.actualCash - input.netBalance;
    await db.insert(shiftClosings).values({
      safeId: input.safeId || null,
      totalIncome: input.totalIncome,
      totalExpenses: input.totalExpenses,
      totalRefunds: input.totalRefunds,
      netBalance: input.netBalance,
      actualCash: input.actualCash,
      variance,
      notes: input.notes,
    });

    revalidatePath("/dashboard/treasury");
    return { success: true, variance };
  } catch (error) {
    console.error("Failed to close shift:", error);
    throw new Error("تعذر إغلاق الوردية");
  }
}
