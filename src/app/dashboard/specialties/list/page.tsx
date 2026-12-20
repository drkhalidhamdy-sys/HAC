import { db } from '@/db/index.ts';
import { specialties, users } from '@/db/schema.ts';
import { asc, eq } from 'drizzle-orm';
import SpecialtiesClient from '../SpecialtiesClient';

export const dynamic = 'force-dynamic';

export default async function SpecialtiesPage() {
  let adminUser: { id: string } | undefined;
  let specialtyRows: any[] = [];

  try {
    const [adminRows, specs] = await Promise.all([
      db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'SUPER_ADMIN'))
        .limit(1),
      db.query.specialties.findMany({
        with: {
          doctors: true,
          services: true,
        },
        orderBy: [asc(specialties.name)],
      }),
    ]);

    adminUser = adminRows[0];
    if (!adminUser) {
      [adminUser] = await db.select({ id: users.id }).from(users).limit(1);
    }
    specialtyRows = specs;
  } catch (error) {
    console.error('SpecialtiesPage query error:', error);
  }

  return (
    <SpecialtiesClient
      specialties={specialtyRows.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description || '',
        isActive: Boolean(s.isActive),
        doctorsCount: s.doctors?.length ?? 0,
        servicesCount: s.services?.length ?? 0,
      }))}
      currentUserId={adminUser?.id || ''}
    />
  );
}