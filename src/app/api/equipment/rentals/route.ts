import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { equipmentDevices, equipmentRentals } from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_DIRECTIONS = new Set(['OUTBOUND', 'INBOUND']);
const ALLOWED_RATES = new Set(['DAILY', 'WEEKLY', 'MONTHLY']);
const ALLOWED_STATUSES = new Set(['ACTIVE', 'RETURNED', 'OVERDUE', 'CANCELLED']);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'rentals', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [rentals, devices] = await Promise.all([
      db.select().from(equipmentRentals).orderBy(desc(equipmentRentals.createdAt)),
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
    ]);

    return NextResponse.json({
      rentals,
      devices: devices.filter((d) => d.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/rentals error:', error);
    return NextResponse.json({ error: 'تعذر جلب سجلات تأجير الأجهزة' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'rentals', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const deviceId = body?.deviceId ? String(body.deviceId).trim() : null;
    let deviceName = String(body?.deviceName ?? '').trim();
    const partyName = String(body?.partyName ?? '').trim();

    if (deviceId && !deviceName) {
      const [dev] = await db
        .select({ name: equipmentDevices.name })
        .from(equipmentDevices)
        .where(eq(equipmentDevices.id, deviceId));
      deviceName = dev?.name || '';
    }

    if (!deviceName || !partyName) {
      return NextResponse.json(
        { error: 'يرجى تحديد الجهاز واسم الجهة المستأجرة أو المؤجرة' },
        { status: 400 }
      );
    }

    const startDate = String(
      body?.startDate ?? new Date().toISOString().slice(0, 10)
    ).trim();
    const endDate = String(body?.endDate ?? '').trim();
    if (!endDate) {
      return NextResponse.json({ error: 'تاريخ انتهاء التأجير مطلوب' }, { status: 400 });
    }

    const direction = ALLOWED_DIRECTIONS.has(String(body?.direction))
      ? String(body.direction)
      : 'OUTBOUND';
    const rateType = ALLOWED_RATES.has(String(body?.rateType))
      ? String(body.rateType)
      : 'MONTHLY';
    const rateAmount = Math.max(0, Number(body?.rateAmount ?? 0) || 0);
    const totalAmount = Math.max(0, Number(body?.totalAmount ?? rateAmount) || rateAmount);
    const depositAmount = Math.max(0, Number(body?.depositAmount ?? 0) || 0);
    const rentalNumber = `RNT-${Date.now().toString().slice(-6)}`;

    const [created] = await db
      .insert(equipmentRentals)
      .values({
        rentalNumber,
        deviceId,
        deviceName,
        direction,
        partyName,
        partyPhone: body?.partyPhone ? String(body.partyPhone).trim() : null,
        startDate,
        endDate,
        rateType,
        rateAmount,
        totalAmount,
        depositAmount,
        status: 'ACTIVE',
        notes: body?.notes ? String(body.notes).trim() : null,
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_RENTAL',
      entity: 'EquipmentRental',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ rental: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/rentals error:', error);
    return NextResponse.json({ error: 'تعذر تسجيل عقد التأجير' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'rentals', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) return NextResponse.json({ error: 'معرّف العقد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentRentals)
      .where(eq(equipmentRentals.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    const nextStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(equipmentRentals)
      .set({
        status: nextStatus,
        endDate: body?.endDate ? String(body.endDate).trim() : existing.endDate,
        totalAmount:
          body?.totalAmount !== undefined
            ? Math.max(0, Number(body.totalAmount) || 0)
            : existing.totalAmount,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(equipmentRentals.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_EQUIPMENT_RENTAL',
      entity: 'EquipmentRental',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ rental: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/rentals error:', error);
    return NextResponse.json({ error: 'تعذر تحديث حالة التأجير' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'rentals', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'معرّف العقد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentRentals)
      .where(eq(equipmentRentals.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    await db.delete(equipmentRentals).where(eq(equipmentRentals.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_EQUIPMENT_RENTAL',
      entity: 'EquipmentRental',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/rentals error:', error);
    return NextResponse.json({ error: 'تعذر حذف السجل' }, { status: 500 });
  }
}
