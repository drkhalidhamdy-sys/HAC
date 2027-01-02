import { NextResponse } from 'next/server';
import { and, asc, desc, eq, gte, inArray, isNull, lt, or } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  appointments,
  centerSettings,
  crmReviews,
  doctors,
  invoices,
  patients,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import { canAccessCrm, REVIEW_CHANNELS } from '@/lib/crm';
import { getUserSystemSignature } from '@/lib/user-signature';

const VALID_CHANNELS = new Set<string>(REVIEW_CHANNELS.map((c) => c.id));
const VALID_STATUSES = new Set<string>(['NEW', 'PUBLISHED', 'HIDDEN']);

function getYesterdayDateString(): string {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(yesterday);
  } catch {
    return yesterday.toISOString().slice(0, 10);
  }
}

function normalizePhoneDigits(phone: string | null | undefined): string {
  const westernized = String(phone || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const digits = westernized.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'reviews', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض آراء المرضى' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const visitDateParam = searchParams.get('visitDate')?.trim() || '';
    const visitDate = /^\d{4}-\d{2}-\d{2}$/.test(visitDateParam)
      ? visitDateParam
      : getYesterdayDateString();

    const dayStart = new Date(`${visitDate}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
      reviewRows,
      docRows,
      specRows,
      patientRows,
      userRows,
      dayInvoices,
      dayAppointments,
      centerRow,
    ] = await Promise.all([
      db.select().from(crmReviews).orderBy(desc(crmReviews.createdAt)),
      db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
        })
        .from(doctors)
        .where(eq(doctors.isActive, true))
        .orderBy(asc(doctors.fullName)),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .where(eq(specialties.isActive, true))
        .orderBy(asc(specialties.name)),
      db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          phone: patients.phone,
        })
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(200),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          systemSignature: users.systemSignature,
        })
        .from(users),
      db
        .select({
          id: invoices.id,
          invoiceNumber: invoices.invoiceNumber,
          patientId: invoices.patientId,
          doctorId: invoices.doctorId,
          specialtyId: invoices.specialtyId,
          status: invoices.status,
          createdAt: invoices.createdAt,
          invoiceDate: invoices.invoiceDate,
        })
        .from(invoices)
        .where(
          or(
            and(gte(invoices.invoiceDate, dayStart), lt(invoices.invoiceDate, dayEnd)),
            and(
              isNull(invoices.invoiceDate),
              gte(invoices.createdAt, dayStart),
              lt(invoices.createdAt, dayEnd)
            )
          )
        )
        .orderBy(desc(invoices.createdAt)),
      db
        .select({
          id: appointments.id,
          patientId: appointments.patientId,
          doctorId: appointments.doctorId,
          specialtyId: appointments.specialtyId,
          status: appointments.status,
          timeSlot: appointments.timeSlot,
          appointmentDate: appointments.appointmentDate,
        })
        .from(appointments)
        .where(
          and(
            gte(appointments.appointmentDate, dayStart),
            lt(appointments.appointmentDate, dayEnd)
          )
        )
        .orderBy(asc(appointments.timeSlot)),
      db
        .select({ centerName: centerSettings.centerName })
        .from(centerSettings)
        .where(eq(centerSettings.id, 'default'))
        .limit(1),
    ]);

    const docMap = new Map(docRows.map((d) => [d.id, d.fullName]));
    const docSpecMap = new Map(docRows.map((d) => [d.id, d.specialtyId]));
    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const userMap = new Map(
      userRows.map((u) => [u.id, getUserSystemSignature(u) || u.fullName])
    );

    const reviews = reviewRows.map((r) => ({
      ...r,
      doctorName: r.doctorId ? docMap.get(r.doctorId) || null : null,
      specialtyName: r.specialtyId ? specMap.get(r.specialtyId) || null : null,
      repliedByName: r.repliedById ? userMap.get(r.repliedById) || null : null,
      createdByName: r.createdById ? userMap.get(r.createdById) || null : null,
    }));

    // Collect unique patient IDs from active invoices and non-cancelled appointments on visitDate
    const validInvoices = dayInvoices.filter(
      (inv) => inv.status !== 'CANCELLED' && inv.status !== 'REFUNDED'
    );
    const validAppointments = dayAppointments.filter(
      (apt) => apt.status !== 'CANCELLED' && apt.status !== 'NO_SHOW'
    );

    const visitedPatientIds = new Set<string>();
    for (const inv of validInvoices) {
      if (inv.patientId) visitedPatientIds.add(inv.patientId);
    }
    for (const apt of validAppointments) {
      if (apt.patientId) visitedPatientIds.add(apt.patientId);
    }

    const visitedPatientDetails =
      visitedPatientIds.size > 0
        ? await db
            .select({
              id: patients.id,
              fileNumber: patients.fileNumber,
              fullName: patients.fullName,
              phone: patients.phone,
            })
            .from(patients)
            .where(inArray(patients.id, Array.from(visitedPatientIds)))
        : [];

    const visitedPatientMap = new Map(visitedPatientDetails.map((p) => [p.id, p]));

    // Build lookup of reviews recorded on or after visitDate to mark follow-up status
    const reviewByPatientId = new Map<string, (typeof reviews)[number]>();
    const reviewByPhone = new Map<string, (typeof reviews)[number]>();
    for (const rev of reviews) {
      const revTime = new Date(rev.createdAt).getTime();
      if (revTime < dayStart.getTime()) continue;
      if (rev.patientId && !reviewByPatientId.has(rev.patientId)) {
        reviewByPatientId.set(rev.patientId, rev);
      }
      const pDigits = normalizePhoneDigits(rev.patientPhone);
      if (pDigits.length >= 8 && !reviewByPhone.has(pDigits)) {
        reviewByPhone.set(pDigits, rev);
      }
    }

    interface VisitAccumulator {
      patientId: string;
      fileNumber: string;
      fullName: string;
      phone: string;
      doctorId: string | null;
      doctorName: string | null;
      specialtyId: string | null;
      specialtyName: string | null;
      invoiceNumbers: string[];
      visitCount: number;
      timeSlot: string | null;
      source: 'INVOICE' | 'APPOINTMENT' | 'BOTH';
    }

    const visitAccMap = new Map<string, VisitAccumulator>();

    for (const inv of validInvoices) {
      const pat = visitedPatientMap.get(inv.patientId);
      if (!pat) continue;
      const specId = inv.specialtyId || (inv.doctorId ? docSpecMap.get(inv.doctorId) || null : null);
      const existing = visitAccMap.get(pat.id);
      if (!existing) {
        visitAccMap.set(pat.id, {
          patientId: pat.id,
          fileNumber: pat.fileNumber,
          fullName: pat.fullName,
          phone: pat.phone || '',
          doctorId: inv.doctorId || null,
          doctorName: inv.doctorId ? docMap.get(inv.doctorId) || null : null,
          specialtyId: specId,
          specialtyName: specId ? specMap.get(specId) || null : null,
          invoiceNumbers: inv.invoiceNumber ? [inv.invoiceNumber] : [],
          visitCount: 1,
          timeSlot: null,
          source: 'INVOICE',
        });
      } else {
        existing.visitCount += 1;
        if (inv.invoiceNumber && !existing.invoiceNumbers.includes(inv.invoiceNumber)) {
          existing.invoiceNumbers.push(inv.invoiceNumber);
        }
        if (!existing.doctorId && inv.doctorId) {
          existing.doctorId = inv.doctorId;
          existing.doctorName = docMap.get(inv.doctorId) || null;
        }
        if (!existing.specialtyId && specId) {
          existing.specialtyId = specId;
          existing.specialtyName = specMap.get(specId) || null;
        }
      }
    }

    for (const apt of validAppointments) {
      const pat = visitedPatientMap.get(apt.patientId);
      if (!pat) continue;
      const specId = apt.specialtyId || (apt.doctorId ? docSpecMap.get(apt.doctorId) || null : null);
      const existing = visitAccMap.get(pat.id);
      if (!existing) {
        visitAccMap.set(pat.id, {
          patientId: pat.id,
          fileNumber: pat.fileNumber,
          fullName: pat.fullName,
          phone: pat.phone || '',
          doctorId: apt.doctorId || null,
          doctorName: apt.doctorId ? docMap.get(apt.doctorId) || null : null,
          specialtyId: specId,
          specialtyName: specId ? specMap.get(specId) || null : null,
          invoiceNumbers: [],
          visitCount: 1,
          timeSlot: apt.timeSlot || null,
          source: 'APPOINTMENT',
        });
      } else {
        if (existing.source === 'INVOICE') {
          existing.source = 'BOTH';
        }
        if (!existing.timeSlot && apt.timeSlot) {
          existing.timeSlot = apt.timeSlot;
        }
        if (!existing.doctorId && apt.doctorId) {
          existing.doctorId = apt.doctorId;
          existing.doctorName = docMap.get(apt.doctorId) || null;
        }
        if (!existing.specialtyId && specId) {
          existing.specialtyId = specId;
          existing.specialtyName = specMap.get(specId) || null;
        }
      }
    }

    const previousDayPatients = Array.from(visitAccMap.values())
      .map((item) => {
        const phoneKey = normalizePhoneDigits(item.phone);
        const matchedReview =
          reviewByPatientId.get(item.patientId) ||
          (phoneKey.length >= 8 ? reviewByPhone.get(phoneKey) : undefined) ||
          null;
        return {
          ...item,
          hasReview: Boolean(matchedReview),
          review: matchedReview
            ? {
                id: matchedReview.id,
                rating: matchedReview.rating,
                comment: matchedReview.comment,
                channel: matchedReview.channel,
                createdAt: matchedReview.createdAt,
                createdByName: matchedReview.createdByName,
              }
            : null,
        };
      })
      .sort((a, b) => {
        // Pending follow-ups first, then alphabetically by patient name
        if (a.hasReview !== b.hasReview) return a.hasReview ? 1 : -1;
        return a.fullName.localeCompare(b.fullName, 'ar');
      });

    return NextResponse.json({
      reviews,
      doctors: docRows,
      specialties: specRows,
      patients: patientRows,
      visitDate,
      centerName: centerRow[0]?.centerName || 'المركز الطبي',
      previousDayPatients,
      permissions: {
        canCreate: canAccessCrm(auth.dbUser, 'reviews', 'create'),
        canEdit: canAccessCrm(auth.dbUser, 'reviews', 'edit'),
        canDelete: canAccessCrm(auth.dbUser, 'reviews', 'delete'),
      },
    });
  } catch (error) {
    console.error('GET /api/crm/reviews error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل تقييمات وآراء المرضى' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'reviews', 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل تقييم جديد' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body?.patientId || '').trim() || null;
    const patientName = String(body?.patientName || '').trim();
    const patientPhone = String(body?.patientPhone || '').trim() || null;
    const doctorId = String(body?.doctorId || '').trim() || null;
    const specialtyId = String(body?.specialtyId || '').trim() || null;
    const rating = Math.min(5, Math.max(1, Math.round(Number(body?.rating || 5))));
    const channel = VALID_CHANNELS.has(String(body?.channel || ''))
      ? String(body.channel)
      : 'IN_CLINIC';
    const comment = String(body?.comment || '').trim();
    const isFeatured = Boolean(body?.isFeatured);
    const status = VALID_STATUSES.has(String(body?.status || ''))
      ? String(body.status)
      : 'PUBLISHED';

    if (patientName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المريض' },
        { status: 400 }
      );
    }
    if (comment.length < 3) {
      return NextResponse.json(
        { error: 'يرجى كتابة نص التقييم أو رأي المريض' },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(crmReviews)
      .values({
        patientId,
        patientName,
        patientPhone,
        doctorId,
        specialtyId,
        rating,
        channel,
        comment,
        isFeatured,
        status,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CRM_REVIEW',
      entity: 'CRM_REVIEW',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ success: true, review: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/crm/reviews error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ تقييم المريض' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'reviews', 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل تقييمات المرضى' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف التقييم مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmReviews)
      .where(eq(crmReviews.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'التقييم غير موجود' }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (body?.reply !== undefined) {
      const reply = String(body.reply || '').trim();
      updates.reply = reply || null;
      updates.repliedAt = reply ? new Date() : null;
      updates.repliedById = reply ? auth.dbUser.id : null;
    }
    if (body?.isFeatured !== undefined) {
      updates.isFeatured = Boolean(body.isFeatured);
    }
    if (body?.status !== undefined && VALID_STATUSES.has(String(body.status))) {
      updates.status = String(body.status);
    }
    if (body?.rating !== undefined) {
      updates.rating = Math.min(5, Math.max(1, Math.round(Number(body.rating || 5))));
    }
    if (body?.comment !== undefined) {
      const comment = String(body.comment || '').trim();
      if (comment.length >= 3) updates.comment = comment;
    }

    const [updated] = await db
      .update(crmReviews)
      .set(updates)
      .where(eq(crmReviews.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CRM_REVIEW',
      entity: 'CRM_REVIEW',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ success: true, review: updated });
  } catch (error) {
    console.error('PATCH /api/crm/reviews error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث التقييم' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'reviews', 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف التقييمات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف التقييم مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmReviews)
      .where(eq(crmReviews.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'التقييم غير موجود' }, { status: 404 });
    }

    await db.delete(crmReviews).where(eq(crmReviews.id, id));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_CRM_REVIEW',
      entity: 'CRM_REVIEW',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/crm/reviews error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف التقييم' },
      { status: 500 }
    );
  }
}
