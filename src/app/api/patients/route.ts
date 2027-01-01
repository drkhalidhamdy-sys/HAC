import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, count, desc, eq, ne } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { patients } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit } from '@/lib/security';
import { generateNextPatientFileNumber } from '@/lib/numbering';
import { normalizeLeadSourceForStorage } from '@/lib/crm';
import {
  normalizePatientNameForMatch,
  normalizePatientPhoneForImport,
} from '@/lib/data-management';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const list = await db
      .select()
      .from(patients)
      .orderBy(desc(patients.createdAt));
    return NextResponse.json(
      list.map((p) => ({
        ...p,
        name: p.fullName,
      }))
    );
  } catch (error: any) {
    console.error('Patients GET error:', error);
    return NextResponse.json({ error: error?.message || 'تعذر جلب بيانات المرضى' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const fullName = String(body.fullName || body.name || '').replace(/\s+/g, ' ').trim();
    const rawPhone = String(body.phone || '').trim();

    if (!fullName) {
      return NextResponse.json({ error: 'يرجى إدخال اسم المريض بالكامل' }, { status: 400 });
    }
    if (!rawPhone) {
      return NextResponse.json({ error: 'يرجى إدخال رقم هاتف المريض' }, { status: 400 });
    }

    const phoneInfo = normalizePatientPhoneForImport(rawPhone);
    const phone = phoneInfo.stored;

    if (!phoneInfo.isPlaceholder) {
      const samePhonePatients = await db
        .select({ id: patients.id, fullName: patients.fullName })
        .from(patients)
        .where(eq(patients.phone, phone));

      const normNewName = normalizePatientNameForMatch(fullName);
      const exactDuplicate = samePhonePatients.find(
        (p) => normalizePatientNameForMatch(p.fullName) === normNewName
      );

      if (exactDuplicate) {
        return NextResponse.json(
          { error: 'يوجد مريض مسجل بالفعل بنفس الاسم ورقم الهاتف' },
          { status: 400 }
        );
      }
    }

    const fileNumber = await generateNextPatientFileNumber(db);

    const rawGender = String(body.gender || 'MALE').trim().toUpperCase();
    const gender = rawGender === 'أنثى' || rawGender === 'FEMALE' ? 'FEMALE' : 'MALE';

    let birthDate: Date | null = null;
    if (body.birthDate) {
      const parsed = new Date(String(body.birthDate).trim());
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: 'تاريخ الميلاد المدخل غير صالح' },
          { status: 400 }
        );
      }
      birthDate = parsed;
    }

    const rawMedical =
      body.chronicDiseases !== undefined ? body.chronicDiseases : body.medicalHistory;

    const [created] = await db
      .insert(patients)
      .values({
        fileNumber,
        fullName,
        phone,
        gender,
        birthDate,
        nationalId: body.nationalId ? String(body.nationalId).trim().slice(0, 60) : null,
        address: body.address ? String(body.address).trim().slice(0, 300) : null,
        allergies: body.allergies ? String(body.allergies).trim().slice(0, 500) : null,
        chronicDiseases: rawMedical ? String(rawMedical).trim().slice(0, 1000) : null,
        leadSource: normalizeLeadSourceForStorage(body.leadSource),
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_PATIENT',
      entity: 'Patient',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/patients');
    revalidatePath('/dashboard/patients/list');
    revalidatePath('/dashboard/patients/reports');
    revalidatePath('/dashboard/crm/sources');
    revalidatePath('/dashboard/reports/marketing');
    revalidatePath('/dashboard');

    return NextResponse.json({
      success: true,
      patient: { ...created, name: created.fullName },
    });
  } catch (error: any) {
    console.error('Patients POST error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تسجيل المريض، تأكد من البيانات المدخلة' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  const dbUser = auth.dbUser;
  if (dbUser.role !== 'SUPER_ADMIN') {
    const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
    const allowed = Boolean(eff.subModules['patients:patient-list']?.edit);
    if (!allowed) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تعديل بيانات المرضى' },
        { status: 403 }
      );
    }
  }

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    const fullName = String(body?.fullName ?? body?.name ?? '').trim();
    const phone = String(body?.phone ?? '').trim();

    if (!id) {
      return NextResponse.json({ error: 'معرف المريض مطلوب' }, { status: 400 });
    }
    if (!fullName || fullName.length > 160) {
      return NextResponse.json(
        { error: 'يرجى إدخال اسم المريض بالكامل بشكل صحيح' },
        { status: 400 }
      );
    }
    if (!phone || phone.length > 40) {
      return NextResponse.json(
        { error: 'يرجى إدخال رقم هاتف المريض بشكل صحيح' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'ملف المريض غير موجود بالنظام' }, { status: 404 });
    }

    const phoneInfo = normalizePatientPhoneForImport(phone);
    const normalizedPhone = phoneInfo.stored;

    if (!phoneInfo.isPlaceholder) {
      const samePhoneOthers = await db
        .select({ id: patients.id, fullName: patients.fullName })
        .from(patients)
        .where(and(eq(patients.phone, normalizedPhone), ne(patients.id, id)));

      const normName = normalizePatientNameForMatch(fullName);
      const exactDuplicate = samePhoneOthers.find(
        (p) => normalizePatientNameForMatch(p.fullName) === normName
      );

      if (exactDuplicate) {
        return NextResponse.json(
          { error: 'يوجد مريض آخر مسجل بالفعل بنفس الاسم ورقم الهاتف' },
          { status: 400 }
        );
      }
    }

    const rawGender = String(body?.gender ?? existing.gender ?? 'MALE').trim().toUpperCase();
    const gender = rawGender === 'أنثى' || rawGender === 'FEMALE' ? 'FEMALE' : 'MALE';

    let birthDate: Date | null = existing.birthDate ?? null;
    if (body?.birthDate !== undefined) {
      const rawDate = String(body.birthDate ?? '').trim();
      if (!rawDate) {
        birthDate = null;
      } else {
        const parsed = new Date(rawDate);
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json(
            { error: 'تاريخ الميلاد المدخل غير صالح' },
            { status: 400 }
          );
        }
        birthDate = parsed;
      }
    }

    const nationalId =
      body?.nationalId !== undefined
        ? String(body.nationalId ?? '').trim().slice(0, 60) || null
        : existing.nationalId;
    const address =
      body?.address !== undefined
        ? String(body.address ?? '').trim().slice(0, 300) || null
        : existing.address;
    const allergies =
      body?.allergies !== undefined
        ? String(body.allergies ?? '').trim().slice(0, 500) || null
        : existing.allergies;
    const rawMedical =
      body?.chronicDiseases !== undefined
        ? body.chronicDiseases
        : body?.medicalHistory !== undefined
          ? body.medicalHistory
          : undefined;
    const chronicDiseases =
      rawMedical !== undefined
        ? String(rawMedical ?? '').trim().slice(0, 1000) || null
        : existing.chronicDiseases;
    const leadSource =
      body?.leadSource !== undefined
        ? normalizeLeadSourceForStorage(body.leadSource)
        : existing.leadSource;

    const [updated] = await db
      .update(patients)
      .set({
        fullName,
        phone: normalizedPhone,
        gender,
        birthDate,
        nationalId,
        address,
        allergies,
        chronicDiseases,
        leadSource,
      })
      .where(eq(patients.id, id))
      .returning();

    await logAudit({
      userId: dbUser.id,
      action: 'UPDATE_PATIENT',
      entity: 'Patient',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/patients');
    revalidatePath('/dashboard/patients/list');
    revalidatePath('/dashboard/patients/reports');
    revalidatePath('/dashboard/patients/medical-file');
    revalidatePath('/dashboard/patients/statement');
    revalidatePath('/dashboard/crm/sources');
    revalidatePath('/dashboard/reports/marketing');
    revalidatePath('/dashboard/appointments');
    revalidatePath('/dashboard/appointments/booking');
    revalidatePath('/dashboard/invoices');
    revalidatePath('/dashboard');

    return NextResponse.json({
      success: true,
      patient: { ...updated, name: updated.fullName },
    });
  } catch (error: unknown) {
    console.error('Patients PATCH error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر تعديل بيانات المريض',
      },
      { status: 500 }
    );
  }
}
