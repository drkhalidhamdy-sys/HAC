'use server';

import { db } from "@/db/index.ts";
import { consultations } from "@/db/schema.ts";
import { revalidatePath } from "next/cache";

export async function addMedicalRecordAction(input: {
  patientId: string;
  diagnosis: string;
  symptoms?: string;
  prescription?: string;
  vitals?: string;
  notes?: string;
}) {
  if (!input.diagnosis.trim()) {
    throw new Error("يرجى إدخال التشخيص الطبي");
  }

  try {
    const combinedNotes = [
      input.vitals ? `العلامات الحيوية: ${input.vitals}` : "",
      input.symptoms ? `الأعراض: ${input.symptoms}` : "",
      input.prescription ? `الروشتة: ${input.prescription}` : "",
      input.notes || "",
    ]
      .filter(Boolean)
      .join(" | ");

    await db.insert(consultations).values({
      patientId: input.patientId,
      diagnosis: input.diagnosis,
      complaint: input.symptoms || "",
      prescription: input.prescription || "",
      vitals: input.vitals || "",
      notes: combinedNotes,
    });
  } catch (e) {
    console.error("Error saving medical record:", e);
    throw new Error("تعذر حفظ السجل الطبي");
  }

  revalidatePath(`/dashboard/emr/${input.patientId}`);
  revalidatePath("/dashboard/emr");
  return { success: true };
}
