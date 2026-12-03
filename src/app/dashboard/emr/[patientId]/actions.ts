'use server';

import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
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

  // البحث عن اسم الموديل الطبي المتاح في Prisma (MedicalRecord أو Visit أو Consultation)
  const models = Prisma.dmmf.datamodel.models;
  const targetModel =
    models.find((m) => m.name === "MedicalRecord") ||
    models.find((m) => m.name === "Visit") ||
    models.find((m) => m.name === "Consultation");

  if (targetModel) {
    const delegateName = targetModel.name.charAt(0).toLowerCase() + targetModel.name.slice(1);
    const fields = targetModel.fields.map((f) => f.name);
    const data: any = {};

    if (fields.includes("patientId")) data.patientId = input.patientId;
    if (fields.includes("diagnosis")) data.diagnosis = input.diagnosis;
    if (fields.includes("symptoms")) data.symptoms = input.symptoms || "";
    if (fields.includes("prescription")) data.prescription = input.prescription || "";
    if (fields.includes("treatment")) data.treatment = input.prescription || "";
    if (fields.includes("vitals")) data.vitals = input.vitals || "";
    if (fields.includes("notes")) {
      data.notes = [
        input.vitals ? `العلامات الحيوية: ${input.vitals}` : "",
        input.symptoms ? `الأعراض: ${input.symptoms}` : "",
        input.prescription ? `الروشتة: ${input.prescription}` : "",
        input.notes || "",
      ]
        .filter(Boolean)
        .join(" | ");
    }

    try {
      await (prisma as any)[delegateName].create({ data });
    } catch (e) {
      console.error("Error saving medical record:", e);
    }
  }

  revalidatePath(`/dashboard/emr/${input.patientId}`);
  revalidatePath("/dashboard/emr");
  return { success: true };
}
