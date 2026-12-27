import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { count, desc, eq, ilike } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { appointments, doctors, patients, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import { generateNextPatientFileNumber } from '@/lib/numbering';
import { awardAppointmentPointsIfEligible } from '@/lib/hr-points-server';

const ALLOWED_STATUSES = new Set([
  'SCHEDULED',
  'ARRIVED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]);

const ALLOWED_TYPES = new Set(['EXAMINATION', 'FOLLOW_UP']);

function checkAppointmentsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['appointments:booking']?.[action]);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const list = await db.query.appointments.findMany({
      with: { patient: true, doctor: true, specialty: true },
      orderBy: [desc(appointments.appointmentDate)],
      limit: 100,
    });

    return NextResponse.json(
      list.map((a) => ({
        ...a,
        date: a.appointmentDate,
        patientName: a.patient?.fullName || '',
        doctorName: a.doctor?.fullName || '',
        patient: a.patient ? { ...a.patient, name: a.patient.fullName } : null,
        doctor: a.doctor ? { ...a.doctor, name: a.doctor.fullName } : null,
      }))
    );
  } catch (error: any) {
    console.error('Appointments GET error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر جلب المواعيد' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    let patientId = body.patientId ? String(body.patientId) : '';
    const patientName = String(body.patientName || '').trim();
    const patientPhone = String(body.patientPhone || '').trim();

    if (!patientId) {
      if (!patientName || !patientPhone) {
        return NextResponse.json({ error: 'يرجى إدخال اسم المريض ورقم الهاتف' }, { status: 400 });
      }
      const [existingPatient] = await db
        .select()
        .from(patients)
        .where(eq(patients.phone, patientPhone))
        .limit(1);

      if (existingPatient) {
        patientId = existingPatient.id;
      } else {
        const fileNumber = await generateNextPatientFileNumber(db);
        const [createdPatient] = await db
          .insert(patients)
          .values({
            fileNumber,
            fullName: patientName,
            phone: patientPhone,
          })
          .returning();
        patientId = createdPatient.id;
      }
    }

    let doctorId = body.doctorId ? String(body.doctorId) : '';
    let specialtyId = body.specialtyId ? String(body.specialtyId) : '';
    const doctorName = String(body.doctorName || '').trim();

    if (!doctorId) {
      let matchedDoc;
      if (doctorName) {
        [matchedDoc] = await db
          .select()
          .from(doctors)
          .where(ilike(doctors.fullName, `%${doctorName}%`))
          .limit(1);
      }
      if (!matchedDoc) {
        [matchedDoc] = await db.select().from(doctors).where(eq(doctors.isActive, true)).limit(1);
      }
      if (!matchedDoc) {
        return NextResponse.json(
          { error: 'يرجى إضافة طبيب واحد على الأقل من قسم الأطباء قبل حجز موعد' },
          { status: 400 }
        );
      }
      doctorId = matchedDoc.id;
      if (!specialtyId) specialtyId = matchedDoc.specialtyId;
    }

    if (!specialtyId) {
      const [doc] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
      if (doc?.specialtyId) {
        specialtyId = doc.specialtyId;
      } else {
        const [spec] = await db.select().from(specialties).limit(1);
        specialtyId = spec?.id || '';
      }
    }

    if (!specialtyId) {
      return NextResponse.json({ error: 'يرجى إضافة تخصص طبي أولاً' }, { status: 400 });
    }

    const rawDate = body.appointmentDate || body.date;
    const appointmentDate = rawDate ? new Date(rawDate) : new Date();

    const [created] = await db
      .insert(appointments)
      .values({
        patientId,
        doctorId,
        specialtyId,
        appointmentDate,
        timeSlot: String(body.timeSlot || '10:00 ص'),
        type: String(body.type || 'EXAMINATION'),
        status: String(body.status || 'SCHEDULED'),
        notes: body.notes ? String(body.notes) : null,
      })
      .returning();

    let resolvedPatientName = patientName;
    if (!resolvedPatientName && patientId) {
      const [pat] = await db
        .select({ fullName: patients.fullName })
        .from(patients)
        .where(eq(patients.id, patientId))
        .limit(1);
      resolvedPatientName = pat?.fullName || '';
    }

    await awardAppointmentPointsIfEligible({
      appointmentId: created.id,
      employeeId: auth.dbUser.id,
      patientName: resolvedPatientName,
      timeSlot: created.timeSlot,
      createdAt: created.createdAt || new Date(),
      createdById: auth.dbUser.id,
    });

    revalidatePath('/dashboard/appointments/booking');
    revalidatePath('/dashboard/appointments/waiting-list');
    revalidatePath('/dashboard/hr/incentives');
    revalidatePath('/dashboard/hr/performance');
    revalidatePath('/dashboard/workspace/my-tasks');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, appointment: created });
  } catch (error: any) {
    console.error('Appointments POST error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر حجز الموعد' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkAppointmentsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل المواعيد' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الموعد مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الموعد غير موجود' }, { status: 404 });
    }

    const updatePayload: Partial<typeof appointments.$inferInsert> = {};

    if (body.status !== undefined) {
      const nextStatus = typeof body.status === 'string' ? body.status.trim() : '';
      if (!ALLOWED_STATUSES.has(nextStatus)) {
        return NextResponse.json({ error: 'حالة الموعد غير صالحة' }, { status: 400 });
      }
      updatePayload.status = nextStatus;
    }

    if (body.type !== undefined) {
      const nextType = typeof body.type === 'string' ? body.type.trim() : '';
      if (!ALLOWED_TYPES.has(nextType)) {
        return NextResponse.json({ error: 'نوع الزيارة غير صالح' }, { status: 400 });
      }
      updatePayload.type = nextType;
    }

    if (body.appointmentDate !== undefined) {
      const parsedDate = new Date(String(body.appointmentDate));
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: 'تاريخ الموعد غير صالح' }, { status: 400 });
      }
      updatePayload.appointmentDate = parsedDate;
    }

    if (body.timeSlot !== undefined) {
      const nextSlot = typeof body.timeSlot === 'string' ? body.timeSlot.trim() : '';
      if (!nextSlot || nextSlot.length > 40) {
        return NextResponse.json({ error: 'وقت الموعد غير صالح' }, { status: 400 });
      }
      updatePayload.timeSlot = nextSlot;
    }

    if (body.patientId !== undefined) {
      const nextPatientId = typeof body.patientId === 'string' ? body.patientId.trim() : '';
      if (nextPatientId) {
        const [p] = await db
          .select({ id: patients.id })
          .from(patients)
          .where(eq(patients.id, nextPatientId))
          .limit(1);
        if (!p) {
          return NextResponse.json({ error: 'المريض المختار غير موجود' }, { status: 400 });
        }
        updatePayload.patientId = nextPatientId;
      }
    }

    if (body.doctorId !== undefined) {
      const nextDoctorId = typeof body.doctorId === 'string' ? body.doctorId.trim() : '';
      if (nextDoctorId) {
        const [d] = await db
          .select({ id: doctors.id, specialtyId: doctors.specialtyId })
          .from(doctors)
          .where(eq(doctors.id, nextDoctorId))
          .limit(1);
        if (!d) {
          return NextResponse.json({ error: 'الطبيب المختار غير موجود' }, { status: 400 });
        }
        updatePayload.doctorId = nextDoctorId;
        if (!body.specialtyId && d.specialtyId) {
          updatePayload.specialtyId = d.specialtyId;
        }
      }
    }

    if (body.specialtyId !== undefined) {
      const nextSpecId = typeof body.specialtyId === 'string' ? body.specialtyId.trim() : '';
      if (nextSpecId) {
        const [s] = await db
          .select({ id: specialties.id })
          .from(specialties)
          .where(eq(specialties.id, nextSpecId))
          .limit(1);
        if (!s) {
          return NextResponse.json({ error: 'التخصص المختار غير موجود' }, { status: 400 });
        }
        updatePayload.specialtyId = nextSpecId;
      }
    }

    if (body.notes !== undefined) {
      updatePayload.notes =
        typeof body.notes === 'string' && body.notes.trim()
          ? body.notes.trim().slice(0, 500)
          : null;
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ success: true, appointment: existing });
    }

    const [updated] = await db
      .update(appointments)
      .set(updatePayload)
      .where(eq(appointments.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_APPOINTMENT',
      entity: 'appointments',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/appointments/booking');
    revalidatePath('/dashboard/appointments/waiting-list');
    revalidatePath('/dashboard');

    return NextResponse.json({ success: true, appointment: updated });
  } catch (error) {
    console.error('Appointments PATCH error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات الموعد' }, { status: 500 });
  }
}
