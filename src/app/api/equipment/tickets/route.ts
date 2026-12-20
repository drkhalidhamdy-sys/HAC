import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  equipmentDevices,
  equipmentTickets,
  equipmentVendors,
} from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

const ALLOWED_PRIORITIES = new Set(['URGENT', 'HIGH', 'MEDIUM', 'LOW']);
const ALLOWED_STATUSES = new Set([
  'OPEN',
  'IN_PROGRESS',
  'WAITING_PARTS',
  'RESOLVED',
  'CLOSED',
]);

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'tickets', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [tickets, devices, vendors] = await Promise.all([
      db.select().from(equipmentTickets).orderBy(desc(equipmentTickets.createdAt)),
      db.select().from(equipmentDevices).orderBy(desc(equipmentDevices.createdAt)),
      db.select().from(equipmentVendors).orderBy(desc(equipmentVendors.createdAt)),
    ]);

    return NextResponse.json({
      tickets,
      devices: devices.filter((d) => d.isActive),
      vendors: vendors.filter((v) => v.isActive),
    });
  } catch (error) {
    console.error('GET /api/equipment/tickets error:', error);
    return NextResponse.json({ error: 'تعذر جلب بلاغات الأعطال' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'tickets', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const deviceId = body?.deviceId ? String(body.deviceId).trim() : null;
    const vendorId = body?.vendorId ? String(body.vendorId).trim() : null;
    let deviceName = String(body?.deviceName ?? '').trim();
    let vendorName = body?.vendorName ? String(body.vendorName).trim() : null;
    const title = String(body?.title ?? '').trim();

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

    if (!deviceName || !title) {
      return NextResponse.json(
        { error: 'يرجى تحديد الجهاز ووصف العطل' },
        { status: 400 }
      );
    }

    const priority = ALLOWED_PRIORITIES.has(String(body?.priority))
      ? String(body.priority)
      : 'MEDIUM';
    const ticketNumber = `TCK-${Date.now().toString().slice(-6)}`;

    const [created] = await db
      .insert(equipmentTickets)
      .values({
        ticketNumber,
        deviceId,
        deviceName,
        vendorId,
        vendorName,
        title,
        description: body?.description ? String(body.description).trim() : null,
        priority,
        status: 'OPEN',
        reportedByName:
          String(body?.reportedByName ?? auth.dbUser?.fullName ?? '').trim() || null,
        assignedTechnician: body?.assignedTechnician
          ? String(body.assignedTechnician).trim()
          : null,
        repairCost: Math.max(0, Number(body?.repairCost ?? 0) || 0),
        downtimeHours: Math.max(0, Number(body?.downtimeHours ?? 0) || 0),
        createdById: auth.dbUser!.id,
      })
      .returning();

    if (deviceId && (priority === 'URGENT' || body?.markDeviceOutOfService)) {
      await db
        .update(equipmentDevices)
        .set({ status: 'MAINTENANCE', updatedAt: new Date() })
        .where(eq(equipmentDevices.id, deviceId));
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_TICKET',
      entity: 'EquipmentTicket',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ ticket: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/tickets error:', error);
    return NextResponse.json({ error: 'تعذر تسجيل بلاغ العطل' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'tickets', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) return NextResponse.json({ error: 'معرّف البلاغ مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentTickets)
      .where(eq(equipmentTickets.id, id));
    if (!existing) return NextResponse.json({ error: 'البلاغ غير موجود' }, { status: 404 });

    const nextStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const isResolved = nextStatus === 'RESOLVED' || nextStatus === 'CLOSED';

    const [updated] = await db
      .update(equipmentTickets)
      .set({
        status: nextStatus,
        assignedTechnician:
          body?.assignedTechnician !== undefined
            ? String(body.assignedTechnician).trim() || null
            : existing.assignedTechnician,
        repairCost:
          body?.repairCost !== undefined
            ? Math.max(0, Number(body.repairCost) || 0)
            : existing.repairCost,
        downtimeHours:
          body?.downtimeHours !== undefined
            ? Math.max(0, Number(body.downtimeHours) || 0)
            : existing.downtimeHours,
        resolutionNotes:
          body?.resolutionNotes !== undefined
            ? String(body.resolutionNotes).trim() || null
            : existing.resolutionNotes,
        resolvedAt: isResolved ? existing.resolvedAt ?? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(equipmentTickets.id, id))
      .returning();

    if (isResolved && existing.deviceId) {
      await db
        .update(equipmentDevices)
        .set({ status: 'ACTIVE', updatedAt: new Date() })
        .where(eq(equipmentDevices.id, existing.deviceId));
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_EQUIPMENT_TICKET',
      entity: 'EquipmentTicket',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ ticket: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/tickets error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بلاغ العطل' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'tickets', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'معرّف البلاغ مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(equipmentTickets)
      .where(eq(equipmentTickets.id, id));
    if (!existing) return NextResponse.json({ error: 'البلاغ غير موجود' }, { status: 404 });

    await db.delete(equipmentTickets).where(eq(equipmentTickets.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'DELETE_EQUIPMENT_TICKET',
      entity: 'EquipmentTicket',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/tickets error:', error);
    return NextResponse.json({ error: 'تعذر حذف البلاغ' }, { status: 500 });
  }
}
