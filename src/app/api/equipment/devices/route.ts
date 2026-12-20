import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { equipmentDevices, equipmentVendors } from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_STATUSES = new Set(['ACTIVE', 'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED']);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'devices', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === '1';

    const [devices, vendors] = await Promise.all([
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
      db.select().from(equipmentVendors).orderBy(desc(equipmentVendors.createdAt)),
    ]);

    const vendorMap = new Map(vendors.map((v) => [v.id, v.name]));
    const filtered = (includeInactive ? devices : devices.filter((d) => d.isActive)).map(
      (d) => ({
        ...d,
        vendorName: d.vendorId ? vendorMap.get(d.vendorId) || null : null,
      })
    );

    return NextResponse.json({
      devices: filtered,
      vendors: vendors.filter((v) => v.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/devices error:', error);
    return NextResponse.json({ error: 'تعذر جلب سجل الأجهزة الطبية' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'devices', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body?.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ error: 'اسم الجهاز الطبي مطلوب' }, { status: 400 });
    }

    const codeInput = String(body?.code ?? '').trim();
    const code =
      codeInput ||
      `DEV-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`;
    const status = ALLOWED_STATUSES.has(String(body?.status))
      ? String(body.status)
      : 'ACTIVE';

    const [created] = await db
      .insert(equipmentDevices)
      .values({
        code,
        name,
        brand: body?.brand ? String(body.brand).trim() : null,
        model: body?.model ? String(body.model).trim() : null,
        serialNumber: body?.serialNumber ? String(body.serialNumber).trim() : null,
        category: String(body?.category ?? 'أجهزة طبية عامة').trim() || 'أجهزة طبية عامة',
        roomLocation: String(body?.roomLocation ?? 'العيادة الرئيسية').trim() || 'العيادة الرئيسية',
        vendorId: body?.vendorId ? String(body.vendorId).trim() : null,
        purchaseDate: body?.purchaseDate ? String(body.purchaseDate).trim() : null,
        purchaseCost: Math.max(0, Number(body?.purchaseCost ?? 0) || 0),
        warrantyExpiry: body?.warrantyExpiry ? String(body.warrantyExpiry).trim() : null,
        nextMaintenanceDate: body?.nextMaintenanceDate
          ? String(body.nextMaintenanceDate).trim()
          : null,
        maintenanceCycleDays: Math.max(
          7,
          Math.round(Number(body?.maintenanceCycleDays ?? 90) || 90)
        ),
        status,
        notes: body?.notes ? String(body.notes).trim() : null,
        isActive: true,
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_DEVICE',
      entity: 'EquipmentDevice',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/equipment/devices');
    return NextResponse.json({ device: created }, { status: 201 });
  } catch (error: unknown) {
    console.error('POST /api/equipment/devices error:', error);
    const msg =
      error instanceof Error && error.message.toLowerCase().includes('unique')
        ? 'كود الجهاز مستخدم مسبقاً، يرجى اختيار كود مختلف'
        : 'تعذر تسجيل الجهاز الطبي';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'devices', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(equipmentDevices)
      .where(eq(equipmentDevices.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الجهاز غير موجود' }, { status: 404 });
    }

    const status =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(equipmentDevices)
      .set({
        name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        code: body?.code !== undefined ? String(body.code).trim() || existing.code : existing.code,
        brand: body?.brand !== undefined ? String(body.brand).trim() || null : existing.brand,
        model: body?.model !== undefined ? String(body.model).trim() || null : existing.model,
        serialNumber:
          body?.serialNumber !== undefined
            ? String(body.serialNumber).trim() || null
            : existing.serialNumber,
        category:
          body?.category !== undefined
            ? String(body.category).trim() || existing.category
            : existing.category,
        roomLocation:
          body?.roomLocation !== undefined
            ? String(body.roomLocation).trim() || existing.roomLocation
            : existing.roomLocation,
        vendorId:
          body?.vendorId !== undefined ? String(body.vendorId).trim() || null : existing.vendorId,
        purchaseDate:
          body?.purchaseDate !== undefined
            ? String(body.purchaseDate).trim() || null
            : existing.purchaseDate,
        purchaseCost:
          body?.purchaseCost !== undefined
            ? Math.max(0, Number(body.purchaseCost) || 0)
            : existing.purchaseCost,
        warrantyExpiry:
          body?.warrantyExpiry !== undefined
            ? String(body.warrantyExpiry).trim() || null
            : existing.warrantyExpiry,
        nextMaintenanceDate:
          body?.nextMaintenanceDate !== undefined
            ? String(body.nextMaintenanceDate).trim() || null
            : existing.nextMaintenanceDate,
        maintenanceCycleDays:
          body?.maintenanceCycleDays !== undefined
            ? Math.max(7, Math.round(Number(body.maintenanceCycleDays) || 90))
            : existing.maintenanceCycleDays,
        status,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(equipmentDevices.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_EQUIPMENT_DEVICE',
      entity: 'EquipmentDevice',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/equipment/devices');
    return NextResponse.json({ device: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/devices error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات الجهاز' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'devices', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(equipmentDevices)
      .where(eq(equipmentDevices.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الجهاز غير موجود' }, { status: 404 });
    }

    await db
      .update(equipmentDevices)
      .set({ isActive: false, status: 'RETIRED', updatedAt: new Date() })
      .where(eq(equipmentDevices.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'ARCHIVE_EQUIPMENT_DEVICE',
      entity: 'EquipmentDevice',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/devices error:', error);
    return NextResponse.json({ error: 'تعذر أرشفة الجهاز' }, { status: 500 });
  }
}
