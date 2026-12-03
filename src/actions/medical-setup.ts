'use server';

import { prisma, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

// 1. جلب جميع التخصصات مع الخدمات التابعة لها وعدد الأطباء
export async function getSpecialtiesWithDetails() {
  return await prisma.specialty.findMany({
    include: {
      services: {
        where: { isActive: true },
        orderBy: { name: 'asc' },
      },
      _count: {
        select: { doctors: true, appointments: true },
      },
    },
    orderBy: { name: 'asc' },
  });
}

// 2. إضافة تخصص طبي جديد
export async function createSpecialty(data: {
  name: string;
  code?: string;
  description?: string;
  userId: string;
}) {
  if (!data.name.trim()) {
    throw new Error('اسم التخصص مطلوب.');
  }

  const specialty = await prisma.specialty.create({
    data: {
      name: data.name.trim(),
    },
  });

  await logAudit({
    userId: data.userId,
    action: 'CREATE_SPECIALTY',
    entity: 'Specialty',
    entityId: specialty.id,
    newData: specialty,
  });

  revalidatePath('/dashboard/specialties');
  return specialty;
}

// 3. إضافة خدمة طبية (مربوطة إلزامياً بتخصص طبي)
export async function createService(data: {
  name: string;
  code: string;
  specialtyId: string;
  price: number;
  durationMins?: number;
  userId: string;
}) {
  if (!data.specialtyId) {
    throw new Error('خطأ أمني: لا يمكن إضافة خدمة طبية بدون ربطها بتخصص طبي محدد.');
  }

  const specialtyExists = await prisma.specialty.findUnique({
    where: { id: data.specialtyId },
  });

  if (!specialtyExists || !specialtyExists.isActive) {
    throw new Error('التخصص الطبي المختار غير موجود أو غير نشط.');
  }

  if (data.price < 0) {
    throw new Error('سعر الخدمة لا يمكن أن يكون بالسالب.');
  }

  const service = await prisma.service.create({
    data: {
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      specialtyId: data.specialtyId,
      price: data.price,
    },
  });

  await logAudit({
    userId: data.userId,
    action: 'CREATE_SERVICE',
    entity: 'Service',
    entityId: service.id,
    newData: service,
  });

  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/services');
 return {
  ...service,
  price: Number(service.price),
};
}