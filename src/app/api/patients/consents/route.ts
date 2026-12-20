import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { doctors, patientConsents, patients } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_TYPES = new Set([
  'PROCEDURE',
  'ANESTHESIA',
  'PRIVACY',
  'FINANCIAL',
  'DISCHARGE',
]);
const ALLOWED_STATUSES = new Set(['PENDING', 'SIGNED', 'DECLINED', 'EXPIRED']);

function checkConsentsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['patients:consents']?.[action]);
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkConsentsPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الموافقات والإقرارات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const patientId = searchParams.get('patientId')?.trim() || '';
    const status = searchParams.get('status')?.trim() || '';
    const consentType = searchParams.get('consentType')?.trim() || '';

    const conditions = [];
    if (patientId) conditions.push(eq(patientConsents.patientId, patientId));
    if (status && ALLOWED_STATUSES.has(status)) {
      conditions.push(eq(patientConsents.status, status));
    }
    if (consentType && ALLOWED_TYPES.has(consentType)) {
      conditions.push(eq(patientConsents.consentType, consentType));
    }

    const rows = await db
      .select({
        id: patientConsents.id,
        patientId: patientConsents.patientId,
        patientName: patients.fullName,
        patientFileNumber: patients.fileNumber,
        patientPhone: patients.phone,
        doctorId: patientConsents.doctorId,
        doctorName: doctors.fullName,
        consentType: patientConsents.consentType,
        title: patientConsents.title,
        procedureName: patientConsents.procedureName,
        status: patientConsents.status,
        signedByName: patientConsents.signedByName,
        signerRelation: patientConsents.signerRelation,
        witnessName: patientConsents.witnessName,
        signedAt: patientConsents.signedAt,
        notes: patientConsents.notes,
        createdAt: patientConsents.createdAt,
      })
      .from(patientConsents)
      .leftJoin(patients, eq(patientConsents.patientId, patients.id))
      .leftJoin(doctors, eq(patientConsents.doctorId, doctors.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(patientConsents.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        patientId: r.patientId,
        patientName: r.patientName || 'مريض غير محدد',
        patientFileNumber: r.patientFileNumber || '',
        patientPhone: r.patientPhone || '',
        doctorId: r.doctorId || '',
        doctorName: r.doctorName || 'غير محدد',
        consentType: r.consentType,
        title: r.title,
        procedureName: r.procedureName || '',
        status: r.status,
        signedByName: r.signedByName || '',
        signerRelation: r.signerRelation || 'المريض نفسه',
        witnessName: r.witnessName || '',
        signedAt: r.signedAt ? r.signedAt.toISOString().slice(0, 10) : '',
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/patients/consents error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب الموافقات والإقرارات' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkConsentsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل الموافقات والإقرارات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body.patientId || '').trim();
    const doctorId = String(body.doctorId || '').trim() || null;
    const consentType = String(body.consentType || 'PROCEDURE').trim().toUpperCase();
    const title = String(body.title || '').trim();
    const procedureName = String(body.procedureName || '').trim();
    const status = String(body.status || 'SIGNED').trim().toUpperCase();
    const signedByName = String(body.signedByName || '').trim();
    const signerRelation = String(body.signerRelation || 'المريض نفسه').trim();
    const witnessName = String(body.witnessName || '').trim();
    const notes = String(body.notes || '').trim();
    const signedAtRaw = String(body.signedAt || '').trim();

    if (!patientId) {
      return NextResponse.json({ error: 'يرجى اختيار المريض' }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(consentType)) {
      return NextResponse.json({ error: 'نوع الإقرار غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة الإقرار غير صالحة' }, { status: 400 });
    }
    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان الإقرار أو الموافقة' },
        { status: 400 }
      );
    }

    const [patient] = await db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        phone: patients.phone,
      })
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);

    if (!patient) {
      return NextResponse.json({ error: 'المريض المحدد غير موجود' }, { status: 404 });
    }

    let doctorName = 'غير محدد';
    if (doctorId) {
      const [doc] = await db
        .select({ fullName: doctors.fullName })
        .from(doctors)
        .where(eq(doctors.id, doctorId))
        .limit(1);
      if (doc) doctorName = doc.fullName;
    }

    let signedAt: Date | null = null;
    if (signedAtRaw) {
      const parsed = new Date(signedAtRaw);
      if (!Number.isNaN(parsed.getTime())) signedAt = parsed;
    } else if (status === 'SIGNED') {
      signedAt = new Date();
    }

    const [created] = await db
      .insert(patientConsents)
      .values({
        patientId,
        doctorId,
        consentType,
        title,
        procedureName: procedureName || null,
        status,
        signedByName: signedByName || (status === 'SIGNED' ? patient.fullName : null),
        signerRelation: signerRelation || 'المريض نفسه',
        witnessName: witnessName || null,
        signedAt,
        notes: notes || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_PATIENT_CONSENT',
      entity: 'PATIENT_CONSENT',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/patients/consents');

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        patientId: created.patientId,
        patientName: patient.fullName,
        patientFileNumber: patient.fileNumber,
        patientPhone: patient.phone,
        doctorId: created.doctorId || '',
        doctorName,
        consentType: created.consentType,
        title: created.title,
        procedureName: created.procedureName || '',
        status: created.status,
        signedByName: created.signedByName || '',
        signerRelation: created.signerRelation || 'المريض نفسه',
        witnessName: created.witnessName || '',
        signedAt: created.signedAt ? created.signedAt.toISOString().slice(0, 10) : '',
        notes: created.notes || '',
        createdAt: created.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/patients/consents error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ الإقرار الطبي' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkConsentsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الموافقات والإقرارات' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الإقرار مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patientConsents)
      .where(eq(patientConsents.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الإقرار غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof patientConsents.$inferInsert> = {};

    if (body.consentType !== undefined) {
      const ct = String(body.consentType || '').trim().toUpperCase();
      if (!ALLOWED_TYPES.has(ct)) {
        return NextResponse.json({ error: 'نوع الإقرار غير صالح' }, { status: 400 });
      }
      updates.consentType = ct;
    }
    if (body.status !== undefined) {
      const st = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(st)) {
        return NextResponse.json({ error: 'حالة الإقرار غير صالحة' }, { status: 400 });
      }
      updates.status = st;
      if (st === 'SIGNED' && !existing.signedAt && body.signedAt === undefined) {
        updates.signedAt = new Date();
      }
    }
    if (body.title !== undefined) {
      const t = String(body.title || '').trim();
      if (!t || t.length > 200) {
        return NextResponse.json({ error: 'عنوان الإقرار غير صالح' }, { status: 400 });
      }
      updates.title = t;
    }
    if (body.procedureName !== undefined) {
      updates.procedureName = String(body.procedureName || '').trim() || null;
    }
    if (body.doctorId !== undefined) {
      updates.doctorId = String(body.doctorId || '').trim() || null;
    }
    if (body.signedByName !== undefined) {
      updates.signedByName = String(body.signedByName || '').trim() || null;
    }
    if (body.signerRelation !== undefined) {
      updates.signerRelation = String(body.signerRelation || '').trim() || null;
    }
    if (body.witnessName !== undefined) {
      updates.witnessName = String(body.witnessName || '').trim() || null;
    }
    if (body.signedAt !== undefined) {
      const raw = String(body.signedAt || '').trim();
      updates.signedAt = raw ? new Date(raw) : null;
    }
    if (body.notes !== undefined) {
      updates.notes = String(body.notes || '').trim() || null;
    }

    const [updated] = await db
      .update(patientConsents)
      .set(updates)
      .where(eq(patientConsents.id, id))
      .returning();

    const [patient] = await db
      .select({
        fullName: patients.fullName,
        fileNumber: patients.fileNumber,
        phone: patients.phone,
      })
      .from(patients)
      .where(eq(patients.id, updated.patientId))
      .limit(1);

    let doctorName = 'غير محدد';
    if (updated.doctorId) {
      const [doc] = await db
        .select({ fullName: doctors.fullName })
        .from(doctors)
        .where(eq(doctors.id, updated.doctorId))
        .limit(1);
      if (doc) doctorName = doc.fullName;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_PATIENT_CONSENT',
      entity: 'PATIENT_CONSENT',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/patients/consents');

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        patientId: updated.patientId,
        patientName: patient?.fullName || 'مريض غير محدد',
        patientFileNumber: patient?.fileNumber || '',
        patientPhone: patient?.phone || '',
        doctorId: updated.doctorId || '',
        doctorName,
        consentType: updated.consentType,
        title: updated.title,
        procedureName: updated.procedureName || '',
        status: updated.status,
        signedByName: updated.signedByName || '',
        signerRelation: updated.signerRelation || 'المريض نفسه',
        witnessName: updated.witnessName || '',
        signedAt: updated.signedAt ? updated.signedAt.toISOString().slice(0, 10) : '',
        notes: updated.notes || '',
        createdAt: updated.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/patients/consents error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الإقرار' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkConsentsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الموافقات والإقرارات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الإقرار مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patientConsents)
      .where(eq(patientConsents.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الإقرار غير موجود' }, { status: 404 });
    }

    await db.delete(patientConsents).where(eq(patientConsents.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'PATIENT_CONSENT',
      entityId: id,
      snapshot: existing,
      reason: 'حذف إقرار/موافقة من شاشة المرضى',
    });

    revalidatePath('/dashboard/patients/consents');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/patients/consents error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الإقرار' },
      { status: 500 }
    );
  }
}
