import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { safes, services, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import {
  listRecentServiceSupplyTransfers,
  loadServiceSuppliesConfig,
  resolveSupplySourceSafe,
  saveServiceSuppliesConfig,
  type ServiceSupplyAllocationMode,
  type ServiceSupplyItem,
} from '@/lib/service-supplies';

function checkSuppliesPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'edit'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  if (action === 'view') {
    return Boolean(
      eff.subModules['specialties:supplies']?.view ||
        eff.subModules['specialties:services']?.view ||
        eff.subModules['inventory:safe']?.view
    );
  }
  return Boolean(
    eff.subModules['specialties:supplies']?.edit ||
      eff.subModules['specialties:supplies']?.create ||
      eff.subModules['specialties:services']?.edit
  );
}

const VALID_MODES = new Set<ServiceSupplyAllocationMode>([
  'DEDUCT_BEFORE_COMMISSION',
  'CENTER_ONLY',
  'DOCTOR_ONLY',
]);

async function buildPayload() {
  const [config, serviceRows, storeActivity, allSafesRows] = await Promise.all([
    loadServiceSuppliesConfig(db),
    db
      .select({
        id: services.id,
        name: services.name,
        price: services.price,
        isActive: services.isActive,
        specialtyName: specialties.name,
      })
      .from(services)
      .leftJoin(specialties, eq(services.specialtyId, specialties.id))
      .orderBy(asc(services.name)),
    listRecentServiceSupplyTransfers(15),
    db
      .select({
        id: safes.id,
        name: safes.name,
        type: safes.type,
        isActive: safes.isActive,
      })
      .from(safes)
      .orderBy(asc(safes.createdAt), asc(safes.name)),
  ]);

  const effectiveSource = await resolveSupplySourceSafe(db, config.sourceSafeId);
  const sourceSafes = allSafesRows
    .filter((s) => s.isActive && s.type !== 'STORE')
    .map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
    }));

  return {
    config,
    services: serviceRows.map((s) => ({
      id: s.id,
      name: s.name,
      price: Number(s.price ?? 0),
      isActive: Boolean(s.isActive),
      specialty: s.specialtyName || 'عام',
    })),
    storeSafe: storeActivity.storeSafe,
    recentTransfers: storeActivity.transfers,
    sourceSafes,
    effectiveSourceSafe: effectiveSource
      ? { id: effectiveSource.id, name: effectiveSource.name, type: effectiveSource.type }
      : null,
  };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSuppliesPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض إعدادات مستلزمات الخدمات' },
      { status: 403 }
    );
  }

  try {
    const payload = await buildPayload();
    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/specialties/supplies error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات مستلزمات الخدمات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSuppliesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل مستلزمات الخدمات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const serviceId = String(body?.serviceId || '').trim();
    const itemName = String(body?.itemName || '').trim();
    const quantity = Number(body?.quantity ?? 1);
    const unitCost = Number(body?.unitCost ?? 0);

    if (!serviceId) {
      return NextResponse.json(
        { error: 'يرجى اختيار الخدمة الطبية' },
        { status: 400 }
      );
    }
    if (!itemName || itemName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى كتابة اسم المستلزم أو البيان المالي' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json(
        { error: 'الكمية يجب أن تكون أكبر من الصفر' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(unitCost) || unitCost <= 0) {
      return NextResponse.json(
        { error: 'قيمة / تكلفة المستلزم يجب أن تكون أكبر من الصفر' },
        { status: 400 }
      );
    }

    const [svc] = await db
      .select({ id: services.id, name: services.name })
      .from(services)
      .where(eq(services.id, serviceId))
      .limit(1);

    if (!svc) {
      return NextResponse.json(
        { error: 'الخدمة الطبية المختارة غير موجودة' },
        { status: 404 }
      );
    }

    const prev = await loadServiceSuppliesConfig(db);
    const newItem: ServiceSupplyItem = {
      id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      serviceId: svc.id,
      serviceName: svc.name,
      itemName: itemName.slice(0, 120),
      quantity: Math.round(quantity * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
    };

    const saved = await saveServiceSuppliesConfig({
      ...prev,
      items: [newItem, ...prev.items],
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'ADD_SERVICE_SUPPLY_RULE',
      entity: 'SERVICE_SUPPLIES',
      entityId: newItem.id,
      newData: newItem,
    });

    revalidatePath('/dashboard/specialties/supplies');
    const payload = await buildPayload();
    return NextResponse.json({ success: true, item: newItem, ...payload, config: saved });
  } catch (error) {
    console.error('POST /api/specialties/supplies error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ مستلزم الخدمة' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSuppliesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل سياسة مستلزمات الخدمات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const prev = await loadServiceSuppliesConfig(db);

    const enabled =
      body?.enabled !== undefined ? Boolean(body.enabled) : prev.enabled;
    const rawMode = String(
      body?.allocationMode || prev.allocationMode
    ) as ServiceSupplyAllocationMode;
    const allocationMode = VALID_MODES.has(rawMode)
      ? rawMode
      : prev.allocationMode;

    let sourceSafeId = prev.sourceSafeId ?? null;
    if (body?.sourceSafeId !== undefined) {
      const trimmedSafeId =
        typeof body.sourceSafeId === 'string' ? body.sourceSafeId.trim() : '';
      if (!trimmedSafeId) {
        sourceSafeId = null;
      } else {
        const [safeRow] = await db
          .select({ id: safes.id, type: safes.type, isActive: safes.isActive })
          .from(safes)
          .where(eq(safes.id, trimmedSafeId))
          .limit(1);
        if (!safeRow || !safeRow.isActive || safeRow.type === 'STORE') {
          return NextResponse.json(
            { error: 'الخزنة المختارة لخصم المستلزمات غير صالحة أو غير نشطة' },
            { status: 400 }
          );
        }
        sourceSafeId = safeRow.id;
      }
    }

    const saved = await saveServiceSuppliesConfig({
      ...prev,
      enabled,
      allocationMode,
      sourceSafeId,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_SERVICE_SUPPLIES_POLICY',
      entity: 'SERVICE_SUPPLIES',
      entityId: 'default',
      oldData: {
        enabled: prev.enabled,
        allocationMode: prev.allocationMode,
        sourceSafeId: prev.sourceSafeId ?? null,
      },
      newData: {
        enabled: saved.enabled,
        allocationMode: saved.allocationMode,
        sourceSafeId: saved.sourceSafeId ?? null,
      },
    });

    revalidatePath('/dashboard/specialties/supplies');
    const payload = await buildPayload();
    return NextResponse.json({ success: true, ...payload, config: saved });
  } catch (error) {
    console.error('PUT /api/specialties/supplies error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث إعدادات إيداع مستلزمات الخدمات' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSuppliesPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف مستلزمات الخدمات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف البند مطلوب' }, { status: 400 });
    }

    const prev = await loadServiceSuppliesConfig(db);
    const removed = prev.items.find((item) => item.id === id);
    const nextItems = prev.items.filter((item) => item.id !== id);

    const saved = await saveServiceSuppliesConfig({
      ...prev,
      items: nextItems,
    });

    if (removed) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'DELETE_SERVICE_SUPPLY_RULE',
        entity: 'SERVICE_SUPPLIES',
        entityId: id,
        oldData: removed,
      });
    }

    revalidatePath('/dashboard/specialties/supplies');
    const payload = await buildPayload();
    return NextResponse.json({ success: true, ...payload, config: saved });
  } catch (error) {
    console.error('DELETE /api/specialties/supplies error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف البند' },
      { status: 500 }
    );
  }
}
