import { prisma } from '@/lib/security';
import DoctorsClient from './DoctorsClient';

export const dynamic = 'force-dynamic';

export default async function DoctorsPage() {
  const [adminUser, doctors, specialties] = await Promise.all([
    prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } }),
    prisma.doctor.findMany({
      include: {
        specialty: true,
        serviceRates: { take: 1 },
      },
    }),
    prisma.specialty.findMany({
      orderBy: { name: 'asc' },
    }),
  ]);

  const serializedDoctors = doctors.map((d: any) => {
    const defaultRate = d.serviceRates?.[0];
    return {
      id: d.id,
      fullName: d.fullName,
      phone: d.phone || '',
      specialtyId: d.specialtyId || '',
      specialtyName: d.specialty?.name || 'غير محدد',
      commissionType: defaultRate?.commissionType || 'PERCENTAGE',
      commissionValue: Number(defaultRate?.commissionValue || 0),
      isActive: d.isActive ?? true,
    };
  });

  return (
    <DoctorsClient
      initialDoctors={serializedDoctors}
      specialties={specialties.map((s) => ({ id: s.id, name: s.name }))}
      currentUserId={adminUser?.id || ''}
    />
  );
}