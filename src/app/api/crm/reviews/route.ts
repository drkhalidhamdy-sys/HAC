import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { crmReviews, doctors, patients, specialties, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import { canAccessCrm, REVIEW_CHANNELS } from '@/lib/crm';

const VALID_CHANNELS = new Set<string>(REVIEW_CHANNELS.map((c) => c.id));
const VALID_STATUSES = new Set<string>(['NEW', 'PUBLISHED', 'HIDDEN']);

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
    const [reviewRows, docRows, specRows, patientRows, userRows] =
      await Promise.all([
        db.select().from(crmReviews).orderBy(desc(crmReviews.createdAt)),
        db
          .select({ id: doctors.id, fullName: doctors.fullName })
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
        db.select({ id: users.id, fullName: users.fullName }).from(users),
      ]);

    const docMap = new Map(docRows.map((d) => [d.id, d.fullName]));
    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));

    const reviews = reviewRows.map((r) => ({
      ...r,
      doctorName: r.doctorId ? docMap.get(r.doctorId) || null : null,
      specialtyName: r.specialtyId ? specMap.get(r.specialtyId) || null : null,
      repliedByName: r.repliedById ? userMap.get(r.repliedById) || null : null,
    }));

    return NextResponse.json({
      reviews,
      doctors: docRows,
      specialties: specRows,
      patients: patientRows,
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
