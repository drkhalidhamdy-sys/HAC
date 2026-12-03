'use server';

import { prisma, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function createSpecialty(data: {
  name: string;
  description?: string;
  userId: string;
}) {
  if (!data.name.trim()) throw new Error('اسم التخصص مطلوب.');

  const specialty = await (prisma.specialty as any).create({
    data: {
      name: data.name.trim(),
      isActive: true,
    },
  });

  if (data.userId) {
    await logAudit({
      userId: data.userId,
      action: 'CREATE_SPECIALTY',
      entity: 'Specialty',
      entityId: specialty.id,
      newData: specialty,
    });
  }

  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/doctors');
  revalidatePath('/dashboard/appointments');
  return specialty;
}

export async function createService(data: {
  name: string;
  specialtyId: string;
  price: number;
  type: string;
  userId: string;
}) {
  if (!data.name.trim() || !data.specialtyId) {
    throw new Error('اسم الخدمة والتخصص حقول إجبارية.');
  }

  const service = await (prisma.service as any).create({
    data: {
      name: data.name.trim(),
      specialtyId: data.specialtyId,
      price: Number(data.price) || 0,
      isActive: true,
    },
  });

  if (data.userId) {
    await logAudit({
      userId: data.userId,
      action: 'CREATE_SERVICE',
      entity: 'Service',
      entityId: service.id,
      newData: service,
    });
  }

  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/invoices');
  return service;
}