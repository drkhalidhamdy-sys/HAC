'use server';

import { prisma } from "@/lib/security";
import { revalidatePath } from "next/cache";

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
  await prisma.consultation.upsert({
    where: { appointmentId: data.appointmentId },
    update: {
      vitals: data.vitals,
      complaint: data.complaint,
      diagnosis: data.diagnosis,
      prescription: data.prescription,
      notes: data.notes,
    },
    create: {
      appointmentId: data.appointmentId,
      patientId: data.patientId,
      doctorId: data.doctorId,
      vitals: data.vitals,
      complaint: data.complaint,
      diagnosis: data.diagnosis,
      prescription: data.prescription,
      notes: data.notes,
    },
  });

  await prisma.appointment.update({
    where: { id: data.appointmentId },
    data: { status: "COMPLETED" },
  });

  if (data.selectedServiceIds && data.selectedServiceIds.length > 0) {
    const services = await prisma.service.findMany({
      where: { id: { in: data.selectedServiceIds } },
    });
    const total = services.reduce((acc, s: any) => acc + Number(s.price || 0), 0);

    if (total > 0) {
      await prisma.invoice.create({
        data: {
          invoiceNumber: "INV-" + Date.now().toString().slice(-6),
          patientId: data.patientId,
          doctorId: data.doctorId,
          totalAmount: total,
          netAmount: total,
          paidAmount: 0,
          status: "UNPAID",
          notes: "خدمات محولة من عيادة الطبيب: " + services.map((s: any) => s.name).join(" + "),
        } as any,
      });
    }
  }

  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard/invoices");
  revalidatePath("/dashboard/consultation");
  return { success: true };
}
