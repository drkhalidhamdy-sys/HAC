import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { doctors, patientConsents, patients } from '@/db/schema.ts';
import ConsentsClient from './ConsentsClient';

export const dynamic = 'force-dynamic';

export default async function PatientConsentsPage() {
  const [consentRows, patientRows, doctorRows] = await Promise.all([
    db
      .select({
        id: patientConsents.id,
        patientId: patientConsents.patientId,
        patientName: patients.fullName,
        patientFileNumber: patients.fileNumber,
        patientPhone: patients.phone,
        doctorId: patientConsents.doctorId,
        doctorName: doctors.fullName,
        consentType: patientConsents.consentType,
        title: patientConsents.title,
        procedureName: patientConsents.procedureName,
        status: patientConsents.status,
        signedByName: patientConsents.signedByName,
        signerRelation: patientConsents.signerRelation,
        witnessName: patientConsents.witnessName,
        signedAt: patientConsents.signedAt,
        notes: patientConsents.notes,
        createdAt: patientConsents.createdAt,
      })
      .from(patientConsents)
      .leftJoin(patients, eq(patientConsents.patientId, patients.id))
      .leftJoin(doctors, eq(patientConsents.doctorId, doctors.id))
      .orderBy(desc(patientConsents.createdAt)),
    db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        phone: patients.phone,
      })
      .from(patients)
      .orderBy(asc(patients.fullName)),
    db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
      })
      .from(doctors)
      .orderBy(asc(doctors.fullName)),
  ]);

  return (
    <ConsentsClient
      initialItems={consentRows.map((r) => ({
        id: r.id,
        patientId: r.patientId,
        patientName: r.patientName || 'مريض غير محدد',
        patientFileNumber: r.patientFileNumber || '',
        patientPhone: r.patientPhone || '',
        doctorId: r.doctorId || '',
        doctorName: r.doctorName || 'غير محدد',
        consentType: r.consentType,
        title: r.title,
        procedureName: r.procedureName || '',
        status: r.status,
        signedByName: r.signedByName || '',
        signerRelation: r.signerRelation || 'المريض نفسه',
        witnessName: r.witnessName || '',
        signedAt: r.signedAt ? r.signedAt.toISOString().slice(0, 10) : '',
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))}
      patients={patientRows}
      doctors={doctorRows}
    />
  );
}
