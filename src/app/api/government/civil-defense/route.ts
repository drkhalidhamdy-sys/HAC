import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { governmentCivilDefense } from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_KINDS = new Set([
  'CERTIFICATE',
  'EXTINGUISHER',
  'ALARM_SYSTEM',
  'INSPECTION',
  'DRILL',
]);

const ALLOWED_STATUSES = new Set([
  'COMPLIANT',
  'NEEDS_REFILL',
  'EXPIRING',
  'EXPIRED',
  'ACTION_REQUIRED',
]);

function deriveCivilStatus(expiryDate: string, status?: string): string {
  if (status === 'NEEDS_REFILL' || status === 'ACTION_REQUIRED') return status;
  const days = computeDaysUntil(expiryDate);
  if (days !== null) {
    if (days < 0) return 'EXPIRED';
    if (days <= 30) return 'EXPIRING';
  }
  return status && ALLOWED_STATUSES.has(status) ? status : 'COMPLIANT';
}

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'civil-defense', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rows = await db
      .select()
      .from(governmentCivilDefense)
      .orderBy(asc(governmentCivilDefense.expiryDate));

    const records = rows.map((r) => ({
      ...r,
      daysRemaining: computeDaysUntil(r.expiryDate),
      effectiveStatus: deriveCivilStatus(r.expiryDate, r.complianceStatus),
    }));

    return NextResponse.json({ records });
  } catch (error) {
    console.error('GET /api/government/civil-defense error:', error);
    return NextResponse.json({ error: 'تعذر جلب سجلات الحماية المدنية' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'civil-defense', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const title = cleanText(body?.title, 200);
    const expiryDate = cleanDateIso(body?.expiryDate);
    if (!title || !expiryDate) {
      return NextResponse.json(
        { error: 'العنوان وتاريخ انتهاء الصلاحية / إعادة التعبئة مطلوبان' },
        { status: 400 }
      );
    }

    const itemKind = ALLOWED_KINDS.has(String(body?.itemKind))
      ? String(body.itemKind)
      : 'CERTIFICATE';
    const complianceStatus = deriveCivilStatus(expiryDate, String(body?.complianceStatus || ''));

    const [created] = await db
      .insert(governmentCivilDefense)
      .values({
        itemKind,
        title,
        certificateNumber: cleanText(body?.certificateNumber, 120),
        location: cleanText(body?.location, 180),
        authorityOrVendor: cleanText(body?.authorityOrVendor, 180),
        issueDate: cleanDateIso(body?.issueDate),
        expiryDate,
        nextInspectionDate: cleanDateIso(body?.nextInspectionDate),
        cost: parseMoney(body?.cost, 0),
        complianceStatus,
        inspectorNotes: cleanText(body?.inspectorNotes, 1000),
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_CIVIL_DEFENSE_RECORD',
      entity: 'GovernmentCivilDefense',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ record: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/civil-defense error:', error);
    return NextResponse.json({ error: 'تعذر حفظ سجل الحماية المدنية' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'civil-defense', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentCivilDefense)
      .where(eq(governmentCivilDefense.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    const nextExpiry =
      body?.expiryDate !== undefined
        ? cleanDateIso(body.expiryDate) || existing.expiryDate
        : existing.expiryDate;
    const requestedStatus =
      body?.complianceStatus !== undefined && ALLOWED_STATUSES.has(String(body.complianceStatus))
        ? String(body.complianceStatus)
        : existing.complianceStatus;

    const [updated] = await db
      .update(governmentCivilDefense)
      .set({
        itemKind:
          body?.itemKind !== undefined && ALLOWED_KINDS.has(String(body.itemKind))
            ? String(body.itemKind)
            : existing.itemKind,
        title: body?.title !== undefined ? cleanText(body.title, 200) || existing.title : existing.title,
        certificateNumber:
          body?.certificateNumber !== undefined
            ? cleanText(body.certificateNumber, 120)
            : existing.certificateNumber,
        location: body?.location !== undefined ? cleanText(body.location, 180) : existing.location,
        authorityOrVendor:
          body?.authorityOrVendor !== undefined
            ? cleanText(body.authorityOrVendor, 180)
            : existing.authorityOrVendor,
        issueDate: body?.issueDate !== undefined ? cleanDateIso(body.issueDate) : existing.issueDate,
        expiryDate: nextExpiry,
        nextInspectionDate:
          body?.nextInspectionDate !== undefined
            ? cleanDateIso(body.nextInspectionDate)
            : existing.nextInspectionDate,
        cost: body?.cost !== undefined ? parseMoney(body.cost, existing.cost) : existing.cost,
        complianceStatus: deriveCivilStatus(nextExpiry, requestedStatus),
        inspectorNotes:
          body?.inspectorNotes !== undefined
            ? cleanText(body.inspectorNotes, 1000)
            : existing.inspectorNotes,
        updatedAt: new Date(),
      })
      .where(eq(governmentCivilDefense.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_CIVIL_DEFENSE_RECORD',
      entity: 'GovernmentCivilDefense',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ record: updated });
  } catch (error) {
    console.error('PATCH /api/government/civil-defense error:', error);
    return NextResponse.json({ error: 'تعذر تحديث سجل الحماية المدنية' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'civil-defense', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentCivilDefense)
      .where(eq(governmentCivilDefense.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    await db.delete(governmentCivilDefense).where(eq(governmentCivilDefense.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_CIVIL_DEFENSE_RECORD',
        entity: 'GovernmentCivilDefense',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentCivilDefense',
        entityId: id,
        snapshot: existing,
        reason: 'حذف سجل حماية مدنية وسلامة',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/civil-defense error:', error);
    return NextResponse.json({ error: 'تعذر حذف السجل' }, { status: 500 });
  }
}
