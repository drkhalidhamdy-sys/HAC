'use server';

import { db } from "@/db/index.ts";
import { appointments } from "@/db/schema.ts";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export async function updateAppointmentStatusAction(appointmentId: string, status: string) {
  try {
    await db
      .update(appointments)
      .set({ status })
      .where(eq(appointments.id, appointmentId));

    revalidatePath("/dashboard/appointments/waiting-list");
    revalidatePath("/dashboard/appointments/reception-log");
    revalidatePath("/dashboard/appointments/booking");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to update appointment status:", error);
    throw new Error("تعذر تحديث حالة الموعد");
  }
}
