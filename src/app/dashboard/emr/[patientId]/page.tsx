import { db } from "@/db/index.ts";
import { appointments, consultations, invoices, patients } from "@/db/schema.ts";
import { desc, eq } from "drizzle-orm";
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
  let aptRows: any[] = [];
  let invoiceRows: any[] = [];

  try {
    const [[pRow], recordRows, apts, invs] = await Promise.all([
      db.select().from(patients).where(eq(patients.id, patientId)).limit(1),
      db
        .select()
        .from(consultations)
        .where(eq(consultations.patientId, patientId))
        .orderBy(desc(consultations.createdAt))
        .limit(30),
      db
        .select()
        .from(appointments)
        .where(eq(appointments.patientId, patientId))
        .limit(10),
      db
        .select()
        .from(invoices)
        .where(eq(invoices.patientId, patientId))
        .limit(10),
    ]);

    patient = pRow ? { ...pRow, name: pRow.fullName } : null;
    records = recordRows;
    aptRows = apts;
    invoiceRows = invs;
  } catch (error) {
    console.error("PatientEmrPage query error:", error);
  }

  if (!patient) {
    patient = {
      id: patientId,
      fullName: "مريض بالمركز",
      name: "مريض بالمركز",
      phone: "",
    };
  }

  return (
    <PatientEmrClient
      patient={JSON.parse(JSON.stringify(patient))}
      records={JSON.parse(JSON.stringify(records))}
      appointments={JSON.parse(JSON.stringify(aptRows))}
      invoices={JSON.parse(JSON.stringify(invoiceRows))}
    />
  );
}
