import { getAppointmentsData } from '@/actions/operations';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { eq } from 'drizzle-orm';
import AppointmentsClient from '../AppointmentsClient';

export const dynamic = 'force-dynamic';

export default async function AppointmentsPage() {
  let adminUser: { id: string } | undefined;
  try {
    [adminUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'))
      .limit(1);
    if (!adminUser) {
      [adminUser] = await db.select({ id: users.id }).from(users).limit(1);
    }
  } catch (error) {
    console.error('AppointmentsPage adminUser lookup failed:', error);
  }

  const { appointments, patients, doctors, specialties } = await getAppointmentsData();

  const serializedAppointments = appointments.map((a) => {
    const invItems = (a.invoice as { items?: { service?: { name?: string } | null }[] } | null)?.items || [];
    const serviceNames = invItems
      .map((item) => item.service?.name?.trim() || '')
      .filter(Boolean);

    return {
      id: a.id,
      appointmentDate: a.appointmentDate.toISOString(),
      timeSlot: a.timeSlot,
      type: a.type,
      status: a.status,
      notes: a.notes,
      serviceNames,
      patient: {
        id: a.patient.id,
        fullName: a.patient.fullName,
        fileNumber: a.patient.fileNumber,
        phone: a.patient.phone,
      },
      doctor: {
        id: a.doctor.id,
        fullName: a.doctor.fullName,
      },
      specialty: {
        id: a.specialty.id,
        name: a.specialty.name,
      },
      invoice: a.invoice ? { id: a.invoice.id, invoiceNumber: a.invoice.invoiceNumber } : null,
    };
  });

  return (
    <AppointmentsClient
      initialAppointments={serializedAppointments}
      patients={patients.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        fileNumber: p.fileNumber,
      }))}
      doctors={doctors.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialtyId: d.specialtyId,
      }))}
      specialties={specialties.map((s) => ({ id: s.id, name: s.name }))}
      currentUserId={adminUser?.id || ''}
    />
  );
}
