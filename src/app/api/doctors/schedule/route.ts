import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { clinicRooms, doctors, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit, logDeletion } from '@/lib/security';
import {
  DoctorShiftSlot,
  SCHEDULE_TIME_RE as TIME_RE,
  sanitizeWorkSchedule,
} from '@/lib/doctor-schedule';

import { checkHrSchedulePermission } from '@/lib/hr-schedules';

function checkSchedulePermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  return checkHrSchedulePermission(dbUser, action);
}

function revalidateSchedulePaths() {
  revalidatePath('/dashboard/hr/shifts');
  revalidatePath('/dashboard/doctors');
  revalidatePath('/dashboard/doctors/schedule');
  revalidatePath('/dashboard/doctors/list');
  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/appointments/booking');
  revalidatePath('/dashboard/specialties/room-occupancy');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const doctorId = searchParams.get('doctorId')?.trim() || '';

    const rows = await db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        phone: doctors.phone,
        specialtyId: doctors.specialtyId,
        specialtyName: specialties.name,
        workSchedule: doctors.workSchedule,
        isActive: doctors.isActive,
      })
      .from(doctors)
      .leftJoin(specialties, eq(doctors.specialtyId, specialties.id))
      .where(doctorId ? eq(doctors.id, doctorId) : undefined)
      .orderBy(asc(doctors.fullName));

    return NextResponse.json(
      rows.map((d) => ({
        id: d.id,
        fullName: d.fullName,
        phone: d.phone || '',
        specialtyId: d.specialtyId,
        specialtyName: d.specialtyName || 'غير محدد',
        isActive: Boolean(d.isActive),
        slots: sanitizeWorkSchedule(d.workSchedule),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/doctors/schedule error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب جدول الأطباء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSchedulePermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة مواعيد بجدول الأطباء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const doctorId = typeof body?.doctorId === 'string' ? body.doctorId.trim() : '';
    const startTime = typeof body?.startTime === 'string' ? body.startTime.trim() : '';
    const endTime = typeof body?.endTime === 'string' ? body.endTime.trim() : '';
    const roomId =
      typeof body?.roomId === 'string' && body.roomId.trim()
        ? body.roomId.trim()
        : null;
    const maxPatients = Math.max(
      1,
      Math.min(200, Math.floor(Number(body?.maxPatients || 15)))
    );
    const notes =
      typeof body?.notes === 'string' ? body.notes.trim().slice(0, 200) : '';
    const isActive = body?.isActive === undefined ? true : Boolean(body.isActive);

    const rawDays: number[] = Array.isArray(body?.daysOfWeek)
      ? body.daysOfWeek.map((d: any) => Number(d))
      : body?.dayOfWeek !== undefined
        ? [Number(body.dayOfWeek)]
        : [];

    const uniqueDays = Array.from(
      new Set(rawDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    );

    if (!doctorId) {
      return NextResponse.json({ error: 'يجب اختيار الطبيب' }, { status: 400 });
    }
    if (uniqueDays.length === 0) {
      return NextResponse.json(
        { error: 'يجب اختيار يوم واحد على الأقل من أيام الأسبوع' },
        { status: 400 }
      );
    }
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
      return NextResponse.json(
        { error: 'صيغة وقت البداية والنهاية غير صحيحة' },
        { status: 400 }
      );
    }
    if (endTime <= startTime) {
      return NextResponse.json(
        { error: 'وقت نهاية العيادة يجب أن يكون بعد وقت البداية' },
        { status: 400 }
      );
    }

    const [doc] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, doctorId))
      .limit(1);

    if (!doc) {
      return NextResponse.json({ error: 'الطبيب المحدد غير موجود' }, { status: 404 });
    }

    let resolvedRoomName = '';
    if (roomId) {
      const [room] = await db
        .select({ id: clinicRooms.id, name: clinicRooms.name, floor: clinicRooms.floor })
        .from(clinicRooms)
        .where(eq(clinicRooms.id, roomId))
        .limit(1);
      if (room) {
        resolvedRoomName = room.floor ? `${room.name} (${room.floor})` : room.name;
      }
    }

    const currentSlots = sanitizeWorkSchedule(doc.workSchedule);
    const addedSlots: DoctorShiftSlot[] = [];

    for (const day of uniqueDays) {
      const hasOverlap = currentSlots.some(
        (s) =>
          s.dayOfWeek === day &&
          s.startTime < endTime &&
          s.endTime > startTime
      );
      if (hasOverlap) {
        return NextResponse.json(
          { error: 'يوجد تداخل في المواعيد لنفس الطبيب في أحد الأيام المختارة' },
          { status: 409 }
        );
      }

      addedSlots.push({
        id: crypto.randomUUID(),
        dayOfWeek: day,
        startTime,
        endTime,
        roomId,
        roomName: resolvedRoomName,
        maxPatients,
        notes,
        isActive,
      });
    }

    const nextSlots = [...currentSlots, ...addedSlots];

    await db
      .update(doctors)
      .set({ workSchedule: nextSlots })
      .where(eq(doctors.id, doctorId));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'ADD_DOCTOR_SCHEDULE_SLOTS',
      entity: 'doctors',
      entityId: doctorId,
      newData: { doctorName: doc.fullName, addedSlots },
    });

    revalidateSchedulePaths();

    return NextResponse.json(
      { success: true, slots: nextSlots, addedCount: addedSlots.length },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('POST /api/doctors/schedule error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ موعد الطبيب' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSchedulePermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل جدول الأطباء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const doctorId = typeof body?.doctorId === 'string' ? body.doctorId.trim() : '';
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';

    if (!doctorId || !slotId) {
      return NextResponse.json(
        { error: 'معرف الطبيب ومعرف الفترة مطلوبان' },
        { status: 400 }
      );
    }

    const [doc] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, doctorId))
      .limit(1);

    if (!doc) {
      return NextResponse.json({ error: 'الطبيب المحدد غير موجود' }, { status: 404 });
    }

    const currentSlots = sanitizeWorkSchedule(doc.workSchedule);
    const target = currentSlots.find((s) => s.id === slotId);
    if (!target) {
      return NextResponse.json({ error: 'الفترة الزمنية غير موجودة' }, { status: 404 });
    }

    const nextDay =
      body?.dayOfWeek !== undefined ? Number(body.dayOfWeek) : target.dayOfWeek;
    const nextStart =
      typeof body?.startTime === 'string' ? body.startTime.trim() : target.startTime;
    const nextEnd =
      typeof body?.endTime === 'string' ? body.endTime.trim() : target.endTime;

    if (!Number.isInteger(nextDay) || nextDay < 0 || nextDay > 6) {
      return NextResponse.json({ error: 'اليوم المحدد غير صالح' }, { status: 400 });
    }
    if (!TIME_RE.test(nextStart) || !TIME_RE.test(nextEnd) || nextEnd <= nextStart) {
      return NextResponse.json(
        { error: 'يرجى التأكد من أن وقت النهاية بعد وقت البداية' },
        { status: 400 }
      );
    }

    const hasOverlap = currentSlots.some(
      (s) =>
        s.id !== slotId &&
        s.dayOfWeek === nextDay &&
        s.startTime < nextEnd &&
        s.endTime > nextStart
    );
    if (hasOverlap) {
      return NextResponse.json(
        { error: 'يوجد تداخل زمني مع فترة أخرى لنفس الطبيب في هذا اليوم' },
        { status: 409 }
      );
    }

    let nextRoomId = target.roomId;
    let nextRoomName = target.roomName;
    if (body?.roomId !== undefined) {
      nextRoomId =
        typeof body.roomId === 'string' && body.roomId.trim()
          ? body.roomId.trim()
          : null;
      nextRoomName = '';
      if (nextRoomId) {
        const [room] = await db
          .select({ id: clinicRooms.id, name: clinicRooms.name, floor: clinicRooms.floor })
          .from(clinicRooms)
          .where(eq(clinicRooms.id, nextRoomId))
          .limit(1);
        if (room) {
          nextRoomName = room.floor ? `${room.name} (${room.floor})` : room.name;
        }
      }
    }

    const updatedSlot: DoctorShiftSlot = {
      ...target,
      dayOfWeek: nextDay,
      startTime: nextStart,
      endTime: nextEnd,
      roomId: nextRoomId,
      roomName: nextRoomName,
      maxPatients:
        body?.maxPatients !== undefined
          ? Math.max(1, Math.min(200, Math.floor(Number(body.maxPatients || 15))))
          : target.maxPatients,
      notes:
        body?.notes !== undefined
          ? String(body.notes || '').trim().slice(0, 200)
          : target.notes,
      isActive:
        body?.isActive !== undefined ? Boolean(body.isActive) : target.isActive,
    };

    const nextSlots = currentSlots.map((s) => (s.id === slotId ? updatedSlot : s));

    await db
      .update(doctors)
      .set({ workSchedule: nextSlots })
      .where(eq(doctors.id, doctorId));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_DOCTOR_SCHEDULE_SLOT',
      entity: 'doctors',
      entityId: doctorId,
      oldData: target,
      newData: updatedSlot,
    });

    revalidateSchedulePaths();
    return NextResponse.json({ success: true, slot: updatedSlot, slots: nextSlots });
  } catch (error: any) {
    console.error('PATCH /api/doctors/schedule error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الموعد' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkSchedulePermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف مواعيد من جدول الأطباء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const doctorId = searchParams.get('doctorId')?.trim() || '';
    const slotId = searchParams.get('slotId')?.trim() || '';

    if (!doctorId || !slotId) {
      return NextResponse.json(
        { error: 'معرف الطبيب ومعرف الفترة مطلوبان' },
        { status: 400 }
      );
    }

    const [doc] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.id, doctorId))
      .limit(1);

    if (!doc) {
      return NextResponse.json({ error: 'الطبيب المحدد غير موجود' }, { status: 404 });
    }

    const currentSlots = sanitizeWorkSchedule(doc.workSchedule);
    const target = currentSlots.find((s) => s.id === slotId);
    if (!target) {
      return NextResponse.json({ error: 'الفترة الزمنية غير موجودة' }, { status: 404 });
    }

    const nextSlots = currentSlots.filter((s) => s.id !== slotId);

    await db
      .update(doctors)
      .set({ workSchedule: nextSlots })
      .where(eq(doctors.id, doctorId));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'doctor_schedule_slot',
      entityId: `${doctorId}:${slotId}`,
      snapshot: { doctorId, doctorName: doc.fullName, slot: target },
      reason: 'حذف فترة عيادة من جدول الطبيب',
    });

    revalidateSchedulePaths();
    return NextResponse.json({ success: true, slots: nextSlots });
  } catch (error: any) {
    console.error('DELETE /api/doctors/schedule error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الفترة' },
      { status: 500 }
    );
  }
}
