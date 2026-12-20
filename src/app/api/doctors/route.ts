import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, asc, eq, ne } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  doctors,
  doctorServiceRates,
  services,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const list = await db.query.doctors.findMany({
      where: eq(doctors.isActive, true),
      with: { specialty: true, user: true },
      orderBy: [asc(doctors.fullName)],
    });

    return NextResponse.json(
      list.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        name: d.fullName,
        phone: d.phone,
        specialtyId: d.specialtyId,
        specialty: d.specialty?.name || '',
        licenseNumber: d.licenseNumber || '',
        deductConsumables: d.deductConsumables,
        userId: d.userId || null,
        userName: d.user?.fullName || '',
        userEmail: d.user?.email || '',
        isActive: d.isActive,
      }))
    );
  } catch (error: unknown) {
    console.error('Doctors GET error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر جلب قائمة الأطباء',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const dbUser = auth.dbUser;
  if (dbUser.role !== 'SUPER_ADMIN') {
    const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
    const allowed = Boolean(eff.subModules['doctors:doctors-list']?.edit);
    if (!allowed) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل بيانات الأطباء' },
        { status: 403 }
      );
    }
  }

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const fullName = String(body?.fullName ?? '').trim();
    const phone = String(body?.phone ?? '').trim();
    const specialtyId = String(body?.specialtyId ?? '').trim();
    const licenseNumber = body?.licenseNumber
      ? String(body.licenseNumber).trim().slice(0, 120)
      : null;
    const deductConsumables = Boolean(body?.deductConsumables);
    const isActive =
      body?.isActive !== undefined ? Boolean(body.isActive) : true;
    const hasLinkedUserField = body?.linkedUserId !== undefined;
    const linkedUserId = hasLinkedUserField
      ? String(body.linkedUserId ?? '').trim() || null
      : undefined;

    const commissionType =
      String(body?.commissionType ?? 'PERCENTAGE').toUpperCase() === 'FIXED'
        ? 'FIXED'
        : 'PERCENTAGE';
    const rawCommission =
      body?.commissionValue !== undefined && body?.commissionValue !== ''
        ? Number(body.commissionValue)
        : null;

    if (!id) {
      return NextResponse.json({ error: 'معرف الطبيب مطلوب' }, { status: 400 });
    }
    if (!fullName || fullName.length > 160) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الطبيب بالكامل بشكل صحيح' },
        { status: 400 }
      );
    }
    if (!specialtyId) {
      return NextResponse.json(
        { error: 'يرجى اختيار التخصص الطبي' },
        { status: 400 }
      );
    }
    if (
      rawCommission !== null &&
      (!Number.isFinite(rawCommission) ||
        rawCommission < 0 ||
        (commissionType === 'PERCENTAGE' && rawCommission > 100))
    ) {
      return NextResponse.json(
        {
          error:
            commissionType === 'PERCENTAGE'
              ? 'نسبة العمولة يجب أن تكون بين 0 و 100'
              : 'مبلغ العمولة يجب أن يكون رقماً موجباً',
        },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json(
        { error: 'الطبيب غير موجود بالنظام' },
        { status: 404 }
      );
    }

    const [spec] = await db
      .select({ id: specialties.id })
      .from(specialties)
      .where(eq(specialties.id, specialtyId))
      .limit(1);
    if (!spec) {
      return NextResponse.json(
        { error: 'التخصص الطبي المختار غير موجود' },
        { status: 400 }
      );
    }

    if (linkedUserId) {
      const [targetUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, linkedUserId))
        .limit(1);
      if (!targetUser) {
        return NextResponse.json(
          { error: 'حساب المستخدم المختار غير موجود بالنظام' },
          { status: 400 }
        );
      }

      const [alreadyLinked] = await db
        .select({ id: doctors.id, fullName: doctors.fullName })
        .from(doctors)
        .where(and(eq(doctors.userId, linkedUserId), ne(doctors.id, id)))
        .limit(1);
      if (alreadyLinked) {
        return NextResponse.json(
          {
            error: `حساب المستخدم مرتبط بالفعل بالطبيب (${alreadyLinked.fullName})`,
          },
          { status: 409 }
        );
      }
    }

    const updated = await db.transaction(async (tx) => {
      const updatePayload: Partial<typeof doctors.$inferInsert> = {
        fullName,
        phone,
        specialtyId,
        licenseNumber,
        deductConsumables,
        isActive,
      };
      if (hasLinkedUserField) {
        updatePayload.userId = linkedUserId ?? null;
      }

      const [row] = await tx
        .update(doctors)
        .set(updatePayload)
        .where(eq(doctors.id, id))
        .returning();

      // Update default commission rates when explicitly provided
      if (rawCommission !== null) {
        const existingRates = await tx
          .select()
          .from(doctorServiceRates)
          .where(eq(doctorServiceRates.doctorId, id));

        if (existingRates.length > 0 && body?.updateCommissionRates !== false) {
          await tx
            .update(doctorServiceRates)
            .set({
              commissionType,
              commissionValue: rawCommission,
            })
            .where(eq(doctorServiceRates.doctorId, id));
        } else if (existingRates.length === 0 && rawCommission > 0) {
          const specServices = await tx
            .select({ id: services.id })
            .from(services)
            .where(eq(services.specialtyId, specialtyId));
          if (specServices.length > 0) {
            await tx.insert(doctorServiceRates).values(
              specServices.map((srv) => ({
                doctorId: id,
                serviceId: srv.id,
                commissionType,
                commissionValue: rawCommission,
              }))
            );
          }
        }
      }

      return row;
    });

    await logAudit({
      userId: dbUser.id,
      action: 'UPDATE_DOCTOR',
      entity: 'Doctor',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/doctors');
    revalidatePath('/dashboard/doctors/list');
    revalidatePath('/dashboard/doctors/commissions');
    revalidatePath('/dashboard/doctors/schedule');
    revalidatePath('/dashboard/doctors/statement');
    revalidatePath('/dashboard/consultation');
    revalidatePath('/dashboard/appointments');
    revalidatePath('/dashboard/appointments/booking');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, doctor: updated });
  } catch (error: unknown) {
    console.error('Doctors PATCH error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر تعديل بيانات الطبيب',
      },
      { status: 500 }
    );
  }
}
