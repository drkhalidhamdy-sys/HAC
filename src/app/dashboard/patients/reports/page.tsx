import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { appointments, invoices, patients, specialties } from '@/db/schema.ts';
import PatientReportsClient from './PatientReportsClient';

export const dynamic = 'force-dynamic';

export default async function PatientReportsPage() {
  const [patientRows, appointmentRows, invoiceRows, specialtyRows] =
    await Promise.all([
      db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          fileNumber: patients.fileNumber,
          phone: patients.phone,
          gender: patients.gender,
          leadSource: patients.leadSource,
          loyaltyPoints: patients.loyaltyPoints,
          createdAt: patients.createdAt,
        })
        .from(patients)
        .orderBy(desc(patients.createdAt)),
      db
        .select({
          id: appointments.id,
          patientId: appointments.patientId,
          specialtyName: specialties.name,
          status: appointments.status,
          appointmentDate: appointments.appointmentDate,
        })
        .from(appointments)
        .leftJoin(specialties, eq(appointments.specialtyId, specialties.id)),
      db
        .select({
          id: invoices.id,
          patientId: invoices.patientId,
          specialtyName: specialties.name,
          totalAmount: invoices.totalAmount,
          paidAmount: invoices.paidAmount,
          status: invoices.status,
          createdAt: invoices.createdAt,
        })
        .from(invoices)
        .leftJoin(specialties, eq(invoices.specialtyId, specialties.id)),
      db
        .select({ name: specialties.name })
        .from(specialties)
        .orderBy(asc(specialties.name)),
    ]);

  return (
    <PatientReportsClient
      patients={patientRows.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        fileNumber: p.fileNumber,
        phone: p.phone,
        gender: p.gender || '',
        leadSource: p.leadSource || '',
        loyaltyPoints: Number(p.loyaltyPoints || 0),
        createdDate: p.createdAt ? p.createdAt.toISOString().slice(0, 10) : '',
      }))}
      appointments={appointmentRows.map((a) => ({
        id: a.id,
        patientId: a.patientId,
        specialtyName: a.specialtyName || 'عام',
        status: a.status,
        date: a.appointmentDate ? a.appointmentDate.toISOString().slice(0, 10) : '',
      }))}
      invoices={invoiceRows.map((i) => ({
        id: i.id,
        patientId: i.patientId,
        specialtyName: i.specialtyName || 'عام',
        totalAmount: Number(i.totalAmount || 0),
        paidAmount: Number(i.paidAmount || 0),
        status: i.status,
        date: i.createdAt ? i.createdAt.toISOString().slice(0, 10) : '',
      }))}
      specialties={specialtyRows.map((s) => s.name).filter(Boolean)}
    />
  );
}
