import { prisma } from "@/lib/security";
import { Prisma } from "@prisma/client";
import PatientEmrClient from "./PatientEmrClient";

export const dynamic = "force-dynamic";

export default async function PatientEmrPage({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;

  let patient: any = null;
  let records: any[] = [];
  let appointments: any[] = [];
  let invoices: any[] = [];

  try {
    patient = await (prisma as any).patient.findUnique({
      where: { id: patientId },
    });
  } catch {}

  if (!patient) {
    patient = {
      id: patientId,
      name: "مريض بالمركز",
      phone: "",
    };
  }

  // جلب السجلات الطبية من الموديل المتاح في قاعدة البيانات
  const models = Prisma.dmmf.datamodel.models;
  const recordModel =
    models.find((m) => m.name === "MedicalRecord") ||
    models.find((m) => m.name === "Visit") ||
    models.find((m) => m.name === "Consultation");

  if (recordModel) {
    const delegateName = recordModel.name.charAt(0).toLowerCase() + recordModel.name.slice(1);
    const fields = recordModel.fields.map((f) => f.name);
    try {
      records = await (prisma as any)[delegateName].findMany({
        ...(fields.includes("patientId") ? { where: { patientId } } : {}),
        ...(fields.includes("createdAt") ? { orderBy: { createdAt: "desc" } } : {}),
        take: 30,
      });
    } catch {}
  }

  try {
    appointments = await (prisma as any).appointment.findMany({
      where: { patientId },
      take: 10,
    });
  } catch {}

  try {
    invoices = await (prisma as any).invoice.findMany({
      where: { patientId },
      take: 10,
    });
  } catch {}

  return (
    <PatientEmrClient
      patient={JSON.parse(JSON.stringify(patient))}
      records={JSON.parse(JSON.stringify(records))}
      appointments={JSON.parse(JSON.stringify(appointments))}
      invoices={JSON.parse(JSON.stringify(invoices))}
    />
  );
}
