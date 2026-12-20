import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  equipmentContracts,
  equipmentDevices,
  equipmentVendors,
} from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_TYPES = new Set(['PREVENTIVE', 'COMPREHENSIVE', 'ON_CALL', 'CALIBRATION']);
const ALLOWED_STATUSES = new Set(['ACTIVE', 'EXPIRING', 'EXPIRED', 'CANCELLED']);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'contracts', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [contracts, devices, vendors] = await Promise.all([
      db.select().from(equipmentContracts).orderBy(desc(equipmentContracts.createdAt)),
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
      db.select().from(equipmentVendors).orderBy(desc(equipmentVendors.createdAt)),
    ]);

    return NextResponse.json({
      contracts,
      devices: devices.filter((d) => d.isActive),
      vendors: vendors.filter((v) => v.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/contracts error:', error);
    return NextResponse.json({ error: 'تعذر جلب عقود الصيانة' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'contracts', 'create');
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
        { error: 'يرجى تحديد الجهاز الطبي وشركة الصيانة' },
        { status: 400 }
      );
    }

    const startDate = String(body?.startDate ?? new Date().toISOString().slice(0, 10)).trim();
    const endDate = String(body?.endDate ?? '').trim();
    if (!endDate) {
      return NextResponse.json({ error: 'تاريخ انتهاء العقد مطلوب' }, { status: 400 });
    }

    const contractNumber =
      String(body?.contractNumber ?? '').trim() ||
      `CNT-${Date.now().toString().slice(-6)}`;
    const contractType = ALLOWED_TYPES.has(String(body?.contractType))
      ? String(body.contractType)
      : 'PREVENTIVE';
    const status = ALLOWED_STATUSES.has(String(body?.status))
      ? String(body.status)
      : 'ACTIVE';

    const [created] = await db
      .insert(equipmentContracts)
      .values({
        contractNumber,
        deviceId,
        deviceName,
        vendorId,
        vendorName,
        contractType,
        startDate,
        endDate,
        annualCost: Math.max(0, Number(body?.annualCost ?? 0) || 0),
        visitsPerYear: Math.max(1, Math.round(Number(body?.visitsPerYear ?? 4) || 4)),
        status,
        notes: body?.notes ? String(body.notes).trim() : null,
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_CONTRACT',
      entity: 'EquipmentContract',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ contract: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/contracts error:', error);
    return NextResponse.json({ error: 'تعذر حفظ عقد الصيانة' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'contracts', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) return NextResponse.json({ error: 'معرّف العقد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentContracts)
      .where(eq(equipmentContracts.id, id));
    if (!existing) return NextResponse.json({ error: 'العقد غير موجود' }, { status: 404 });

    const status =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(equipmentContracts)
      .set({
        status,
        endDate: body?.endDate ? String(body.endDate).trim() : existing.endDate,
        annualCost:
          body?.annualCost !== undefined
            ? Math.max(0, Number(body.annualCost) || 0)
            : existing.annualCost,
        visitsPerYear:
          body?.visitsPerYear !== undefined
            ? Math.max(1, Math.round(Number(body.visitsPerYear) || 4))
            : existing.visitsPerYear,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(equipmentContracts.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_EQUIPMENT_CONTRACT',
      entity: 'EquipmentContract',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ contract: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/contracts error:', error);
    return NextResponse.json({ error: 'تعذر تحديث عقد الصيانة' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'contracts', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'معرّف العقد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentContracts)
      .where(eq(equipmentContracts.id, id));
    if (!existing) return NextResponse.json({ error: 'العقد غير موجود' }, { status: 404 });

    await db.delete(equipmentContracts).where(eq(equipmentContracts.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_EQUIPMENT_CONTRACT',
      entity: 'EquipmentContract',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/contracts error:', error);
    return NextResponse.json({ error: 'تعذر حذف العقد' }, { status: 500 });
  }
}
