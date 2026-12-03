'use server';

import { prisma } from "@/lib/security";
import { revalidatePath } from "next/cache";

export async function updateAppointmentStatusAction(appointmentId: string, status: string) {
  await (prisma as any).appointment.update({
    where: { id: appointmentId },
    data: { status },
  });

  revalidatePath("/dashboard/appointments/waiting-list");
  revalidatePath("/dashboard/appointments/reception-log");
  revalidatePath("/dashboard/appointments/booking");
  revalidatePath("/dashboard");
  return { success: true };
}
