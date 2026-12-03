import { getAppointmentsData } from '@/actions/operations';
import { prisma } from '@/lib/security';
import AppointmentsClient from '../AppointmentsClient';

export const dynamic = 'force-dynamic';

export default async function AppointmentsPage() {
  const adminUser = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN' },
  });

  const { appointments, patients, doctors, specialties } = await getAppointmentsData();

  const serializedAppointments = appointments.map((a) => ({
    id: a.id,
    appointmentDate: a.appointmentDate.toISOString(),
    timeSlot: a.timeSlot,
    type: a.type,
    status: a.status,
    notes: a.notes,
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
  }));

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
