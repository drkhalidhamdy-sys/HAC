import { prisma } from '@/lib/security';
import SpecialtiesClient from './SpecialtiesClient';

export const dynamic = 'force-dynamic';

export default async function SpecialtiesPage() {
  const [adminUser, specialties, services]: [any, any[], any[]] = await Promise.all([
    prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } }),
    prisma.specialty.findMany({
      include: {
        _count: { select: { doctors: true, services: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.service.findMany({
      include: { specialty: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return (
    <SpecialtiesClient
      specialties={specialties.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description || '',
        isActive: s.isActive,
        doctorsCount: s._count?.doctors ?? 0,
        servicesCount: s._count?.services ?? 0,
      }))}
      services={services.map((srv) => ({
        id: srv.id,
        name: srv.name,
        specialtyId: srv.specialtyId,
        specialtyName: srv.specialty?.name || '-',
        price: Number(srv.price || 0),
        type: srv.type || 'خدمة طبية',
        isActive: srv.isActive,
      }))}
      currentUserId={adminUser?.id || ''}
    />
  );
}