import { NextResponse } from 'next/server';
import { and, asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctorServiceRates,
  invoiceItems,
  services,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_SERVICE_TYPES = new Set([
  'CONSULTATION',
  'FOLLOW_UP',
  'PROCEDURE',
  'SESSION',
  'LAB_RADIOLOGY',
  'PACKAGE',
]);

function checkServicesPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['specialties:services']?.[action]);
}

function revalidateServicePaths() {
  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/specialties/list');
  revalidatePath('/dashboard/specialties/services');
  revalidatePath('/dashboard/doctors/commissions');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/invoices/list');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === '1';
    const specialtyId = searchParams.get('specialtyId')?.trim() || '';

    const conditions = [];
    if (!includeInactive) {
      conditions.push(eq(services.isActive, true));
    }
    if (specialtyId) {
      conditions.push(eq(services.specialtyId, specialtyId));
    }

    const list = await db
      .select({
        id: services.id,
        name: services.name,
        code: services.code,
        price: services.price,
        type: services.type,
        specialtyId: services.specialtyId,
        specialtyName: specialties.name,
        isPackage: services.isPackage,
        sessionsCount: services.sessionsCount,
        isActive: services.isActive,
      })
      .from(services)
      .leftJoin(specialties, eq(services.specialtyId, specialties.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(services.name));

    return NextResponse.json(
      list.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code || '',
        price: Number(s.price || 0),
        type: s.type || 'CONSULTATION',
        specialtyId: s.specialtyId,
        specialty: s.specialtyName || 'غير محدد',
        isPackage: Boolean(s.isPackage),
        sessionsCount: Number(s.sessionsCount || 1),
        isActive: Boolean(s.isActive),
      }))
    );
  } catch (error: any) {
    console.error('Services GET error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب الخدمات الطبية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkServicesPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة خدمات طبية جديدة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const specialtyId =
      typeof body?.specialtyId === 'string' ? body.specialtyId.trim() : '';
    const code =
      typeof body?.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase().slice(0, 40)
        : null;
    const priceNum = Number(body?.price ?? 0);
    const rawType =
      typeof body?.type === 'string' ? body.type.trim() : 'CONSULTATION';
    const type = ALLOWED_SERVICE_TYPES.has(rawType) ? rawType : 'CONSULTATION';
    const isPackage = Boolean(body?.isPackage);
    const sessionsCount = isPackage
      ? Math.max(1, Math.floor(Number(body?.sessionsCount || 1)))
      : 1;
    const isActive =
      body?.isActive === undefined ? true : Boolean(body.isActive);

    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الخدمة الطبية' },
        { status: 400 }
      );
    }

    if (!specialtyId) {
      return NextResponse.json(
        { error: 'يجب اختيار التخصص المرتبط بالخدمة الجديدة' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return NextResponse.json(
        { error: 'سعر الخدمة يجب أن يكون رقماً غير سالب' },
        { status: 400 }
      );
    }

    const [spec] = await db
      .select()
      .from(specialties)
      .where(eq(specialties.id, specialtyId))
      .limit(1);

    if (!spec) {
      return NextResponse.json(
        { error: 'التخصص المحدد غير موجود في النظام' },
        { status: 404 }
      );
    }

    if (code) {
      const [dupCode] = await db
        .select({ id: services.id })
        .from(services)
        .where(eq(services.code, code))
        .limit(1);
      if (dupCode) {
        return NextResponse.json(
          { error: 'يوجد خدمة أخرى بنفس الكود بالفعل' },
          { status: 409 }
        );
      }
    }

    const price = Math.round(priceNum * 100) / 100;

    const [created] = await db
      .insert(services)
      .values({
        name,
        code,
        specialtyId,
        price,
        type,
        isPackage,
        sessionsCount,
        isActive,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_SERVICE',
      entity: 'services',
      entityId: created.id,
      newData: { ...created, specialtyName: spec.name },
    });

    revalidateServicePaths();

    return NextResponse.json(
      {
        success: true,
        service: {
          ...created,
          specialty: spec.name,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('POST /api/services error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر إضافة الخدمة الطبية' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkServicesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الخدمات الطبية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الخدمة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(services)
      .where(eq(services.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الخدمة غير موجودة' }, { status: 404 });
    }

    const updatePayload: Partial<typeof services.$inferInsert> = {};

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName || cleanName.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم صحيح للخدمة' },
          { status: 400 }
        );
      }
      updatePayload.name = cleanName;
    }

    if (body.specialtyId !== undefined) {
      const nextSpecId =
        typeof body.specialtyId === 'string' ? body.specialtyId.trim() : '';
      if (!nextSpecId) {
        return NextResponse.json(
          { error: 'يجب ربط الخدمة بتخصص طبي محدد' },
          { status: 400 }
        );
      }
      const [spec] = await db
        .select({ id: specialties.id })
        .from(specialties)
        .where(eq(specialties.id, nextSpecId))
        .limit(1);
      if (!spec) {
        return NextResponse.json(
          { error: 'التخصص المحدد غير موجود' },
          { status: 404 }
        );
      }
      updatePayload.specialtyId = nextSpecId;
    }

    if (body.code !== undefined) {
      const nextCode =
        typeof body.code === 'string' && body.code.trim()
          ? body.code.trim().toUpperCase().slice(0, 40)
          : null;
      if (nextCode && nextCode !== existing.code) {
        const [dupCode] = await db
          .select({ id: services.id })
          .from(services)
          .where(eq(services.code, nextCode))
          .limit(1);
        if (dupCode) {
          return NextResponse.json(
            { error: 'يوجد خدمة أخرى بنفس الكود بالفعل' },
            { status: 409 }
          );
        }
      }
      updatePayload.code = nextCode;
    }

    if (body.price !== undefined) {
      const priceNum = Number(body.price);
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        return NextResponse.json(
          { error: 'سعر الخدمة غير صالح' },
          { status: 400 }
        );
      }
      updatePayload.price = Math.round(priceNum * 100) / 100;
    }

    if (body.type !== undefined) {
      const rawType = typeof body.type === 'string' ? body.type.trim() : '';
      if (ALLOWED_SERVICE_TYPES.has(rawType)) {
        updatePayload.type = rawType;
      }
    }

    if (body.isPackage !== undefined) {
      updatePayload.isPackage = Boolean(body.isPackage);
      updatePayload.sessionsCount = updatePayload.isPackage
        ? Math.max(1, Math.floor(Number(body.sessionsCount || existing.sessionsCount || 1)))
        : 1;
    } else if (body.sessionsCount !== undefined && existing.isPackage) {
      updatePayload.sessionsCount = Math.max(
        1,
        Math.floor(Number(body.sessionsCount || 1))
      );
    }

    if (body.isActive !== undefined) {
      updatePayload.isActive = Boolean(body.isActive);
    }

    const [updated] = await db
      .update(services)
      .set(updatePayload)
      .where(eq(services.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_SERVICE',
      entity: 'services',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidateServicePaths();

    return NextResponse.json({ success: true, service: updated });
  } catch (error: any) {
    console.error('PATCH /api/services error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الخدمة الطبية' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkServicesPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الخدمات الطبية' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الخدمة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(services)
      .where(eq(services.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الخدمة غير موجودة' }, { status: 404 });
    }

    const [usedInInvoice, usedInRates] = await Promise.all([
      db
        .select({ id: invoiceItems.id })
        .from(invoiceItems)
        .where(eq(invoiceItems.serviceId, id))
        .limit(1),
      db
        .select({ id: doctorServiceRates.id })
        .from(doctorServiceRates)
        .where(eq(doctorServiceRates.serviceId, id))
        .limit(1),
    ]);

    if (usedInInvoice.length > 0 || usedInRates.length > 0) {
      return NextResponse.json(
        {
          error:
            'لا يمكن حذف هذه الخدمة لارتباطها بفواتير أو نسب أطباء. يمكنك تعطيلها بدلاً من الحذف.',
        },
        { status: 409 }
      );
    }

    await db.delete(services).where(eq(services.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'services',
      entityId: id,
      snapshot: existing,
      reason: 'حذف خدمة طبية',
    });

    revalidateServicePaths();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/services error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الخدمة الطبية' },
      { status: 500 }
    );
  }
}
