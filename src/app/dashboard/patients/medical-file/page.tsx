import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  consultations,
  doctors,
  patientMedicalEntries,
  patients,
  specialties,
} from '@/db/schema.ts';
import MedicalFileClient from './MedicalFileClient';

export const dynamic = 'force-dynamic';

export default async function PatientMedicalFilePage() {
  const [entryRows, consultationRows, patientRows, doctorRows, specialtyRows] =
    await Promise.all([
      db
        .select({
          id: patientMedicalEntries.id,
          patientId: patientMedicalEntries.patientId,
          patientName: patients.fullName,
          patientFileNumber: patients.fileNumber,
          patientPhone: patients.phone,
          doctorId: patientMedicalEntries.doctorId,
          doctorName: doctors.fullName,
          specialtyId: patientMedicalEntries.specialtyId,
          specialtyName: specialties.name,
          category: patientMedicalEntries.category,
          title: patientMedicalEntries.title,
          summary: patientMedicalEntries.summary,
          resultValue: patientMedicalEntries.resultValue,
          attachmentUrl: patientMedicalEntries.attachmentUrl,
          status: patientMedicalEntries.status,
          recordDate: patientMedicalEntries.recordDate,
          createdAt: patientMedicalEntries.createdAt,
        })
        .from(patientMedicalEntries)
        .leftJoin(patients, eq(patientMedicalEntries.patientId, patients.id))
        .leftJoin(doctors, eq(patientMedicalEntries.doctorId, doctors.id))
        .leftJoin(specialties, eq(patientMedicalEntries.specialtyId, specialties.id))
        .orderBy(desc(patientMedicalEntries.recordDate), desc(patientMedicalEntries.createdAt)),
      db
        .select({
          id: consultations.id,
          patientId: consultations.patientId,
          patientName: patients.fullName,
          patientFileNumber: patients.fileNumber,
          patientPhone: patients.phone,
          doctorId: consultations.doctorId,
          doctorName: doctors.fullName,
          specialtyId: doctors.specialtyId,
          specialtyName: specialties.name,
          complaint: consultations.complaint,
          diagnosis: consultations.diagnosis,
          prescription: consultations.prescription,
          notes: consultations.notes,
          createdAt: consultations.createdAt,
        })
        .from(consultations)
        .leftJoin(patients, eq(consultations.patientId, patients.id))
        .leftJoin(doctors, eq(consultations.doctorId, doctors.id))
        .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
        .orderBy(desc(consultations.createdAt)),
      db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          fileNumber: patients.fileNumber,
          phone: patients.phone,
          gender: patients.gender,
          allergies: patients.allergies,
          chronicDiseases: patients.chronicDiseases,
        })
        .from(patients)
        .orderBy(asc(patients.fullName)),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
        })
        .from(doctors)
        .orderBy(asc(doctors.fullName)),
      db
        .select({
          id: specialties.id,
          name: specialties.name,
        })
        .from(specialties)
        .orderBy(asc(specialties.name)),
    ]);

  const initialEntries = entryRows.map((r) => ({
    id: r.id,
    source: 'ENTRY' as const,
    patientId: r.patientId,
    patientName: r.patientName || 'مريض غير محدد',
    patientFileNumber: r.patientFileNumber || '',
    patientPhone: r.patientPhone || '',
    doctorId: r.doctorId || '',
    doctorName: r.doctorName || 'غير محدد',
    specialtyId: r.specialtyId || '',
    specialtyName: r.specialtyName || 'عام',
    category: r.category,
    title: r.title,
    summary: r.summary || '',
    resultValue: r.resultValue || '',
    attachmentUrl: r.attachmentUrl || '',
    status: r.status,
    recordDate: r.recordDate ? r.recordDate.toISOString().slice(0, 10) : '',
    createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
  }));

  const consultationEntries = consultationRows.map((c) => {
    const hasRx = Boolean(c.prescription?.trim());
    return {
      id: c.id,
      source: 'CONSULTATION' as const,
      patientId: c.patientId,
      patientName: c.patientName || 'مريض غير محدد',
      patientFileNumber: c.patientFileNumber || '',
      patientPhone: c.patientPhone || '',
      doctorId: c.doctorId || '',
      doctorName: c.doctorName || 'غير محدد',
      specialtyId: c.specialtyId || '',
      specialtyName: c.specialtyName || 'عام',
      category: hasRx ? 'PRESCRIPTION' : 'SPECIALTY_NOTE',
      title: c.diagnosis?.trim() || c.complaint?.trim() || 'كشف طبي مسجل',
      summary: [
        c.complaint ? `الشكوى: ${c.complaint}` : '',
        c.prescription ? `الروشتة: ${c.prescription}` : '',
        c.notes ? `ملاحظات: ${c.notes}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
      resultValue: '',
      attachmentUrl: '',
      status: 'REVIEWED',
      recordDate: c.createdAt ? c.createdAt.toISOString().slice(0, 10) : '',
      createdAt: c.createdAt?.toISOString() || new Date().toISOString(),
    };
  });

  return (
    <MedicalFileClient
      initialEntries={initialEntries}
      consultationEntries={consultationEntries}
      patients={patientRows.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        fileNumber: p.fileNumber,
        phone: p.phone,
        gender: p.gender || '',
        allergies: p.allergies || '',
        chronicDiseases: p.chronicDiseases || '',
      }))}
      doctors={doctorRows.map((d) => ({
        id: d.id,
        name: d.fullName,
        specialtyId: d.specialtyId,
      }))}
      specialties={specialtyRows}
    />
  );
}
