import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  equipmentDevices,
  equipmentMaintenanceSchedules,
  equipmentVendors,
} from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_TASK_TYPES = new Set(['PREVENTIVE', 'CALIBRATION', 'CLEANING', 'INSPECTION']);
const ALLOWED_STATUSES = new Set([
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'OVERDUE',
  'CANCELLED',
]);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'schedule', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [schedules, devices, vendors] = await Promise.all([
      db
        .select()
        .from(equipmentMaintenanceSchedules)
        .orderBy(desc(equipmentMaintenanceSchedules.scheduledDate)),
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
      db.select().from(equipmentVendors).orderBy(desc(equipmentVendors.createdAt)),
    ]);

    return NextResponse.json({
      schedules,
      devices: devices.filter((d) => d.isActive),
      vendors: vendors.filter((v) => v.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/schedule error:', error);
    return NextResponse.json({ error: 'تعذر جلب جدول الصيانة الدورية' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'schedule', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const deviceId = body?.deviceId ? String(body.deviceId).trim() : null;
    const vendorId = body?.vendorId ? String(body.vendorId).trim() : null;
    let deviceName = String(body?.deviceName ?? '').trim();
    let vendorName = body?.vendorName ? String(body.vendorName).trim() : null;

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
      vendorName = ven?.name || null;
    }

    if (!deviceName) {
      return NextResponse.json({ error: 'يرجى تحديد الجهاز الطبي' }, { status: 400 });
    }

    const scheduledDate = String(
      body?.scheduledDate ?? new Date().toISOString().slice(0, 10)
    ).trim();
    const taskType = ALLOWED_TASK_TYPES.has(String(body?.taskType))
      ? String(body.taskType)
      : 'PREVENTIVE';

    const [created] = await db
      .insert(equipmentMaintenanceSchedules)
      .values({
        deviceId,
        deviceName,
        vendorId,
        vendorName,
        taskType,
        scheduledDate,
        technicianName: body?.technicianName ? String(body.technicianName).trim() : null,
        cost: Math.max(0, Number(body?.cost ?? 0) || 0),
        status: 'SCHEDULED',
        notes: body?.notes ? String(body.notes).trim() : null,
        createdById: auth.dbUser!.id,
      })
      .returning();

    if (deviceId) {
      await db
        .update(equipmentDevices)
        .set({ nextMaintenanceDate: scheduledDate, updatedAt: new Date() })
        .where(eq(equipmentDevices.id, deviceId));
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_MAINTENANCE_SCHEDULE',
      entity: 'EquipmentMaintenanceSchedule',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ schedule: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/schedule error:', error);
    return NextResponse.json({ error: 'تعذر جدولة موعد الصيانة' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'schedule', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) return NextResponse.json({ error: 'معرّف الموعد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentMaintenanceSchedules)
      .where(eq(equipmentMaintenanceSchedules.id, id));
    if (!existing) return NextResponse.json({ error: 'الموعد غير موجود' }, { status: 404 });

    const nextStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const completedDate =
      nextStatus === 'COMPLETED'
        ? String(body?.completedDate ?? new Date().toISOString().slice(0, 10)).trim()
        : existing.completedDate;

    const [updated] = await db
      .update(equipmentMaintenanceSchedules)
      .set({
        status: nextStatus,
        completedDate,
        cost:
          body?.cost !== undefined ? Math.max(0, Number(body.cost) || 0) : existing.cost,
        technicianName:
          body?.technicianName !== undefined
            ? String(body.technicianName).trim() || null
            : existing.technicianName,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(equipmentMaintenanceSchedules.id, id))
      .returning();

    if (nextStatus === 'COMPLETED' && existing.deviceId) {
      const [dev] = await db
        .select()
        .from(equipmentDevices)
        .where(eq(equipmentDevices.id, existing.deviceId));
      if (dev) {
        const nextDate = new Date();
        nextDate.setDate(nextDate.getDate() + (dev.maintenanceCycleDays || 90));
        await db
          .update(equipmentDevices)
          .set({
            nextMaintenanceDate: nextDate.toISOString().slice(0, 10),
            status: dev.status === 'MAINTENANCE' ? 'ACTIVE' : dev.status,
            updatedAt: new Date(),
          })
          .where(eq(equipmentDevices.id, dev.id));
      }
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_MAINTENANCE_SCHEDULE',
      entity: 'EquipmentMaintenanceSchedule',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ schedule: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/schedule error:', error);
    return NextResponse.json({ error: 'تعذر تحديث حالة الصيانة' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'schedule', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'معرّف الموعد مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentMaintenanceSchedules)
      .where(eq(equipmentMaintenanceSchedules.id, id));
    if (!existing) return NextResponse.json({ error: 'الموعد غير موجود' }, { status: 404 });

    await db
      .delete(equipmentMaintenanceSchedules)
      .where(eq(equipmentMaintenanceSchedules.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_MAINTENANCE_SCHEDULE',
      entity: 'EquipmentMaintenanceSchedule',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/schedule error:', error);
    return NextResponse.json({ error: 'تعذر حذف الموعد' }, { status: 500 });
  }
}
