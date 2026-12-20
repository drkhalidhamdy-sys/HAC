import { db } from '@/db/index.ts';
import { specialties, users } from '@/db/schema.ts';
import { asc, eq } from 'drizzle-orm';
import DoctorsClient from '../DoctorsClient';

export const dynamic = 'force-dynamic';

export default async function DoctorsPage() {
  let adminUser: { id: string } | undefined;
  let doctorRows: any[] = [];
  let specialtyRows: any[] = [];
  let systemUsers: { id: string; name: string; email: string; role: string }[] = [];

  try {
    const [adminRows, docs, specs, userRows] = await Promise.all([
      db.select({ id: users.id }).from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1),
      db.query.doctors.findMany({
        with: {
          specialty: true,
          user: true,
          serviceRates: { limit: 1 },
        },
      }),
      db.select().from(specialties).orderBy(asc(specialties.name)),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          role: users.role,
        })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.fullName)),
    ]);

    adminUser = adminRows[0];
    if (!adminUser) {
      [adminUser] = await db.select({ id: users.id }).from(users).limit(1);
    }
    doctorRows = docs;
    specialtyRows = specs;
    systemUsers = userRows.map((u) => ({
      id: u.id,
      name: u.fullName,
      email: u.email || '',
      role: u.role,
    }));
  } catch (error) {
    console.error('DoctorsPage query error:', error);
  }

  const serializedDoctors = doctorRows.map((d: any) => {
    const defaultRate = d.serviceRates?.[0];
    return {
      id: d.id,
      fullName: d.fullName,
      phone: d.phone || '',
      specialtyId: d.specialtyId || '',
      specialtyName: d.specialty?.name || 'غير محدد',
      licenseNumber: d.licenseNumber || '',
      deductConsumables: Boolean(d.deductConsumables),
      commissionType: defaultRate?.commissionType || 'PERCENTAGE',
      commissionValue: Number(defaultRate?.commissionValue || 0),
      linkedUserId: d.userId || '',
      linkedUserName: d.user?.fullName || '',
      linkedUserEmail: d.user?.email || '',
      isActive: d.isActive ?? true,
    };
  });

  return (
    <DoctorsClient
      initialDoctors={serializedDoctors}
      specialties={specialtyRows.map((s) => ({ id: s.id, name: s.name }))}
      systemUsers={systemUsers}
      currentUserId={adminUser?.id || ''}
    />
  );
}