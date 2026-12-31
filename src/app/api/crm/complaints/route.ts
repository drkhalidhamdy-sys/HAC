import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  crmComplaints,
  doctors,
  patients,
  specialties,
  users,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { logAudit } from '@/lib/security';
import {
  canAccessCrm,
  COMPLAINT_STATUSES,
  SEVERITY_OPTIONS,
} from '@/lib/crm';

const VALID_TYPES = new Set<string>(['COMPLAINT', 'SUGGESTION']);
const VALID_SEVERITIES = new Set<string>(SEVERITY_OPTIONS.map((s) => s.id));
const VALID_STATUSES = new Set<string>(COMPLAINT_STATUSES.map((s) => s.id));

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'complaints', 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الشكاوى والاقتراحات' },
      { status: 403 }
    );
  }

  try {
    const [rows, specRows, docRows, staffRows, patientRows] = await Promise.all([
      db.select().from(crmComplaints).orderBy(desc(crmComplaints.createdAt)),
      db
        .select({ id: specialties.id, name: specialties.name })
        .from(specialties)
        .where(eq(specialties.isActive, true))
        .orderBy(asc(specialties.name)),
      db
        .select({ id: doctors.id, fullName: doctors.fullName })
        .from(doctors)
        .where(eq(doctors.isActive, true))
        .orderBy(asc(doctors.fullName)),
      db
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.fullName)),
      db
        .select({
          id: patients.id,
          fullName: patients.fullName,
          phone: patients.phone,
        })
        .from(patients)
        .orderBy(desc(patients.createdAt))
        .limit(200),
    ]);

    const specMap = new Map(specRows.map((s) => [s.id, s.name]));
    const docMap = new Map(docRows.map((d) => [d.id, d.fullName]));
    const staffMap = new Map(staffRows.map((u) => [u.id, u.fullName]));

    const complaints = rows.map((c) => ({
      ...c,
      specialtyName: c.specialtyId ? specMap.get(c.specialtyId) || null : null,
      doctorName: c.doctorId ? docMap.get(c.doctorId) || null : null,
      assignedToName: c.assignedToId ? staffMap.get(c.assignedToId) || null : null,
    }));

    return NextResponse.json({
      complaints,
      specialties: specRows,
      doctors: docRows,
      staff: staffRows,
      patients: patientRows,
    });
  } catch (error) {
    console.error('GET /api/crm/complaints error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل سجل الشكاوى والاقتراحات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'complaints', 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل شكوى أو اقتراح' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const type = VALID_TYPES.has(String(body?.type || ''))
      ? String(body.type)
      : 'COMPLAINT';
    const patientId = String(body?.patientId || '').trim() || null;
    const submitterName = String(body?.submitterName || '').trim();
    const submitterPhone = String(body?.submitterPhone || '').trim() || null;
    const departmentName = String(body?.departmentName || '').trim() || null;
    const specialtyId = String(body?.specialtyId || '').trim() || null;
    const doctorId = String(body?.doctorId || '').trim() || null;
    const subject = String(body?.subject || '').trim();
    const details = String(body?.details || '').trim();
    const severity = VALID_SEVERITIES.has(String(body?.severity || ''))
      ? String(body.severity)
      : 'MEDIUM';
    const assignedToId = String(body?.assignedToId || '').trim() || null;

    if (submitterName.length < 2) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم مقدم الشكوى أو الاقتراح' },
        { status: 400 }
      );
    }
    if (subject.length < 3) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان واضح للموضوع' },
        { status: 400 }
      );
    }
    if (details.length < 5) {
      return NextResponse.json(
        { error: 'يرجى كتابة تفاصيل الشكوى أو الاقتراح' },
        { status: 400 }
      );
    }

    const prefix = type === 'SUGGESTION' ? 'SUG' : 'CMP';
    const referenceNumber = `${prefix}-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    const [created] = await db
      .insert(crmComplaints)
      .values({
        referenceNumber,
        type,
        patientId,
        submitterName,
        submitterPhone,
        departmentName,
        specialtyId,
        doctorId,
        subject,
        details,
        severity,
        status: 'NEW',
        assignedToId,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_CRM_COMPLAINT',
      entity: 'CRM_COMPLAINT',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ success: true, complaint: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/crm/complaints error:', error);
    return NextResponse.json(
      { error: 'تعذر تسجيل الشكوى أو الاقتراح' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'complaints', 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تحديث الشكاوى والاقتراحات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmComplaints)
      .where(eq(crmComplaints.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (body?.status !== undefined && VALID_STATUSES.has(String(body.status))) {
      updates.status = String(body.status);
      if (body.status === 'RESOLVED' || body.status === 'CLOSED') {
        updates.resolvedAt = new Date();
      } else {
        updates.resolvedAt = null;
      }
    }
    if (body?.severity !== undefined && VALID_SEVERITIES.has(String(body.severity))) {
      updates.severity = String(body.severity);
    }
    if (body?.assignedToId !== undefined) {
      updates.assignedToId = String(body.assignedToId || '').trim() || null;
    }
    if (body?.resolutionNotes !== undefined) {
      updates.resolutionNotes = String(body.resolutionNotes || '').trim() || null;
    }

    const [updated] = await db
      .update(crmComplaints)
      .set(updates)
      .where(eq(crmComplaints.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_CRM_COMPLAINT',
      entity: 'CRM_COMPLAINT',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ success: true, complaint: updated });
  } catch (error) {
    console.error('PATCH /api/crm/complaints error:', error);
    return NextResponse.json(
      { error: 'تعذر تحديث الشكوى أو الاقتراح' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!canAccessCrm(auth.dbUser, 'complaints', 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف السجل' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(crmComplaints)
      .where(eq(crmComplaints.id, id))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    await db.delete(crmComplaints).where(eq(crmComplaints.id, id));

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_CRM_COMPLAINT',
      entity: 'CRM_COMPLAINT',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/crm/complaints error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف السجل' },
      { status: 500 }
    );
  }
}
