'use server';

import { db } from "@/db/index.ts";
import { invoices, patients, safes } from "@/db/schema.ts";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { lockDoctorInvoiceEarnings } from "@/lib/doctor-earnings";
import {
  generateNextInvoiceNumber,
  generateNextPatientFileNumber,
} from "@/lib/numbering";

export async function createInvoiceAction(input: {
  patientId?: string;
  patientName: string;
  doctorId?: string;
  safeId?: string;
  paymentMethod: string;
  discount: number;
  paidAmount: number;
  notes?: string;
  items: { name: string; qty: number; price: number }[];
}) {
  const validItems = input.items.filter((i) => i.name.trim() && i.price >= 0 && i.qty > 0);
  if (validItems.length === 0) throw new Error("يرجى إضافة خدمة أو بند واحد على الأقل للفاتورة");

  const subtotal = validItems.reduce((sum, i) => sum + i.qty * i.price, 0);
  const discount = Math.max(0, Number(input.discount || 0));
  const totalAmount = Math.max(0, subtotal - discount);
  const paidAmount = Math.max(0, Number(input.paidAmount || 0));
  const status = paidAmount >= totalAmount ? "PAID" : paidAmount > 0 ? "PARTIAL" : "UNPAID";

  try {
    let patientId = input.patientId;
    if (!patientId && input.patientName.trim()) {
      const rand = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const fileNumber = await generateNextPatientFileNumber(db);
      const [createdPatient] = await db
        .insert(patients)
        .values({
          fullName: input.patientName.trim(),
          fileNumber,
          phone: `010${rand.slice(-8)}`,
        })
        .returning();
      patientId = createdPatient.id;
    }

    if (!patientId) {
      throw new Error("يرجى اختيار مريض أو إدخال اسم المريض");
    }

    const itemsSummary = validItems.map((i) => `${i.name} (${i.qty}×${i.price})`).join(" | ");
    const combinedNotes = [
      input.patientName ? `المريض: ${input.patientName}` : "",
      input.paymentMethod ? `طريقة الدفع: ${input.paymentMethod}` : "",
      itemsSummary,
      input.notes,
    ]
      .filter(Boolean)
      .join(" — ");

    const invoiceNumber = await generateNextInvoiceNumber(db);
    const [createdInvoice] = await db
      .insert(invoices)
      .values({
        invoiceNumber,
        patientId,
        doctorId: input.doctorId || null,
        subtotal,
        discount,
        totalAmount,
        paidAmount,
        status,
        notes: combinedNotes,
      })
      .returning();

    if (paidAmount > 0 && input.safeId) {
      await db
        .update(safes)
        .set({ currentBalance: sql`${safes.currentBalance} + ${paidAmount}` })
        .where(eq(safes.id, input.safeId));
    }

    if (createdInvoice.status === "PAID") {
      await lockDoctorInvoiceEarnings(db, createdInvoice.id);
    }

    revalidatePath("/dashboard/invoices");
    revalidatePath("/dashboard/safes");
    revalidatePath("/dashboard/doctors/statement");
    revalidatePath("/dashboard/finance/statements");
    revalidatePath("/dashboard");

    return { success: true, id: createdInvoice.id };
  } catch (error) {
    console.error("Failed to create invoice:", error);
    throw error instanceof Error ? error : new Error("تعذر إنشاء الفاتورة");
  }
}
