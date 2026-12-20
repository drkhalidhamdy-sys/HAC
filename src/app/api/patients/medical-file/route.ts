import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import {
  doctors,
  patientMedicalEntries,
  patients,
  specialties,
} from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_CATEGORIES = new Set([
  'SPECIALTY_NOTE',
  'RADIOLOGY',
  'LAB',
  'PRESCRIPTION',
]);
const ALLOWED_STATUSES = new Set(['PENDING', 'COMPLETED', 'REVIEWED']);

function checkMedicalFilePermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(
    eff.subModules['patients:medical-file']?.[action] ||
      eff.subModules['doctors:consultation']?.[action]
  );
}

function sanitizeSafeUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkMedicalFilePermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض الملف الطبي للمرضى' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const patientId = searchParams.get('patientId')?.trim() || '';
    const category = searchParams.get('category')?.trim() || '';

    const conditions = [];
    if (patientId) conditions.push(eq(patientMedicalEntries.patientId, patientId));
    if (category && ALLOWED_CATEGORIES.has(category)) {
      conditions.push(eq(patientMedicalEntries.category, category));
    }

    const rows = await db
      .select({
        id: patientMedicalEntries.id,
        patientId: patientMedicalEntries.patientId,
        patientName: patients.fullName,
        patientFileNumber: patients.fileNumber,
        patientPhone: patients.phone,
        doctorId: patientMedicalEntries.doctorId,
        doctorName: doctors.fullName,
        specialtyId: patientMedicalEntries.specialtyId,
        specialtyName: specialties.name,
        category: patientMedicalEntries.category,
        title: patientMedicalEntries.title,
        summary: patientMedicalEntries.summary,
        resultValue: patientMedicalEntries.resultValue,
        attachmentUrl: patientMedicalEntries.attachmentUrl,
        status: patientMedicalEntries.status,
        recordDate: patientMedicalEntries.recordDate,
        createdAt: patientMedicalEntries.createdAt,
      })
      .from(patientMedicalEntries)
      .leftJoin(patients, eq(patientMedicalEntries.patientId, patients.id))
      .leftJoin(doctors, eq(patientMedicalEntries.doctorId, doctors.id))
      .leftJoin(specialties, eq(patientMedicalEntries.specialtyId, specialties.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(patientMedicalEntries.recordDate), desc(patientMedicalEntries.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        patientId: r.patientId,
        patientName: r.patientName || 'مريض غير محدد',
        patientFileNumber: r.patientFileNumber || '',
        patientPhone: r.patientPhone || '',
        doctorId: r.doctorId || '',
        doctorName: r.doctorName || 'غير محدد',
        specialtyId: r.specialtyId || '',
        specialtyName: r.specialtyName || 'عام',
        category: r.category,
        title: r.title,
        summary: r.summary || '',
        resultValue: r.resultValue || '',
        attachmentUrl: r.attachmentUrl || '',
        status: r.status,
        recordDate: r.recordDate ? r.recordDate.toISOString().slice(0, 10) : '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/patients/medical-file error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب سجلات الملف الطبي' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkMedicalFilePermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة سجلات للملف الطبي' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const patientId = String(body.patientId || '').trim();
    const doctorId = String(body.doctorId || '').trim() || null;
    const specialtyId = String(body.specialtyId || '').trim() || null;
    const category = String(body.category || 'SPECIALTY_NOTE').trim().toUpperCase();
    const title = String(body.title || '').trim();
    const summary = String(body.summary || '').trim();
    const resultValue = String(body.resultValue || '').trim();
    const rawAttachment = String(body.attachmentUrl || '').trim();
    const attachmentUrl = sanitizeSafeUrl(rawAttachment);
    const status = String(body.status || 'COMPLETED').trim().toUpperCase();
    const recordDateRaw = String(body.recordDate || '').trim();
    const recordDate = recordDateRaw ? new Date(recordDateRaw) : new Date();

    if (!patientId) {
      return NextResponse.json({ error: 'يرجى اختيار المريض' }, { status: 400 });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return NextResponse.json({ error: 'نوع السجل الطبي غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة السجل غير صالحة' }, { status: 400 });
    }
    if (!title || title.length > 200) {
      return NextResponse.json(
        { error: 'يرجى إدخال عنوان السجل الطبي (بحد أقصى 200 حرف)' },
        { status: 400 }
      );
    }
    if (rawAttachment && !attachmentUrl) {
      return NextResponse.json(
        { error: 'رابط المرفق يجب أن يبدأ بـ https:// أو http:// أو /' },
        { status: 400 }
      );
    }
    if (Number.isNaN(recordDate.getTime())) {
      return NextResponse.json({ error: 'تاريخ السجل غير صالح' }, { status: 400 });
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

    let resolvedSpecialtyId = specialtyId;
    let doctorName = 'غير محدد';
    if (doctorId) {
      const [doc] = await db
        .select({
          id: doctors.id,
          fullName: doctors.fullName,
          specialtyId: doctors.specialtyId,
        })
        .from(doctors)
        .where(eq(doctors.id, doctorId))
        .limit(1);
      if (doc) {
        doctorName = doc.fullName;
        if (!resolvedSpecialtyId) resolvedSpecialtyId = doc.specialtyId;
      }
    }

    let specialtyName = 'عام';
    if (resolvedSpecialtyId) {
      const [spec] = await db
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, resolvedSpecialtyId))
        .limit(1);
      if (spec) specialtyName = spec.name;
    }

    const [created] = await db
      .insert(patientMedicalEntries)
      .values({
        patientId,
        doctorId,
        specialtyId: resolvedSpecialtyId,
        category,
        title,
        summary: summary || null,
        resultValue: resultValue || null,
        attachmentUrl,
        status,
        recordDate,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_PATIENT_MEDICAL_ENTRY',
      entity: 'PATIENT_MEDICAL_ENTRY',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/patients/medical-file');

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
        specialtyId: created.specialtyId || '',
        specialtyName,
        category: created.category,
        title: created.title,
        summary: created.summary || '',
        resultValue: created.resultValue || '',
        attachmentUrl: created.attachmentUrl || '',
        status: created.status,
        recordDate: created.recordDate.toISOString().slice(0, 10),
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/patients/medical-file error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ السجل الطبي' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkMedicalFilePermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل السجلات الطبية' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patientMedicalEntries)
      .where(eq(patientMedicalEntries.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل الطبي غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof patientMedicalEntries.$inferInsert> = {};

    if (body.category !== undefined) {
      const cat = String(body.category || '').trim().toUpperCase();
      if (!ALLOWED_CATEGORIES.has(cat)) {
        return NextResponse.json({ error: 'نوع السجل غير صالح' }, { status: 400 });
      }
      updates.category = cat;
    }
    if (body.status !== undefined) {
      const st = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(st)) {
        return NextResponse.json({ error: 'حالة السجل غير صالحة' }, { status: 400 });
      }
      updates.status = st;
    }
    if (body.title !== undefined) {
      const t = String(body.title || '').trim();
      if (!t || t.length > 200) {
        return NextResponse.json({ error: 'العنوان غير صالح' }, { status: 400 });
      }
      updates.title = t;
    }
    if (body.summary !== undefined) {
      updates.summary = String(body.summary || '').trim() || null;
    }
    if (body.resultValue !== undefined) {
      updates.resultValue = String(body.resultValue || '').trim() || null;
    }
    if (body.attachmentUrl !== undefined) {
      const rawAtt = String(body.attachmentUrl || '').trim();
      const safeAtt = sanitizeSafeUrl(rawAtt);
      if (rawAtt && !safeAtt) {
        return NextResponse.json({ error: 'رابط المرفق غير صالح' }, { status: 400 });
      }
      updates.attachmentUrl = safeAtt;
    }
    if (body.doctorId !== undefined) {
      updates.doctorId = String(body.doctorId || '').trim() || null;
    }
    if (body.specialtyId !== undefined) {
      updates.specialtyId = String(body.specialtyId || '').trim() || null;
    }
    if (body.recordDate !== undefined) {
      const d = new Date(String(body.recordDate));
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: 'التاريخ غير صالح' }, { status: 400 });
      }
      updates.recordDate = d;
    }

    const [updated] = await db
      .update(patientMedicalEntries)
      .set(updates)
      .where(eq(patientMedicalEntries.id, id))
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

    let specialtyName = 'عام';
    if (updated.specialtyId) {
      const [spec] = await db
        .select({ name: specialties.name })
        .from(specialties)
        .where(eq(specialties.id, updated.specialtyId))
        .limit(1);
      if (spec) specialtyName = spec.name;
    }

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_PATIENT_MEDICAL_ENTRY',
      entity: 'PATIENT_MEDICAL_ENTRY',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/patients/medical-file');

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
        specialtyId: updated.specialtyId || '',
        specialtyName,
        category: updated.category,
        title: updated.title,
        summary: updated.summary || '',
        resultValue: updated.resultValue || '',
        attachmentUrl: updated.attachmentUrl || '',
        status: updated.status,
        recordDate: updated.recordDate.toISOString().slice(0, 10),
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/patients/medical-file error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث السجل الطبي' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkMedicalFilePermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف السجلات الطبية' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف السجل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(patientMedicalEntries)
      .where(eq(patientMedicalEntries.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });
    }

    await db.delete(patientMedicalEntries).where(eq(patientMedicalEntries.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'PATIENT_MEDICAL_ENTRY',
      entityId: id,
      snapshot: existing,
      reason: 'حذف سجل من الملف الطبي للمريض',
    });

    revalidatePath('/dashboard/patients/medical-file');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/patients/medical-file error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف السجل الطبي' },
      { status: 500 }
    );
  }
}
