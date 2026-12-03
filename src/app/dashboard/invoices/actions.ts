'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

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

  const invModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "Invoice");
  const fields = invModel?.fields.map((f) => f.name) || [];

  // التأكد من وجود مريض (أو إنشاء سجل سريع إذا كُتب اسم جديد)
  let patientId = input.patientId;
  if (!patientId && input.patientName.trim()) {
    try {
      const pModel = Prisma.dmmf.datamodel.models.find((m) => m.name === "Patient");
      const pFields = pModel?.fields.map((f) => f.name) || [];
      const pData: any = {};
      if (pFields.includes("name")) pData.name = input.patientName.trim();
      if (pFields.includes("fullName")) pData.fullName = input.patientName.trim();
      if (pFields.includes("phone")) pData.phone = "01000000000";
      const createdPatient = await (prisma as any).patient.create({ data: pData });
      patientId = createdPatient.id;
    } catch {}
  }

  const invData: any = {};
  if (fields.includes("invoiceNumber")) invData.invoiceNumber = "INV-" + Date.now().toString().slice(-6);
  if (fields.includes("patientId") && patientId) invData.patientId = patientId;
  if (fields.includes("doctorId") && input.doctorId) invData.doctorId = input.doctorId;
  if (fields.includes("subtotal")) invData.subtotal = subtotal;
  if (fields.includes("discount")) invData.discount = discount;
  if (fields.includes("total")) invData.total = totalAmount;
  if (fields.includes("totalAmount")) invData.totalAmount = totalAmount;
  if (fields.includes("paidAmount")) invData.paidAmount = paidAmount;
  if (fields.includes("status")) invData.status = status;
  if (fields.includes("paymentMethod")) invData.paymentMethod = input.paymentMethod;
  if (fields.includes("notes")) {
    const itemsSummary = validItems.map((i) => `${i.name} (${i.qty}×${i.price})`).join(" | ");
    invData.notes = [input.patientName ? `المريض: ${input.patientName}` : "", itemsSummary, input.notes].filter(Boolean).join(" — ");
  }

  const createdInvoice = await (prisma as any).invoice.create({ data: invData });

  // إضافة المبلغ المحصل إلى رصيد الخزينة المحددة إن وجدت
  if (paidAmount > 0 && input.safeId) {
    try {
      await (prisma as any).safe.update({
        where: { id: input.safeId },
        data: { balance: { increment: paidAmount } },
      });
    } catch {}
  }

  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/safes");
  revalidatePath("/dashboard");

  return { success: true, id: createdInvoice.id };
}
