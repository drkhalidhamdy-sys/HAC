import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { governmentSignagePermits } from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_TYPES = new Set([
  'ILLUMINATED',
  'NON_ILLUMINATED',
  'LED_SCREEN',
  'DIRECTIONAL',
  'BANNER',
]);

const ALLOWED_STATUSES = new Set(['ACTIVE', 'EXPIRING', 'EXPIRED', 'PENDING_APPROVAL']);

function deriveSignageStatus(expiryDate: string, status?: string): string {
  if (status === 'PENDING_APPROVAL') return 'PENDING_APPROVAL';
  const days = computeDaysUntil(expiryDate);
  if (days !== null) {
    if (days < 0) return 'EXPIRED';
    if (days <= 30) return 'EXPIRING';
  }
  return status && ALLOWED_STATUSES.has(status) ? status : 'ACTIVE';
}

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'signage', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rows = await db
      .select()
      .from(governmentSignagePermits)
      .orderBy(asc(governmentSignagePermits.expiryDate));

    const permits = rows.map((p) => ({
      ...p,
      daysRemaining: computeDaysUntil(p.expiryDate),
      effectiveStatus: deriveSignageStatus(p.expiryDate, p.status),
    }));

    return NextResponse.json({ permits });
  } catch (error) {
    console.error('GET /api/government/signage error:', error);
    return NextResponse.json({ error: 'تعذر جلب تراخيص اللوحات الإعلانية' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'signage', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const signTitle = cleanText(body?.signTitle, 200);
    const location = cleanText(body?.location, 200);
    const expiryDate = cleanDateIso(body?.expiryDate);

    if (!signTitle || !location || !expiryDate) {
      return NextResponse.json(
        { error: 'اسم اللوحة والموقع وتاريخ انتهاء الترخيص حقول مطلوبة' },
        { status: 400 }
      );
    }

    const signType = ALLOWED_TYPES.has(String(body?.signType))
      ? String(body.signType)
      : 'ILLUMINATED';
    const status = deriveSignageStatus(expiryDate, String(body?.status || ''));

    const [created] = await db
      .insert(governmentSignagePermits)
      .values({
        signTitle,
        location,
        signType,
        dimensions: cleanText(body?.dimensions, 80),
        areaSqm: parseMoney(body?.areaSqm, 0),
        permitNumber: cleanText(body?.permitNumber, 120),
        municipalityName: cleanText(body?.municipalityName, 160),
        issueDate: cleanDateIso(body?.issueDate),
        expiryDate,
        annualFee: parseMoney(body?.annualFee, 0),
        insuranceFee: parseMoney(body?.insuranceFee, 0),
        status,
        notes: cleanText(body?.notes, 1000),
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_SIGNAGE_PERMIT',
      entity: 'GovernmentSignagePermit',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ permit: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/signage error:', error);
    return NextResponse.json({ error: 'تعذر حفظ ترخيص اللوحة الإعلانية' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'signage', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) return NextResponse.json({ error: 'معرّف الترخيص مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentSignagePermits)
      .where(eq(governmentSignagePermits.id, id));
    if (!existing) return NextResponse.json({ error: 'الترخيص غير موجود' }, { status: 404 });

    const nextExpiry = body?.expiryDate !== undefined ? cleanDateIso(body.expiryDate) || existing.expiryDate : existing.expiryDate;
    const requestedStatus =
      body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
        ? String(body.status)
        : existing.status;

    const [updated] = await db
      .update(governmentSignagePermits)
      .set({
        signTitle: body?.signTitle !== undefined ? cleanText(body.signTitle, 200) || existing.signTitle : existing.signTitle,
        location: body?.location !== undefined ? cleanText(body.location, 200) || existing.location : existing.location,
        signType:
          body?.signType !== undefined && ALLOWED_TYPES.has(String(body.signType))
            ? String(body.signType)
            : existing.signType,
        dimensions: body?.dimensions !== undefined ? cleanText(body.dimensions, 80) : existing.dimensions,
        areaSqm: body?.areaSqm !== undefined ? parseMoney(body.areaSqm, existing.areaSqm) : existing.areaSqm,
        permitNumber: body?.permitNumber !== undefined ? cleanText(body.permitNumber, 120) : existing.permitNumber,
        municipalityName:
          body?.municipalityName !== undefined
            ? cleanText(body.municipalityName, 160)
            : existing.municipalityName,
        issueDate: body?.issueDate !== undefined ? cleanDateIso(body.issueDate) : existing.issueDate,
        expiryDate: nextExpiry,
        annualFee: body?.annualFee !== undefined ? parseMoney(body.annualFee, existing.annualFee) : existing.annualFee,
        insuranceFee:
          body?.insuranceFee !== undefined
            ? parseMoney(body.insuranceFee, existing.insuranceFee)
            : existing.insuranceFee,
        status: deriveSignageStatus(nextExpiry, requestedStatus),
        notes: body?.notes !== undefined ? cleanText(body.notes, 1000) : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(governmentSignagePermits.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_SIGNAGE_PERMIT',
      entity: 'GovernmentSignagePermit',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ permit: updated });
  } catch (error) {
    console.error('PATCH /api/government/signage error:', error);
    return NextResponse.json({ error: 'تعذر تحديث ترخيص اللوحة' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'signage', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) return NextResponse.json({ error: 'معرّف الترخيص مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentSignagePermits)
      .where(eq(governmentSignagePermits.id, id));
    if (!existing) return NextResponse.json({ error: 'الترخيص غير موجود' }, { status: 404 });

    await db.delete(governmentSignagePermits).where(eq(governmentSignagePermits.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_SIGNAGE_PERMIT',
        entity: 'GovernmentSignagePermit',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentSignagePermit',
        entityId: id,
        snapshot: existing,
        reason: 'حذف ترخيص لوحة إعلانية',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/signage error:', error);
    return NextResponse.json({ error: 'تعذر حذف الترخيص' }, { status: 500 });
  }
}
