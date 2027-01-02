import { NextResponse } from 'next/server';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctors,
  doctorServiceRates,
  services,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  canViewDoctorFinancialDetails,
  resolveEffectivePermissions,
} from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_COMMISSION_TYPES = new Set(['PERCENTAGE', 'FIXED']);

function checkCommissionsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['doctors:commissions']?.[action]);
}

function revalidateCommissionPaths() {
  revalidatePath('/dashboard/doctors');
  revalidatePath('/dashboard/doctors/commissions');
  revalidatePath('/dashboard/doctors/list');
  revalidatePath('/dashboard/doctors/statement');
  revalidatePath('/dashboard/invoices');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canViewDoctorFinancialDetails(auth.dbUser.role, auth.dbUser.permissions)) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الاطلاع على نسب الأطباء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const doctorId = searchParams.get('doctorId')?.trim() || '';

    const rows = await db
      .select({
        id: doctorServiceRates.id,
        doctorId: doctorServiceRates.doctorId,
        doctorName: doctors.fullName,
        doctorSpecialtyId: doctors.specialtyId,
        specialtyName: specialties.name,
        serviceId: doctorServiceRates.serviceId,
        serviceName: services.name,
        servicePrice: services.price,
        serviceSpecialtyId: services.specialtyId,
        commissionType: doctorServiceRates.commissionType,
        commissionValue: doctorServiceRates.commissionValue,
      })
      .from(doctorServiceRates)
      .innerJoin(doctors, eq(doctorServiceRates.doctorId, doctors.id))
      .innerJoin(services, eq(doctorServiceRates.serviceId, services.id))
      .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
      .where(doctorId ? eq(doctorServiceRates.doctorId, doctorId) : undefined)
      .orderBy(asc(doctors.fullName), asc(services.name));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        doctorId: r.doctorId,
        doctorName: r.doctorName,
        specialtyId: r.doctorSpecialtyId,
        specialtyName: r.specialtyName || 'غير محدد',
        serviceId: r.serviceId,
        serviceName: r.serviceName,
        servicePrice: Number(r.servicePrice || 0),
        commissionType:
          r.commissionType === 'FIXED' ? 'FIXED' : 'PERCENTAGE',
        commissionValue: Number(r.commissionValue || 0),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/doctors/commissions error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب نسب الأطباء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkCommissionsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة أو ضبط نسب الأطباء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const mode = typeof body?.mode === 'string' ? body.mode : 'SINGLE';
    const rawType =
      typeof body?.commissionType === 'string'
        ? body.commissionType.trim().toUpperCase()
        : 'PERCENTAGE';
    const commissionType = ALLOWED_COMMISSION_TYPES.has(rawType)
      ? rawType
      : 'PERCENTAGE';
    const commissionValue = Number(body?.commissionValue ?? 0);

    if (!Number.isFinite(commissionValue) || commissionValue < 0) {
      return NextResponse.json(
        { error: 'قيمة النسبة أو المبلغ يجب أن تكون رقماً غير سالب' },
        { status: 400 }
      );
    }

    if (commissionType === 'PERCENTAGE' && commissionValue > 100) {
      return NextResponse.json(
        { error: 'النسبة المئوية لا يمكن أن تتجاوز 100%' },
        { status: 400 }
      );
    }

    const roundedVal = Math.round(commissionValue * 100) / 100;

    // Bulk apply across multiple doctors and multiple services at once
    if (mode === 'BULK_MULTI') {
      const rawDoctorIds: unknown[] = Array.isArray(body?.doctorIds) ? body.doctorIds : [];
      const rawServiceIds: unknown[] = Array.isArray(body?.serviceIds) ? body.serviceIds : [];

      const uniqueDoctorIds = Array.from(
        new Set(
          rawDoctorIds
            .map((id) => (typeof id === 'string' ? id.trim() : ''))
            .filter(Boolean)
        )
      );
      const uniqueServiceIds = Array.from(
        new Set(
          rawServiceIds
            .map((id) => (typeof id === 'string' ? id.trim() : ''))
            .filter(Boolean)
        )
      );

      if (uniqueDoctorIds.length === 0) {
        return NextResponse.json(
          { error: 'يجب اختيار طبيب واحد على الأقل' },
          { status: 400 }
        );
      }

      if (uniqueServiceIds.length === 0) {
        return NextResponse.json(
          { error: 'يجب اختيار خدمة طبية واحدة على الأقل' },
          { status: 400 }
        );
      }

      const overwriteExisting = body?.overwriteExisting !== false;

      const [foundDoctors, foundServices] = await Promise.all([
        db
          .select({ id: doctors.id, fullName: doctors.fullName })
          .from(doctors)
          .where(inArray(doctors.id, uniqueDoctorIds)),
        db
          .select({ id: services.id, name: services.name })
          .from(services)
          .where(inArray(services.id, uniqueServiceIds)),
      ]);

      if (foundDoctors.length === 0) {
        return NextResponse.json(
          { error: 'لم يتم العثور على الأطباء المحددين' },
          { status: 404 }
        );
      }

      if (foundServices.length === 0) {
        return NextResponse.json(
          { error: 'لم يتم العثور على الخدمات المحددة' },
          { status: 404 }
        );
      }

      const validDoctorIds = foundDoctors.map((d) => d.id);
      const validServiceIds = foundServices.map((s) => s.id);

      const result = await db.transaction(async (tx) => {
        const existingRates = await tx
          .select({
            id: doctorServiceRates.id,
            doctorId: doctorServiceRates.doctorId,
            serviceId: doctorServiceRates.serviceId,
          })
          .from(doctorServiceRates)
          .where(
            and(
              inArray(doctorServiceRates.doctorId, validDoctorIds),
              inArray(doctorServiceRates.serviceId, validServiceIds)
            )
          );

        const existingMap = new Map(
          existingRates.map((r) => [`${r.doctorId}::${r.serviceId}`, r.id])
        );

        const toInsert: {
          doctorId: string;
          serviceId: string;
          commissionType: string;
          commissionValue: number;
        }[] = [];
        const toUpdateIds: string[] = [];
        let skippedCount = 0;

        for (const dId of validDoctorIds) {
          for (const sId of validServiceIds) {
            const existingId = existingMap.get(`${dId}::${sId}`);
            if (existingId) {
              if (overwriteExisting) {
                toUpdateIds.push(existingId);
              } else {
                skippedCount++;
              }
            } else {
              toInsert.push({
                doctorId: dId,
                serviceId: sId,
                commissionType,
                commissionValue: roundedVal,
              });
            }
          }
        }

        if (toInsert.length > 0) {
          await tx.insert(doctorServiceRates).values(toInsert);
        }

        if (toUpdateIds.length > 0) {
          await tx
            .update(doctorServiceRates)
            .set({
              commissionType,
              commissionValue: roundedVal,
            })
            .where(inArray(doctorServiceRates.id, toUpdateIds));
        }

        return {
          createdCount: toInsert.length,
          updatedCount: toUpdateIds.length,
          skippedCount,
        };
      });

      await logAudit({
        userId: auth.dbUser.id,
        action: 'BULK_MULTI_DOCTOR_COMMISSIONS',
        entity: 'doctor_service_rates',
        entityId: validDoctorIds[0],
        newData: {
          doctorsCount: validDoctorIds.length,
          servicesCount: validServiceIds.length,
          commissionType,
          commissionValue: roundedVal,
          overwriteExisting,
          ...result,
        },
      });

      revalidateCommissionPaths();
      return NextResponse.json({
        success: true,
        doctorsCount: validDoctorIds.length,
        servicesCount: validServiceIds.length,
        totalPairs: validDoctorIds.length * validServiceIds.length,
        ...result,
      });
    }

    const doctorId = typeof body?.doctorId === 'string' ? body.doctorId.trim() : '';
    if (!doctorId) {
      return NextResponse.json({ error: 'يجب اختيار الطبيب' }, { status: 400 });
    }

    const [doc] = await db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        specialtyId: doctors.specialtyId,
      })
      .from(doctors)
      .where(eq(doctors.id, doctorId))
      .limit(1);

    if (!doc) {
      return NextResponse.json({ error: 'الطبيب المحدد غير موجود' }, { status: 404 });
    }

    // Bulk apply unified rate to all services of the doctor's specialty
    if (mode === 'BULK_SPECIALTY') {
      const overwriteExisting = body?.overwriteExisting !== false;
      const specServices = await db
        .select({ id: services.id, name: services.name })
        .from(services)
        .where(
          and(
            eq(services.specialtyId, doc.specialtyId),
            eq(services.isActive, true)
          )
        );

      if (specServices.length === 0) {
        return NextResponse.json(
          { error: 'لا توجد خدمات نشطة مرتبطة بتخصص هذا الطبيب حتى الآن' },
          { status: 400 }
        );
      }

      const existingRates = await db
        .select()
        .from(doctorServiceRates)
        .where(eq(doctorServiceRates.doctorId, doctorId));
      const existingMap = new Map(existingRates.map((r) => [r.serviceId, r]));

      let createdCount = 0;
      let updatedCount = 0;

      for (const srv of specServices) {
        const current = existingMap.get(srv.id);
        if (current) {
          if (overwriteExisting) {
            await db
              .update(doctorServiceRates)
              .set({
                commissionType,
                commissionValue: roundedVal,
              })
              .where(eq(doctorServiceRates.id, current.id));
            updatedCount++;
          }
        } else {
          await db.insert(doctorServiceRates).values({
            doctorId,
            serviceId: srv.id,
            commissionType,
            commissionValue: roundedVal,
          });
          createdCount++;
        }
      }

      await logAudit({
        userId: auth.dbUser.id,
        action: 'BULK_UPDATE_DOCTOR_COMMISSIONS',
        entity: 'doctor_service_rates',
        entityId: doctorId,
        newData: {
          doctorName: doc.fullName,
          commissionType,
          commissionValue: roundedVal,
          createdCount,
          updatedCount,
        },
      });

      revalidateCommissionPaths();
      return NextResponse.json({
        success: true,
        createdCount,
        updatedCount,
      });
    }

    // Single service rate upsert
    const serviceId = typeof body?.serviceId === 'string' ? body.serviceId.trim() : '';
    if (!serviceId) {
      return NextResponse.json({ error: 'يجب اختيار الخدمة الطبية' }, { status: 400 });
    }

    const [srv] = await db
      .select({ id: services.id, name: services.name })
      .from(services)
      .where(eq(services.id, serviceId))
      .limit(1);

    if (!srv) {
      return NextResponse.json({ error: 'الخدمة المحددة غير موجودة' }, { status: 404 });
    }

    const [existing] = await db
      .select()
      .from(doctorServiceRates)
      .where(
        and(
          eq(doctorServiceRates.doctorId, doctorId),
          eq(doctorServiceRates.serviceId, serviceId)
        )
      )
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(doctorServiceRates)
        .set({
          commissionType,
          commissionValue: roundedVal,
        })
        .where(eq(doctorServiceRates.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(doctorServiceRates)
        .values({
          doctorId,
          serviceId,
          commissionType,
          commissionValue: roundedVal,
        })
        .returning();
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: existing ? 'UPDATE_DOCTOR_COMMISSION' : 'CREATE_DOCTOR_COMMISSION',
      entity: 'doctor_service_rates',
      entityId: saved.id,
      oldData: existing || null,
      newData: { ...saved, doctorName: doc.fullName, serviceName: srv.name },
    });

    revalidateCommissionPaths();

    return NextResponse.json(
      { success: true, rate: saved, updated: Boolean(existing) },
      { status: existing ? 200 : 201 }
    );
  } catch (error: any) {
    console.error('POST /api/doctors/commissions error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ نسبة الطبيب' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkCommissionsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل نسب الأطباء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف النسبة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(doctorServiceRates)
      .where(eq(doctorServiceRates.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'سجل النسبة غير موجود' }, { status: 404 });
    }

    const rawType =
      typeof body?.commissionType === 'string'
        ? body.commissionType.trim().toUpperCase()
        : existing.commissionType;
    const commissionType = ALLOWED_COMMISSION_TYPES.has(rawType)
      ? rawType
      : existing.commissionType;
    const commissionValue =
      body?.commissionValue !== undefined
        ? Number(body.commissionValue)
        : Number(existing.commissionValue);

    if (!Number.isFinite(commissionValue) || commissionValue < 0) {
      return NextResponse.json(
        { error: 'قيمة النسبة أو المبلغ غير صالحة' },
        { status: 400 }
      );
    }

    if (commissionType === 'PERCENTAGE' && commissionValue > 100) {
      return NextResponse.json(
        { error: 'النسبة المئوية لا يمكن أن تتجاوز 100%' },
        { status: 400 }
      );
    }

    const roundedVal = Math.round(commissionValue * 100) / 100;

    const [updated] = await db
      .update(doctorServiceRates)
      .set({
        commissionType,
        commissionValue: roundedVal,
      })
      .where(eq(doctorServiceRates.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_DOCTOR_COMMISSION',
      entity: 'doctor_service_rates',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidateCommissionPaths();
    return NextResponse.json({ success: true, rate: updated });
  } catch (error: any) {
    console.error('PATCH /api/doctors/commissions error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث نسبة الطبيب' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkCommissionsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف نسب الأطباء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف النسبة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(doctorServiceRates)
      .where(eq(doctorServiceRates.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'سجل النسبة غير موجود' }, { status: 404 });
    }

    await db.delete(doctorServiceRates).where(eq(doctorServiceRates.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'doctor_service_rates',
      entityId: id,
      snapshot: existing,
      reason: 'حذف قاعدة نسبة طبيب على خدمة',
    });

    revalidateCommissionPaths();
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/doctors/commissions error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف نسبة الطبيب' },
      { status: 500 }
    );
  }
}
