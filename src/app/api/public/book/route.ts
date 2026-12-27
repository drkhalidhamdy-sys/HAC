import { NextResponse } from 'next/server';
import { and, eq, gte, lt } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { appointments, doctors, patients, specialties } from '@/db/schema.ts';
import { generateNextPatientFileNumber } from '@/lib/numbering';

const ALLOWED_TIME_SLOTS = new Set([
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
  '21:30',
]);

const ALLOWED_TYPES = new Set(['EXAMINATION', 'FOLLOW_UP', 'CONSULTATION']);

// Lightweight in-memory sliding-window limiter for public booking submissions
const bookingRateWindow = new Map<string, number[]>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 6;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (bookingRateWindow.get(key) || []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  );
  if (recent.length >= RATE_MAX_REQUESTS) {
    bookingRateWindow.set(key, recent);
    return true;
  }
  recent.push(now);
  bookingRateWindow.set(key, recent);
  return false;
}

function normalizePhone(raw: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const western = raw.replace(/[٠-٩]/g, (d) =>
    String(arabicDigits.indexOf(d))
  );
  return western.replace(/[^\d+]/g, '').replace(/^\+/, '').trim();
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'بيانات الطلب غير صالحة' },
        { status: 400 }
      );
    }

    const fullName = String(body.fullName || '').trim().slice(0, 120);
    const phoneRaw = String(body.phone || '').trim();
    const phone = normalizePhone(phoneRaw);
    const specialtyId = String(body.specialtyId || '').trim();
    const requestedDoctorId = String(body.doctorId || '').trim();
    const appointmentDateStr = String(body.appointmentDate || '').trim();
    const timeSlot = String(body.timeSlot || '10:00').trim();
    const rawType = String(body.type || 'EXAMINATION').trim().toUpperCase();
    const notes = String(body.notes || '').trim().slice(0, 400);

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال الاسم الكامل للمريض' },
        { status: 400 }
      );
    }

    if (!/^\d{8,16}$/.test(phone)) {
      return NextResponse.json(
        { error: 'يرجى إدخال رقم هاتف صحيح (من 8 إلى 16 رقماً)' },
        { status: 400 }
      );
    }

    if (!specialtyId) {
      return NextResponse.json(
        { error: 'يرجى اختيار التخصص الطبي المطلوب' },
        { status: 400 }
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDateStr)) {
      return NextResponse.json(
        { error: 'يرجى اختيار تاريخ صحيح للموعد' },
        { status: 400 }
      );
    }

    const [year, month, day] = appointmentDateStr.split('-').map(Number);
    const parsedDate = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.getFullYear() !== year ||
      parsedDate.getMonth() !== month - 1 ||
      parsedDate.getDate() !== day
    ) {
      return NextResponse.json(
        { error: 'التاريخ المختار غير صالح' },
        { status: 400 }
      );
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const maxFuture = new Date(todayStart);
    maxFuture.setDate(maxFuture.getDate() + 90);

    if (parsedDate < todayStart) {
      return NextResponse.json(
        { error: 'لا يمكن حجز موعد في تاريخ سابق' },
        { status: 400 }
      );
    }
    if (parsedDate > maxFuture) {
      return NextResponse.json(
        { error: 'يمكن الحجز المسبق حتى 90 يوماً قادماً فقط' },
        { status: 400 }
      );
    }

    if (!ALLOWED_TIME_SLOTS.has(timeSlot)) {
      return NextResponse.json(
        { error: 'يرجى اختيار وقت متاح من قائمة المواعيد' },
        { status: 400 }
      );
    }

    const type = ALLOWED_TYPES.has(rawType) ? rawType : 'EXAMINATION';

    // Rate limit by client IP + phone
    const ipHeader =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (isRateLimited(`ip:${ipHeader}`) || isRateLimited(`phone:${phone}`)) {
      return NextResponse.json(
        {
          error:
            'تم إرسال عدة طلبات حجز خلال وقت قصير، يرجى المحاولة بعد قليل أو التواصل هاتفياً مع الاستقبال',
        },
        { status: 429 }
      );
    }

    // 1. Validate active specialty
    const [specialtyRow] = await db
      .select({ id: specialties.id, name: specialties.name })
      .from(specialties)
      .where(
        and(eq(specialties.id, specialtyId), eq(specialties.isActive, true))
      )
      .limit(1);

    if (!specialtyRow) {
      return NextResponse.json(
        { error: 'التخصص الطبي المختار غير متاح حالياً' },
        { status: 404 }
      );
    }

    // 2. Validate or resolve active doctor for this specialty
    let doctorRow: { id: string; fullName: string; specialtyId: string } | undefined;
    if (requestedDoctorId) {
      [doctorRow] = await db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
        })
        .from(doctors)
        .where(
          and(
            eq(doctors.id, requestedDoctorId),
            eq(doctors.specialtyId, specialtyRow.id),
            eq(doctors.isActive, true)
          )
        )
        .limit(1);
    } else {
      [doctorRow] = await db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
        })
        .from(doctors)
        .where(
          and(
            eq(doctors.specialtyId, specialtyRow.id),
            eq(doctors.isActive, true)
          )
        )
        .limit(1);
    }

    if (!doctorRow) {
      return NextResponse.json(
        {
          error:
            'لا يوجد طبيب متاح حالياً لهذا التخصص، يرجى التواصل هاتفياً مع الاستقبال',
        },
        { status: 404 }
      );
    }

    // 3. Find or create patient by normalized phone (never leak existing patient data)
    let [patientRow] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.phone, phone))
      .limit(1);

    if (!patientRow) {
      const fileNumber = await generateNextPatientFileNumber(db);
      const [created] = await db
        .insert(patients)
        .values({
          fileNumber,
          fullName,
          phone,
          leadSource: 'WEBSITE',
        })
        .returning({ id: patients.id });
      patientRow = created;
    }

    // 4. Prevent duplicate booking for the same patient, doctor, day, and slot
    const dayStart = new Date(year, month - 1, day, 0, 0, 0, 0);
    const dayEnd = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
    const [duplicateApt] = await db
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.patientId, patientRow.id),
          eq(appointments.doctorId, doctorRow.id),
          eq(appointments.timeSlot, timeSlot),
          gte(appointments.appointmentDate, dayStart),
          lt(appointments.appointmentDate, dayEnd)
        )
      )
      .limit(1);

    if (duplicateApt) {
      return NextResponse.json(
        { error: 'لديك موعد مسجل بالفعل في نفس اليوم والتوقيت مع هذا الطبيب' },
        { status: 409 }
      );
    }

    // 5. Insert scheduled appointment directly into Reception queue
    const combinedNotes = notes
      ? `[حجز إلكتروني من الموقع] ${notes}`
      : '[حجز إلكتروني من الموقع]';

    const [createdAppointment] = await db
      .insert(appointments)
      .values({
        patientId: patientRow.id,
        doctorId: doctorRow.id,
        specialtyId: specialtyRow.id,
        appointmentDate: parsedDate,
        timeSlot,
        type,
        status: 'SCHEDULED',
        notes: combinedNotes,
      })
      .returning({ id: appointments.id });

    revalidatePath('/dashboard/appointments');
    revalidatePath('/dashboard/appointments/schedule');
    revalidatePath('/dashboard/patients');

    const bookingRef = `WEB-${createdAppointment.id.slice(0, 6).toUpperCase()}`;

    return NextResponse.json(
      {
        success: true,
        booking: {
          reference: bookingRef,
          patientName: fullName,
          specialtyName: specialtyRow.name,
          doctorName: doctorRow.fullName,
          appointmentDate: appointmentDateStr,
          timeSlot,
          type,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/public/book error:', error);
    return NextResponse.json(
      { error: 'تعذر إتمام الحجز حالياً، يرجى المحاولة مرة أخرى' },
      { status: 500 }
    );
  }
}
