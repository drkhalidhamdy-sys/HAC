import ConsultationWorkspaceClient from './ConsultationWorkspaceClient';

export const dynamic = 'force-dynamic';

export default async function ConsultationPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; appointmentId?: string; patientId?: string }>;
}) {
  const params = await searchParams;
  const initialAppointmentId = params.id || params.appointmentId || '';
  const initialPatientId = params.patientId || '';

  return (
    <ConsultationWorkspaceClient
      initialAppointmentId={initialAppointmentId}
      initialPatientId={initialPatientId}
    />
  );
}
