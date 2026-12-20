'use server';

import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { doctors, doctorServiceRates, services } from '@/db/schema.ts';
import { logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function createDoctor(data: {
  fullName: string;
  phone?: string;
  specialtyId: string;
  commissionType: string;
  commissionValue: number;
  userId: string;
  linkedUserId?: string | null;
}) {
  if (!data.fullName.trim() || !data.specialtyId) {
    throw new Error('اسم الطبيب والتخصص حقول إجبارية.');
  }

  try {
    const cleanLinkedUserId = data.linkedUserId?.trim() || null;
    if (cleanLinkedUserId) {
      const [existingDoc] = await db
        .select({ id: doctors.id, fullName: doctors.fullName })
        .from(doctors)
        .where(eq(doctors.userId, cleanLinkedUserId))
        .limit(1);
      if (existingDoc) {
        throw new Error(
          `حساب المستخدم المختار مرتبط بالفعل بالطبيب (${existingDoc.fullName}).`
        );
      }
    }

    const [doctor] = await db
      .insert(doctors)
      .values({
        fullName: data.fullName.trim(),
        phone: data.phone?.trim() || '',
        specialtyId: data.specialtyId,
        userId: cleanLinkedUserId,
        isActive: true,
      })
      .returning();

    const specialtyServices = await db
      .select()
      .from(services)
      .where(eq(services.specialtyId, data.specialtyId));

    if (specialtyServices.length > 0 && Number(data.commissionValue) > 0) {
      await db.insert(doctorServiceRates).values(
        specialtyServices.map((srv) => ({
          doctorId: doctor.id,
          serviceId: srv.id,
          commissionType: data.commissionType || 'PERCENTAGE',
          commissionValue: Number(data.commissionValue),
        }))
      );
    }

    if (data.userId) {
      await logAudit({
        userId: data.userId,
        action: 'CREATE_DOCTOR',
        entity: 'Doctor',
        entityId: doctor.id,
        newData: doctor,
      });
    }

    revalidatePath('/dashboard/doctors');
    revalidatePath('/dashboard/doctors/list');
    revalidatePath('/dashboard/consultation');
    revalidatePath('/dashboard/appointments');
    revalidatePath('/dashboard/appointments/booking');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard');
    return doctor;
  } catch (error) {
    console.error('Database query failed:', error);
    if (error instanceof Error && error.message.includes('مرتبط بالفعل')) {
      throw error;
    }
    throw new Error('تعذر إضافة الطبيب. حاول مرة أخرى.', { cause: error });
  }
}