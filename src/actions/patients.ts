'use server';

import { prisma, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

// 1. جلب المرضى مع إمكانية البحث السريع بالاسم أو رقم الهاتف أو الكود
export async function getPatients(search?: string) {
  return await prisma.patient.findMany({
    where: search?.trim()
      ? {
          OR: [
            { fullName: { contains: search.trim(), mode: 'insensitive' } },
            { phone: { contains: search.trim() } },
            { fileNumber: { contains: search.trim(), mode: 'insensitive' } },
          ],
        }
      : undefined,
    include: {
      _count: {
        select: { appointments: true, invoices: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

// 2. تسجيل مريض جديد برقم ملف تلقائي
export async function createPatient(data: {
  fullName: string;
  phone: string;
  gender?: string;
  birthDate?: string;
  nationalId?: string;
  address?: string;
  medicalHistory?: string;
  allergies?: string;
  userId: string;
}) {
  if (!data.fullName.trim() || !data.phone.trim()) {
    throw new Error('اسم المريض ورقم الهاتف حقول إجبارية.');
  }

  const count = await prisma.patient.count();
  const fileNumber = `PT-${String(count + 1001).padStart(5, '0')}`;

  const patient = await prisma.patient.create({
    data: {
      fileNumber,
      fullName: data.fullName.trim(),
      phone: data.phone.trim(),
      gender: data.gender || 'MALE',
      birthDate: data.birthDate ? new Date(data.birthDate) : null,
      nationalId: data.nationalId?.trim() || null,
      address: data.address?.trim() || null,
      chronicDiseases: data.medicalHistory?.trim() || null,
      allergies: data.allergies?.trim() || null,
    },
  });

  await logAudit({
    userId: data.userId,
    action: 'CREATE_PATIENT',
    entity: 'Patient',
    entityId: patient.id,
    newData: patient,
  });

  revalidatePath('/dashboard/patients');
  return patient;
}
