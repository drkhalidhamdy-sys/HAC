'use server';

import { db } from "@/db/index.ts";
import { appointments, consultations, invoices, services } from "@/db/schema.ts";
import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { generateNextInvoiceNumber } from "@/lib/numbering";

export async function saveConsultationAction(data: {
  appointmentId: string;
  patientId: string;
  doctorId: string;
  vitals: string;
  complaint: string;
  diagnosis: string;
  prescription: string;
  notes: string;
  selectedServiceIds: string[];
}) {
  try {
    await db
      .insert(consultations)
      .values({
        appointmentId: data.appointmentId,
        patientId: data.patientId,
        doctorId: data.doctorId,
        vitals: data.vitals,
        complaint: data.complaint,
        diagnosis: data.diagnosis,
        prescription: data.prescription,
        notes: data.notes,
      })
      .onConflictDoUpdate({
        target: consultations.appointmentId,
        set: {
          vitals: data.vitals,
          complaint: data.complaint,
          diagnosis: data.diagnosis,
          prescription: data.prescription,
          notes: data.notes,
          updatedAt: new Date(),
        },
      });

    await db
      .update(appointments)
      .set({ status: "COMPLETED" })
      .where(eq(appointments.id, data.appointmentId));

    if (data.selectedServiceIds && data.selectedServiceIds.length > 0) {
      const selectedServices = await db
        .select()
        .from(services)
        .where(inArray(services.id, data.selectedServiceIds));

      const total = selectedServices.reduce((acc, s) => acc + Number(s.price || 0), 0);

      if (total > 0) {
        const invoiceNumber = await generateNextInvoiceNumber(db);
        await db.insert(invoices).values({
          invoiceNumber,
          patientId: data.patientId,
          doctorId: data.doctorId,
          subtotal: total,
          totalAmount: total,
          paidAmount: 0,
          status: "UNPAID",
          notes: "خدمات محولة من عيادة الطبيب: " + selectedServices.map((s) => s.name).join(" + "),
        });
      }
    }

    revalidatePath("/dashboard/appointments");
    revalidatePath("/dashboard/invoices");
    revalidatePath("/dashboard/consultation");
    return { success: true };
  } catch (error) {
    console.error("Failed to save consultation:", error);
    throw new Error("تعذر حفظ بيانات الكشف الطبي");
  }
}
