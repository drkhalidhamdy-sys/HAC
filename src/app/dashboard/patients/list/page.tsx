import { getPatients } from '@/actions/patients';
import { prisma } from '@/lib/security';
import PatientsClient from './PatientsClient';

export const dynamic = 'force-dynamic';

export default async function PatientsPage() {
  const adminUser = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN' },
  });

  const patients = await getPatients();

  const serializedPatients = patients.map((p) => ({
    id: p.id,
    fileNumber: p.fileNumber,
    fullName: p.fullName,
    phone: p.phone,
    gender: p.gender,
    allergies: p.allergies,
    medicalHistory: p.chronicDiseases,
    _count: p._count,
  }));

  return (
    <PatientsClient
      initialPatients={serializedPatients}
      currentUserId={adminUser?.id || ''}
    />
  );
}
