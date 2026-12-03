'use server';

import { prisma, logAudit } from '@/lib/security';
import { revalidatePath } from 'next/cache';

export async function createDoctor(data: {
  fullName: string;
  phone?: string;
  specialtyId: string;
  commissionType: string;
  commissionValue: number;
  userId: string;
}) {
  if (!data.fullName.trim() || !data.specialtyId) {
    throw new Error('اسم الطبيب والتخصص حقول إجبارية.');
  }

  const doctor = await prisma.doctor.create({
    data: {
      fullName: data.fullName.trim(),
      phone: data.phone?.trim() || "",
      specialtyId: data.specialtyId,
      isActive: true,
    },
  });

  // ربط نسبة/قيمة العمولة الافتراضية بخدمات التخصص إن وُجدت
  const specialtyServices = await prisma.service.findMany({
    where: { specialtyId: data.specialtyId },
  });

  if (specialtyServices.length > 0 && Number(data.commissionValue) > 0) {
    await prisma.doctorServiceRate.createMany({
      data: specialtyServices.map((srv) => ({
        doctorId: doctor.id,
        serviceId: srv.id,
        commissionType: data.commissionType as any,
        commissionValue: Number(data.commissionValue),
      })),
      skipDuplicates: true,
    });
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
  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/invoices');
  return doctor;
}