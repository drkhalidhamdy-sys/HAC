'use server';

import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { services, specialties } from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function createSpecialty(data: {
  name: string;
  description?: string;
  userId: string;
}) {
  if (!data.name.trim()) throw new Error('اسم التخصص مطلوب.');

  try {
    const [specialty] = await db
      .insert(specialties)
      .values({
        name: data.name.trim(),
        description: data.description?.trim() || null,
        isActive: true,
      })
      .returning();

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
    revalidatePath('/dashboard/specialties/list');
    revalidatePath('/dashboard/specialties/services');
    revalidatePath('/dashboard/specialties/rooms');
    revalidatePath('/dashboard/doctors');
    revalidatePath('/dashboard/doctors/list');
    revalidatePath('/dashboard/appointments');
    return specialty;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إضافة التخصص الطبي.', { cause: error });
  }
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

  const [spec] = await db
    .select({ id: specialties.id })
    .from(specialties)
    .where(eq(specialties.id, data.specialtyId))
    .limit(1);

  if (!spec) {
    throw new Error('التخصص الطبي المختار غير موجود. يرجى اختيار تخصص صحيح.');
  }

  try {
    const [service] = await db
      .insert(services)
      .values({
        name: data.name.trim(),
        specialtyId: data.specialtyId,
        price: Number(data.price) || 0,
        type: data.type || 'CONSULTATION',
        isActive: true,
      })
      .returning();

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
    revalidatePath('/dashboard/specialties/list');
    revalidatePath('/dashboard/specialties/services');
    revalidatePath('/dashboard/invoices');
    return service;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إضافة الخدمة الطبية.', { cause: error });
  }
}