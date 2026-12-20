import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { appointments, clinicRooms, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_ROOM_STATUSES = new Set([
  'AVAILABLE',
  'OCCUPIED',
  'CLEANING',
  'MAINTENANCE',
]);

function checkRoomsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['specialties:rooms']?.[action]);
}

function revalidateRoomPaths() {
  revalidatePath('/dashboard/specialties/rooms');
  revalidatePath('/dashboard/specialties/room-occupancy');
  revalidatePath('/dashboard/specialties');
  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/appointments/booking');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkRoomsPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض أدوار وغرف العيادات' },
      { status: 403 }
    );
  }

  try {
    const rows = await db
      .select({
        id: clinicRooms.id,
        name: clinicRooms.name,
        roomNumber: clinicRooms.roomNumber,
        floor: clinicRooms.floor,
        specialtyId: clinicRooms.specialtyId,
        specialtyName: specialties.name,
        status: clinicRooms.status,
        notes: clinicRooms.notes,
        isActive: clinicRooms.isActive,
        createdAt: clinicRooms.createdAt,
      })
      .from(clinicRooms)
      .leftJoin(specialties, eq(clinicRooms.specialtyId, specialties.id))
      .orderBy(asc(clinicRooms.floor), asc(clinicRooms.roomNumber), asc(clinicRooms.name));

    return NextResponse.json({ rooms: rows });
  } catch (error: any) {
    console.error('GET /api/specialties/rooms error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة الغرف والأدوار' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkRoomsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة غرف أو عيادات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const floor = typeof body?.floor === 'string' ? body.floor.trim() : '';
    const roomNumber =
      typeof body?.roomNumber === 'string' && body.roomNumber.trim()
        ? body.roomNumber.trim().slice(0, 30)
        : null;
    const specialtyId =
      typeof body?.specialtyId === 'string' && body.specialtyId.trim()
        ? body.specialtyId.trim()
        : null;
    const rawStatus =
      typeof body?.status === 'string' ? body.status.trim() : 'AVAILABLE';
    const status = ALLOWED_ROOM_STATUSES.has(rawStatus)
      ? rawStatus
      : 'AVAILABLE';
    const notes =
      typeof body?.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 300)
        : null;
    const isActive =
      body?.isActive === undefined ? true : Boolean(body.isActive);

    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم الغرفة أو العيادة' },
        { status: 400 }
      );
    }

    if (!floor) {
      return NextResponse.json(
        { error: 'يرجى تحديد الدور / الطابق' },
        { status: 400 }
      );
    }

    let specialtyName: string | null = null;
    if (specialtyId) {
      const [spec] = await db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, specialtyId))
        .limit(1);
      if (!spec) {
        return NextResponse.json(
          { error: 'التخصص المحدد غير موجود' },
          { status: 404 }
        );
      }
      specialtyName = spec.name;
    }

    const [created] = await db
      .insert(clinicRooms)
      .values({
        name,
        floor,
        roomNumber,
        specialtyId,
        status,
        notes,
        isActive,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CLINIC_ROOM',
      entity: 'clinic_rooms',
      entityId: created.id,
      newData: created,
    });

    revalidateRoomPaths();

    return NextResponse.json(
      {
        success: true,
        room: { ...created, specialtyName },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('POST /api/specialties/rooms error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر إضافة الغرفة الجديدة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkRoomsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل بيانات الغرف' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الغرفة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(clinicRooms)
      .where(eq(clinicRooms.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الغرفة غير موجودة' }, { status: 404 });
    }

    const updatePayload: Partial<typeof clinicRooms.$inferInsert> = {};

    if (body.name !== undefined) {
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      if (!cleanName || cleanName.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال اسم صحيح للغرفة' },
          { status: 400 }
        );
      }
      updatePayload.name = cleanName;
    }

    if (body.floor !== undefined) {
      const cleanFloor = typeof body.floor === 'string' ? body.floor.trim() : '';
      if (!cleanFloor) {
        return NextResponse.json(
          { error: 'يرجى تحديد الدور / الطابق' },
          { status: 400 }
        );
      }
      updatePayload.floor = cleanFloor;
    }

    if (body.roomNumber !== undefined) {
      updatePayload.roomNumber =
        typeof body.roomNumber === 'string' && body.roomNumber.trim()
          ? body.roomNumber.trim().slice(0, 30)
          : null;
    }

    if (body.specialtyId !== undefined) {
      const nextSpecId =
        typeof body.specialtyId === 'string' && body.specialtyId.trim()
          ? body.specialtyId.trim()
          : null;
      if (nextSpecId) {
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
      }
      updatePayload.specialtyId = nextSpecId;
    }

    if (body.status !== undefined) {
      const nextStatus =
        typeof body.status === 'string' ? body.status.trim() : '';
      if (!ALLOWED_ROOM_STATUSES.has(nextStatus)) {
        return NextResponse.json(
          { error: 'حالة الغرفة غير صالحة' },
          { status: 400 }
        );
      }
      updatePayload.status = nextStatus;
    }

    if (body.notes !== undefined) {
      updatePayload.notes =
        typeof body.notes === 'string' && body.notes.trim()
          ? body.notes.trim().slice(0, 300)
          : null;
    }

    if (body.isActive !== undefined) {
      updatePayload.isActive = Boolean(body.isActive);
    }

    const [updated] = await db
      .update(clinicRooms)
      .set(updatePayload)
      .where(eq(clinicRooms.id, id))
      .returning();

    let specialtyName: string | null = null;
    if (updated.specialtyId) {
      const [spec] = await db
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, updated.specialtyId))
        .limit(1);
      specialtyName = spec?.name || null;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CLINIC_ROOM',
      entity: 'clinic_rooms',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidateRoomPaths();

    return NextResponse.json({
      success: true,
      room: { ...updated, specialtyName },
    });
  } catch (error: any) {
    console.error('PATCH /api/specialties/rooms error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث بيانات الغرفة' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkRoomsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الغرف' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الغرفة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(clinicRooms)
      .where(eq(clinicRooms.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الغرفة غير موجودة' }, { status: 404 });
    }

    const [aptRef] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(eq(appointments.roomId, id))
      .limit(1);

    if (aptRef) {
      return NextResponse.json(
        {
          error:
            'لا يمكن حذف هذه الغرفة لارتباطها بمواعيد سابقة. يمكنك تعطيلها بدلاً من الحذف.',
        },
        { status: 409 }
      );
    }

    await db.delete(clinicRooms).where(eq(clinicRooms.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'clinic_rooms',
      entityId: id,
      snapshot: existing,
      reason: 'حذف غرفة عيادة',
    });

    revalidateRoomPaths();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/specialties/rooms error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الغرفة' },
      { status: 500 }
    );
  }
}
