import { NextResponse } from 'next/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctorServiceRates,
  invoiceItems,
  packagesOffers,
  services,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_KINDS = new Set(['PACKAGE', 'OFFER']);

export interface IncludedServiceItem {
  serviceId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

function checkPackagesPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  if (eff.subModules['specialties:packages']?.[action]) return true;
  if (eff.subModules['crm:offers']?.[action]) return true;
  return false;
}

function sanitizeIncludedServices(raw: unknown): IncludedServiceItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .slice(0, 50)
    .map((item: any) => ({
      serviceId: typeof item.serviceId === 'string' ? item.serviceId.trim() : '',
      name: typeof item.name === 'string' ? item.name.trim().slice(0, 120) : '',
      quantity: Math.max(1, Math.floor(Number(item.quantity || 1))),
      unitPrice: Math.max(0, Number(item.unitPrice || 0)),
    }))
    .filter((item) => item.name.length > 0);
}

function parseOptionalDate(raw: unknown): Date | null {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function computeDiscountPercent(originalPrice: number, finalPrice: number): number {
  if (originalPrice <= 0 || finalPrice >= originalPrice) return 0;
  return Math.round(((originalPrice - finalPrice) / originalPrice) * 1000) / 10;
}

function revalidatePackagePaths() {
  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/specialties/packages');
  revalidatePath('/dashboard/specialties/services');
  revalidatePath('/dashboard/crm');
  revalidatePath('/dashboard/crm/offers');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/invoices/list');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const kind = searchParams.get('kind')?.trim().toUpperCase() || '';
    const specialtyId = searchParams.get('specialtyId')?.trim() || '';
    const activeOnly = searchParams.get('activeOnly') === '1';

    const conditions = [];
    if (kind && ALLOWED_KINDS.has(kind)) {
      conditions.push(eq(packagesOffers.kind, kind));
    }
    if (specialtyId) {
      conditions.push(eq(packagesOffers.specialtyId, specialtyId));
    }
    if (activeOnly) {
      conditions.push(eq(packagesOffers.isActive, true));
    }

    const rows = await db
      .select({
        id: packagesOffers.id,
        name: packagesOffers.name,
        code: packagesOffers.code,
        kind: packagesOffers.kind,
        specialtyId: packagesOffers.specialtyId,
        specialtyName: specialties.name,
        serviceId: packagesOffers.serviceId,
        originalPrice: packagesOffers.originalPrice,
        finalPrice: packagesOffers.finalPrice,
        discountPercent: packagesOffers.discountPercent,
        sessionsCount: packagesOffers.sessionsCount,
        validityDays: packagesOffers.validityDays,
        startDate: packagesOffers.startDate,
        endDate: packagesOffers.endDate,
        includedServices: packagesOffers.includedServices,
        description: packagesOffers.description,
        isActive: packagesOffers.isActive,
        createdAt: packagesOffers.createdAt,
      })
      .from(packagesOffers)
      .leftJoin(specialties, eq(packagesOffers.specialtyId, specialties.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(packagesOffers.createdAt), asc(packagesOffers.name));

    return NextResponse.json(
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code || '',
        kind: ALLOWED_KINDS.has(row.kind) ? row.kind : 'PACKAGE',
        specialtyId: row.specialtyId,
        specialtyName: row.specialtyName || 'غير محدد',
        serviceId: row.serviceId || null,
        originalPrice: Number(row.originalPrice || 0),
        finalPrice: Number(row.finalPrice || 0),
        discountPercent: Number(row.discountPercent || 0),
        sessionsCount: Number(row.sessionsCount || 1),
        validityDays: row.validityDays !== null ? Number(row.validityDays) : null,
        startDate: row.startDate ? row.startDate.toISOString() : null,
        endDate: row.endDate ? row.endDate.toISOString() : null,
        includedServices: sanitizeIncludedServices(row.includedServices),
        description: row.description || '',
        isActive: Boolean(row.isActive),
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      }))
    );
  } catch (error: any) {
    console.error('GET /api/specialties/packages error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب الباقات والعروض' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPackagesPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة الباقات والعروض' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const rawKind = typeof body?.kind === 'string' ? body.kind.trim().toUpperCase() : 'PACKAGE';
    const kind = ALLOWED_KINDS.has(rawKind) ? rawKind : 'PACKAGE';
    const specialtyId = typeof body?.specialtyId === 'string' ? body.specialtyId.trim() : '';
    const code =
      typeof body?.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase().slice(0, 40)
        : null;
    const originalPriceNum = Number(body?.originalPrice ?? 0);
    const finalPriceNum = Number(body?.finalPrice ?? 0);
    const sessionsCount = Math.max(1, Math.floor(Number(body?.sessionsCount || 1)));
    const validityDays =
      body?.validityDays !== undefined &&
      body?.validityDays !== null &&
      String(body.validityDays).trim() !== ''
        ? Math.max(1, Math.floor(Number(body.validityDays)))
        : null;
    const startDate = parseOptionalDate(body?.startDate);
    const endDate = parseOptionalDate(body?.endDate);
    const includedServices = sanitizeIncludedServices(body?.includedServices);
    const description =
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 600)
        : null;
    const isActive = body?.isActive === undefined ? true : Boolean(body.isActive);
    const linkAsBillableService = body?.linkAsBillableService !== false;

    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الباقة أو العرض' },
        { status: 400 }
      );
    }

    if (!specialtyId) {
      return NextResponse.json(
        { error: 'يجب اختيار التخصص الطبي المرتبط بالباقة أو العرض' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(finalPriceNum) || finalPriceNum < 0) {
      return NextResponse.json(
        { error: 'السعر النهائي يجب أن يكون رقماً غير سالب' },
        { status: 400 }
      );
    }

    if (!Number.isFinite(originalPriceNum) || originalPriceNum < 0) {
      return NextResponse.json(
        { error: 'السعر الأصلي يجب أن يكون رقماً غير سالب' },
        { status: 400 }
      );
    }

    if (startDate && endDate && endDate < startDate) {
      return NextResponse.json(
        { error: 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية' },
        { status: 400 }
      );
    }

    const [spec] = await db
      .select({ id: specialties.id, name: specialties.name })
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
      const [dup] = await db
        .select({ id: packagesOffers.id })
        .from(packagesOffers)
        .where(eq(packagesOffers.code, code))
        .limit(1);
      if (dup) {
        return NextResponse.json(
          { error: 'يوجد باقة أو عرض آخر بنفس الكود بالفعل' },
          { status: 409 }
        );
      }
    }

    const finalPrice = Math.round(finalPriceNum * 100) / 100;
    const effectiveOriginalPrice =
      originalPriceNum > 0
        ? Math.round(originalPriceNum * 100) / 100
        : finalPrice;
    const discountPercent = computeDiscountPercent(effectiveOriginalPrice, finalPrice);

    let linkedServiceId: string | null = null;
    if (linkAsBillableService) {
      let serviceCode: string | null = null;
      if (code) {
        const candidateCode = `PKG-${code}`.slice(0, 40);
        const [dupSrvCode] = await db
          .select({ id: services.id })
          .from(services)
          .where(eq(services.code, candidateCode))
          .limit(1);
        if (!dupSrvCode) {
          serviceCode = candidateCode;
        }
      }

      const [linkedSrv] = await db
        .insert(services)
        .values({
          name: kind === 'OFFER' ? `عرض: ${name}` : name,
          code: serviceCode,
          specialtyId,
          price: finalPrice,
          type: 'PACKAGE',
          isPackage: true,
          sessionsCount,
          isActive,
        })
        .returning({ id: services.id });

      linkedServiceId = linkedSrv?.id || null;
    }

    const [created] = await db
      .insert(packagesOffers)
      .values({
        name,
        code,
        kind,
        specialtyId,
        serviceId: linkedServiceId,
        originalPrice: effectiveOriginalPrice,
        finalPrice,
        discountPercent,
        sessionsCount,
        validityDays,
        startDate,
        endDate,
        includedServices,
        description,
        isActive,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_PACKAGE_OFFER',
      entity: 'packages_offers',
      entityId: created.id,
      newData: { ...created, specialtyName: spec.name },
    });

    revalidatePackagePaths();

    return NextResponse.json(
      {
        success: true,
        item: {
          ...created,
          code: created.code || '',
          specialtyName: spec.name,
          includedServices,
          description: created.description || '',
          startDate: created.startDate ? created.startDate.toISOString() : null,
          endDate: created.endDate ? created.endDate.toISOString() : null,
          createdAt: created.createdAt ? created.createdAt.toISOString() : null,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('POST /api/specialties/packages error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ الباقة أو العرض' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPackagesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الباقات والعروض' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الباقة أو العرض مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(packagesOffers)
      .where(eq(packagesOffers.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الباقة أو العرض غير موجود' }, { status: 404 });
    }

    const updatePayload: Partial<typeof packagesOffers.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName || cleanName.length < 2) {
        return NextResponse.json({ error: 'يرجى إدخال اسم صحيح' }, { status: 400 });
      }
      updatePayload.name = cleanName;
    }

    if (body.kind !== undefined) {
      const rawKind = typeof body.kind === 'string' ? body.kind.trim().toUpperCase() : '';
      if (ALLOWED_KINDS.has(rawKind)) {
        updatePayload.kind = rawKind;
      }
    }

    if (body.specialtyId !== undefined) {
      const nextSpecId = typeof body.specialtyId === 'string' ? body.specialtyId.trim() : '';
      if (!nextSpecId) {
        return NextResponse.json({ error: 'يجب اختيار التخصص الطبي المرتبط' }, { status: 400 });
      }
      const [spec] = await db
        .select({ id: specialties.id })
        .from(specialties)
        .where(eq(specialties.id, nextSpecId))
        .limit(1);
      if (!spec) {
        return NextResponse.json({ error: 'التخصص المحدد غير موجود' }, { status: 404 });
      }
      updatePayload.specialtyId = nextSpecId;
    }

    if (body.code !== undefined) {
      const nextCode =
        typeof body.code === 'string' && body.code.trim()
          ? body.code.trim().toUpperCase().slice(0, 40)
          : null;
      if (nextCode && nextCode !== existing.code) {
        const [dup] = await db
          .select({ id: packagesOffers.id })
          .from(packagesOffers)
          .where(eq(packagesOffers.code, nextCode))
          .limit(1);
        if (dup) {
          return NextResponse.json(
            { error: 'يوجد باقة أو عرض آخر بنفس الكود بالفعل' },
            { status: 409 }
          );
        }
      }
      updatePayload.code = nextCode;
    }

    const nextOriginalPrice =
      body.originalPrice !== undefined
        ? Number(body.originalPrice)
        : Number(existing.originalPrice || 0);
    const nextFinalPrice =
      body.finalPrice !== undefined
        ? Number(body.finalPrice)
        : Number(existing.finalPrice || 0);

    if (body.originalPrice !== undefined || body.finalPrice !== undefined) {
      if (!Number.isFinite(nextOriginalPrice) || nextOriginalPrice < 0) {
        return NextResponse.json({ error: 'السعر الأصلي غير صالح' }, { status: 400 });
      }
      if (!Number.isFinite(nextFinalPrice) || nextFinalPrice < 0) {
        return NextResponse.json({ error: 'السعر النهائي غير صالح' }, { status: 400 });
      }
      const roundedFinal = Math.round(nextFinalPrice * 100) / 100;
      const roundedOrig =
        nextOriginalPrice > 0
          ? Math.round(nextOriginalPrice * 100) / 100
          : roundedFinal;
      updatePayload.originalPrice = roundedOrig;
      updatePayload.finalPrice = roundedFinal;
      updatePayload.discountPercent = computeDiscountPercent(roundedOrig, roundedFinal);
    }

    if (body.sessionsCount !== undefined) {
      updatePayload.sessionsCount = Math.max(1, Math.floor(Number(body.sessionsCount || 1)));
    }

    if (body.validityDays !== undefined) {
      updatePayload.validityDays =
        body.validityDays !== null && String(body.validityDays).trim() !== ''
          ? Math.max(1, Math.floor(Number(body.validityDays)))
          : null;
    }

    if (body.startDate !== undefined) {
      updatePayload.startDate = parseOptionalDate(body.startDate);
    }
    if (body.endDate !== undefined) {
      updatePayload.endDate = parseOptionalDate(body.endDate);
    }

    const checkStart =
      updatePayload.startDate !== undefined ? updatePayload.startDate : existing.startDate;
    const checkEnd =
      updatePayload.endDate !== undefined ? updatePayload.endDate : existing.endDate;
    if (checkStart && checkEnd && checkEnd < checkStart) {
      return NextResponse.json(
        { error: 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية' },
        { status: 400 }
      );
    }

    if (body.includedServices !== undefined) {
      updatePayload.includedServices = sanitizeIncludedServices(body.includedServices);
    }

    if (body.description !== undefined) {
      updatePayload.description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 600)
          : null;
    }

    if (body.isActive !== undefined) {
      updatePayload.isActive = Boolean(body.isActive);
    }

    const [updated] = await db
      .update(packagesOffers)
      .set(updatePayload)
      .where(eq(packagesOffers.id, id))
      .returning();

    // Sync linked billable service if present
    if (existing.serviceId) {
      await db
        .update(services)
        .set({
          name: updated.kind === 'OFFER' ? `عرض: ${updated.name}` : updated.name,
          specialtyId: updated.specialtyId,
          price: updated.finalPrice,
          sessionsCount: updated.sessionsCount,
          isActive: updated.isActive,
        })
        .where(eq(services.id, existing.serviceId));
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_PACKAGE_OFFER',
      entity: 'packages_offers',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePackagePaths();

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    console.error('PATCH /api/specialties/packages error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الباقة أو العرض' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPackagesPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الباقات والعروض' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الباقة أو العرض مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(packagesOffers)
      .where(eq(packagesOffers.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الباقة أو العرض غير موجود' }, { status: 404 });
    }

    await db.delete(packagesOffers).where(eq(packagesOffers.id, id));

    // Clean up or deactivate linked service safely
    if (existing.serviceId) {
      const [usedInInvoice, usedInRates] = await Promise.all([
        db
          .select({ id: invoiceItems.id })
          .from(invoiceItems)
          .where(eq(invoiceItems.serviceId, existing.serviceId))
          .limit(1),
        db
          .select({ id: doctorServiceRates.id })
          .from(doctorServiceRates)
          .where(eq(doctorServiceRates.serviceId, existing.serviceId))
          .limit(1),
      ]);

      if (usedInInvoice.length === 0 && usedInRates.length === 0) {
        await db.delete(services).where(eq(services.id, existing.serviceId));
      } else {
        await db
          .update(services)
          .set({ isActive: false })
          .where(eq(services.id, existing.serviceId));
      }
    }

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'packages_offers',
      entityId: id,
      snapshot: existing,
      reason: 'حذف باقة أو عرض ترويجي',
    });

    revalidatePackagePaths();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/specialties/packages error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الباقة أو العرض' },
      { status: 500 }
    );
  }
}
