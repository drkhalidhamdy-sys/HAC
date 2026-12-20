'use server';

import { asc, count, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { appointments, doctors, services, specialties } from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function getSpecialtiesWithDetails() {
  try {
    const [specs, activeServices, docCounts, aptCounts] = await Promise.all([
      db.select().from(specialties).orderBy(asc(specialties.name)),
      db.select().from(services).where(eq(services.isActive, true)).orderBy(asc(services.name)),
      db.select({ specialtyId: doctors.specialtyId, total: count() }).from(doctors).groupBy(doctors.specialtyId),
      db.select({ specialtyId: appointments.specialtyId, total: count() }).from(appointments).groupBy(appointments.specialtyId),
    ]);

    const docMap = new Map(docCounts.map((r) => [r.specialtyId, Number(r.total)]));
    const aptMap = new Map(aptCounts.map((r) => [r.specialtyId, Number(r.total)]));

    return specs.map((s) => ({
      ...s,
      services: activeServices.filter((srv) => srv.specialtyId === s.id),
      _count: {
        doctors: docMap.get(s.id) ?? 0,
        appointments: aptMap.get(s.id) ?? 0,
      },
    }));
  } catch (error) {
    console.error('Database query failed:', error);
    return [];
  }
}

export async function createSpecialty(data: {
  name: string;
  code?: string;
  description?: string;
  userId: string;
}) {
  if (!data.name.trim()) {
    throw new Error('اسم التخصص مطلوب.');
  }

  try {
    const [specialty] = await db
      .insert(specialties)
      .values({
        name: data.name.trim(),
        description: data.description?.trim() || null,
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
    return specialty;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إضافة التخصص.', { cause: error });
  }
}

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

  const [specialtyExists] = await db
    .select()
    .from(specialties)
    .where(eq(specialties.id, data.specialtyId));

  if (!specialtyExists || !specialtyExists.isActive) {
    throw new Error('التخصص الطبي المختار غير موجود أو غير نشط.');
  }

  if (data.price < 0) {
    throw new Error('سعر الخدمة لا يمكن أن يكون بالسالب.');
  }

  try {
    const [service] = await db
      .insert(services)
      .values({
        name: data.name.trim(),
        code: data.code.trim().toUpperCase(),
        specialtyId: data.specialtyId,
        price: data.price,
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
    revalidatePath('/dashboard/services');
    return {
      ...service,
      price: Number(service.price),
    };
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('تعذر إضافة الخدمة الطبية.', { cause: error });
  }
}