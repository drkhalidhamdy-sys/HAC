import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  equipmentDevices,
  equipmentVendors,
  equipmentWarranties,
} from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_COVERAGE = new Set(['FULL', 'PARTS_ONLY', 'LABOR_ONLY']);
const ALLOWED_STATUSES = new Set(['VALID', 'EXPIRING_SOON', 'EXPIRED']);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'warranties', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [warranties, devices, vendors] = await Promise.all([
      db.select().from(equipmentWarranties).orderBy(desc(equipmentWarranties.createdAt)),
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
      db.select().from(equipmentVendors).orderBy(desc(equipmentVendors.createdAt)),
    ]);

    return NextResponse.json({
      warranties,
      devices: devices.filter((d) => d.isActive),
      vendors: vendors.filter((v) => v.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/warranties error:', error);
    return NextResponse.json({ error: 'تعذر جلب فواتير الأجهزة والضمان' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'warranties', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const deviceId = body?.deviceId ? String(body.deviceId).trim() : null;
    const vendorId = body?.vendorId ? String(body.vendorId).trim() : null;
    let deviceName = String(body?.deviceName ?? '').trim();
    let vendorName = String(body?.vendorName ?? '').trim();

    if (deviceId && !deviceName) {
      const [dev] = await db
        .select({ name: equipmentDevices.name })
        .from(equipmentDevices)
        .where(eq(equipmentDevices.id, deviceId));
      deviceName = dev?.name || '';
    }
    if (vendorId && !vendorName) {
      const [ven] = await db
        .select({ name: equipmentVendors.name })
        .from(equipmentVendors)
        .where(eq(equipmentVendors.id, vendorId));
      vendorName = ven?.name || '';
    }

    if (!deviceName || !vendorName) {
      return NextResponse.json(
        { error: 'يرجى تحديد الجهاز الطبي والمورّد/الشركة' },
        { status: 400 }
      );
    }

    const purchaseDate = String(
      body?.purchaseDate ?? new Date().toISOString().slice(0, 10)
    ).trim();
    const warrantyMonths = Math.max(
      0,
      Math.round(Number(body?.warrantyMonths ?? 12) || 12)
    );
    let warrantyEndDate = String(body?.warrantyEndDate ?? '').trim();
    if (!warrantyEndDate) {
      const d = new Date(purchaseDate);
      if (!Number.isNaN(d.getTime())) {
        d.setMonth(d.getMonth() + warrantyMonths);
        warrantyEndDate = d.toISOString().slice(0, 10);
      } else {
        warrantyEndDate = purchaseDate;
      }
    }

    const invoiceNumber =
      String(body?.invoiceNumber ?? '').trim() ||
      `EQ-INV-${Date.now().toString().slice(-6)}`;
    const coverageType = ALLOWED_COVERAGE.has(String(body?.coverageType))
      ? String(body.coverageType)
      : 'FULL';

    const todayStr = new Date().toISOString().slice(0, 10);
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);
    const soonStr = soon.toISOString().slice(0, 10);

    let computedStatus = 'VALID';
    if (warrantyEndDate < todayStr) computedStatus = 'EXPIRED';
    else if (warrantyEndDate <= soonStr) computedStatus = 'EXPIRING_SOON';

    const status = ALLOWED_STATUSES.has(String(body?.status))
      ? String(body.status)
      : computedStatus;

    const [created] = await db
      .insert(equipmentWarranties)
      .values({
        invoiceNumber,
        deviceId,
        deviceName,
        vendorId,
        vendorName,
        purchaseDate,
        amount: Math.max(0, Number(body?.amount ?? 0) || 0),
        warrantyMonths,
        warrantyEndDate,
        certificateNumber: body?.certificateNumber
          ? String(body.certificateNumber).trim()
          : null,
        coverageType,
        status,
        notes: body?.notes ? String(body.notes).trim() : null,
        createdById: auth.dbUser!.id,
      })
      .returning();

    if (deviceId && warrantyEndDate) {
      await db
        .update(equipmentDevices)
        .set({ warrantyExpiry: warrantyEndDate, updatedAt: new Date() })
        .where(eq(equipmentDevices.id, deviceId));
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_WARRANTY',
      entity: 'EquipmentWarranty',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ warranty: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/warranties error:', error);
    return NextResponse.json({ error: 'تعذر تسجيل فاتورة الجهاز والضمان' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'warranties', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentWarranties)
      .where(eq(equipmentWarranties.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    await db.delete(equipmentWarranties).where(eq(equipmentWarranties.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_EQUIPMENT_WARRANTY',
      entity: 'EquipmentWarranty',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/warranties error:', error);
    return NextResponse.json({ error: 'تعذر حذف السجل' }, { status: 500 });
  }
}
