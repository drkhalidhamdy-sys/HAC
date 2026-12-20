import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { doctors, governmentLicenses, specialties } from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  parseNonNegInt,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_CATEGORIES = new Set([
  'HEALTH_MINISTRY',
  'MUNICIPALITY',
  'SYNDICATE',
  'COMMERCIAL_REG',
  'RADIATION',
  'PHARMACY',
  'LICENSE',
  'OTHER',
]);

const ALLOWED_STATUSES = new Set(['ACTIVE', 'EXPIRING', 'EXPIRED', 'UNDER_RENEWAL']);

function deriveLicenseStatus(expiryDate: Date, requestedStatus?: string, reminderDays = 30): string {
  if (requestedStatus === 'UNDER_RENEWAL') return 'UNDER_RENEWAL';
  const days = computeDaysUntil(expiryDate);
  if (days !== null) {
    if (days < 0) return 'EXPIRED';
    if (days <= Math.max(7, reminderDays)) return 'EXPIRING';
  }
  return requestedStatus && ALLOWED_STATUSES.has(requestedStatus) ? requestedStatus : 'ACTIVE';
}

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'licenses', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [licenseRows, doctorRows, specialtyRows] = await Promise.all([
      db.select().from(governmentLicenses).orderBy(asc(governmentLicenses.expiryDate)),
      db.select().from(doctors).orderBy(asc(doctors.fullName)),
      db.select().from(specialties),
    ]);

    const specMap = new Map(specialtyRows.map((s) => [s.id, s.name]));

    const licenses = licenseRows.map((lic) => {
      const daysRemaining = computeDaysUntil(lic.expiryDate);
      const effectiveStatus = deriveLicenseStatus(
        lic.expiryDate,
        lic.status,
        lic.reminderDays ?? 30
      );
      return {
        ...lic,
        issueDate: lic.issueDate ? lic.issueDate.toISOString().slice(0, 10) : null,
        expiryDate: lic.expiryDate.toISOString().slice(0, 10),
        daysRemaining,
        effectiveStatus,
      };
    });

    const doctorLicenses = doctorRows
      .filter((d) => d.isActive)
      .map((d) => ({
        id: d.id,
        fullName: d.fullName,
        specialtyName: specMap.get(d.specialtyId) || 'غير محدد',
        licenseNumber: d.licenseNumber || null,
        licenseExpiry: d.licenseExpiry ? d.licenseExpiry.toISOString().slice(0, 10) : null,
        daysRemaining: computeDaysUntil(d.licenseExpiry),
      }));

    return NextResponse.json({ licenses, doctorLicenses });
  } catch (error) {
    console.error('GET /api/government/licenses error:', error);
    return NextResponse.json({ error: 'تعذر تحميل تراخيص المنشأة' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'licenses', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const title = cleanText(body?.title, 200);
    const expiryIso = cleanDateIso(body?.expiryDate);
    if (!title) {
      return NextResponse.json({ error: 'اسم الترخيص مطلوب' }, { status: 400 });
    }
    if (!expiryIso) {
      return NextResponse.json({ error: 'تاريخ انتهاء الترخيص مطلوب وبصيغة صحيحة' }, { status: 400 });
    }

    const issueIso = cleanDateIso(body?.issueDate);
    const category = ALLOWED_CATEGORIES.has(String(body?.category))
      ? String(body.category)
      : 'HEALTH_MINISTRY';
    const reminderDays = Math.min(365, Math.max(1, parseNonNegInt(body?.reminderDays, 30)));
    const expiryDate = new Date(`${expiryIso}T12:00:00Z`);
    const status = deriveLicenseStatus(expiryDate, String(body?.status || ''), reminderDays);

    const [created] = await db
      .insert(governmentLicenses)
      .values({
        title,
        category,
        issuingAuthority: cleanText(body?.issuingAuthority, 200),
        licenseNumber: cleanText(body?.licenseNumber, 120),
        issueDate: issueIso ? new Date(`${issueIso}T12:00:00Z`) : null,
        expiryDate,
        renewalCost: body?.renewalCost !== undefined && body?.renewalCost !== '' ? parseMoney(body.renewalCost, 0) : null,
        responsiblePerson: cleanText(body?.responsiblePerson, 150),
        reminderDays,
        notes: cleanText(body?.notes, 1000),
        status,
        updatedAt: new Date(),
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_GOVERNMENT_LICENSE',
      entity: 'GovernmentLicense',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ license: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/licenses error:', error);
    return NextResponse.json({ error: 'تعذر حفظ الترخيص الحكومي' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'licenses', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) {
      return NextResponse.json({ error: 'معرّف الترخيص مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(governmentLicenses)
      .where(eq(governmentLicenses.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الترخيص غير موجود' }, { status: 404 });
    }

    const nextExpiryIso = body?.expiryDate !== undefined ? cleanDateIso(body.expiryDate) : null;
    const expiryDate = nextExpiryIso ? new Date(`${nextExpiryIso}T12:00:00Z`) : existing.expiryDate;
    const nextIssueIso = body?.issueDate !== undefined ? cleanDateIso(body.issueDate) : undefined;
    const reminderDays =
      body?.reminderDays !== undefined
        ? Math.min(365, Math.max(1, parseNonNegInt(body.reminderDays, existing.reminderDays ?? 30)))
        : existing.reminderDays ?? 30;
    const nextCategory =
      body?.category !== undefined && ALLOWED_CATEGORIES.has(String(body.category))
        ? String(body.category)
        : existing.category;
    const requestedStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const status = deriveLicenseStatus(expiryDate, requestedStatus, reminderDays);

    const [updated] = await db
      .update(governmentLicenses)
      .set({
        title: body?.title !== undefined ? cleanText(body.title, 200) || existing.title : existing.title,
        category: nextCategory,
        issuingAuthority:
          body?.issuingAuthority !== undefined
            ? cleanText(body.issuingAuthority, 200)
            : existing.issuingAuthority,
        licenseNumber:
          body?.licenseNumber !== undefined
            ? cleanText(body.licenseNumber, 120)
            : existing.licenseNumber,
        issueDate:
          nextIssueIso === undefined
            ? existing.issueDate
            : nextIssueIso
            ? new Date(`${nextIssueIso}T12:00:00Z`)
            : null,
        expiryDate,
        renewalCost:
          body?.renewalCost !== undefined
            ? body.renewalCost === '' || body.renewalCost === null
              ? null
              : parseMoney(body.renewalCost, 0)
            : existing.renewalCost,
        responsiblePerson:
          body?.responsiblePerson !== undefined
            ? cleanText(body.responsiblePerson, 150)
            : existing.responsiblePerson,
        reminderDays,
        notes: body?.notes !== undefined ? cleanText(body.notes, 1000) : existing.notes,
        status,
        updatedAt: new Date(),
      })
      .where(eq(governmentLicenses.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_GOVERNMENT_LICENSE',
      entity: 'GovernmentLicense',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ license: updated });
  } catch (error) {
    console.error('PATCH /api/government/licenses error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات الترخيص' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'licenses', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) {
      return NextResponse.json({ error: 'معرّف الترخيص مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(governmentLicenses)
      .where(eq(governmentLicenses.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'الترخيص غير موجود' }, { status: 404 });
    }

    await db.delete(governmentLicenses).where(eq(governmentLicenses.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_GOVERNMENT_LICENSE',
        entity: 'GovernmentLicense',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentLicense',
        entityId: id,
        snapshot: existing,
        reason: 'حذف ترخيص من قسم المصالح الحكومية',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/licenses error:', error);
    return NextResponse.json({ error: 'تعذر حذف الترخيص' }, { status: 500 });
  }
}
