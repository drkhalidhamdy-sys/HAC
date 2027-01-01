import { getPatients } from '@/actions/patients';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { eq } from 'drizzle-orm';
import { unifyPatientFileNumbers } from '@/lib/patient-numbering-unify';
import PatientsClient from './PatientsClient';

export const dynamic = 'force-dynamic';

export default async function PatientsPage() {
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
    console.error('PatientsPage adminUser lookup failed:', error);
  }

  try {
    await unifyPatientFileNumbers({ onlyWhenMixed: true });
  } catch (error) {
    console.error('PatientsPage numbering unification check failed:', error);
  }

  const patients = await getPatients();

  const serializedPatients = patients.map((p) => ({
    id: p.id,
    fileNumber: p.fileNumber,
    fullName: p.fullName,
    phone: p.phone,
    gender: p.gender,
    birthDate: p.birthDate ? new Date(p.birthDate).toISOString().slice(0, 10) : '',
    nationalId: p.nationalId || '',
    address: p.address || '',
    leadSource: p.leadSource || '',
    allergies: p.allergies,
    medicalHistory: p.chronicDiseases,
    totalBilled: p.totalBilled ?? 0,
    totalPaid: p.totalPaid ?? 0,
    balanceDue: p.balanceDue ?? 0,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
    _count: p._count,
  }));

  return (
    <PatientsClient
      initialPatients={serializedPatients}
      currentUserId={adminUser?.id || ''}
    />
  );
}
