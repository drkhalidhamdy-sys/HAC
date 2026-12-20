import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { governmentMedicalWaste, users } from '@/db/schema.ts';
import {
  cleanDateIso,
  cleanText,
  computeDaysUntil,
  parseMoney,
  parseNonNegInt,
  requireGovernmentAuth,
} from '@/lib/government-auth';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_KINDS = new Set(['MANIFEST', 'CONTRACT']);
const ALLOWED_CATEGORIES = new Set([
  'INFECTIOUS',
  'SHARPS',
  'PHARMACEUTICAL',
  'CHEMICAL',
  'PATHOLOGICAL',
]);
const ALLOWED_STATUSES = new Set([
  'HANDED_OVER',
  'VERIFIED',
  'ACTIVE_CONTRACT',
  'EXPIRED_CONTRACT',
]);

export async function GET(req: Request) {
  const auth = await requireGovernmentAuth(req, 'medical-waste', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [rows, staffRows] = await Promise.all([
      db.select().from(governmentMedicalWaste).orderBy(desc(governmentMedicalWaste.pickupDate)),
      db
        .select({ id: users.id, fullName: users.fullName, isActive: users.isActive })
        .from(users),
    ]);

    const records = rows.map((r) => ({
      ...r,
      daysUntilExpiry: r.expiryDate ? computeDaysUntil(r.expiryDate) : null,
    }));

    return NextResponse.json({
      records,
      staffNames: staffRows.filter((s) => s.isActive).map((s) => s.fullName),
    });
  } catch (error) {
    console.error('GET /api/government/medical-waste error:', error);
    return NextResponse.json({ error: 'تعذر جلب سجلات النفايات الطبية' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireGovernmentAuth(req, 'medical-waste', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const recordKind = ALLOWED_KINDS.has(String(body?.recordKind))
      ? String(body.recordKind)
      : 'MANIFEST';
    const contractorName = cleanText(body?.contractorName, 200);
    const pickupDate = cleanDateIso(body?.pickupDate) || new Date().toISOString().slice(0, 10);

    if (!contractorName) {
      return NextResponse.json(
        { error: 'اسم جهة/شركة التخلص أو المحرقة مطلوب' },
        { status: 400 }
      );
    }

    const manifestNumber =
      cleanText(body?.manifestNumber, 120) ||
      `${recordKind === 'CONTRACT' ? 'MWC' : 'MWM'}-${Date.now().toString().slice(-6)}`;
    const wasteCategory = ALLOWED_CATEGORIES.has(String(body?.wasteCategory))
      ? String(body.wasteCategory)
      : 'INFECTIOUS';
    const defaultStatus = recordKind === 'CONTRACT' ? 'ACTIVE_CONTRACT' : 'HANDED_OVER';
    const status = ALLOWED_STATUSES.has(String(body?.status))
      ? String(body.status)
      : defaultStatus;

    const [created] = await db
      .insert(governmentMedicalWaste)
      .values({
        recordKind,
        manifestNumber,
        contractorName,
        contractNumber: cleanText(body?.contractNumber, 120),
        pickupDate,
        expiryDate: cleanDateIso(body?.expiryDate),
        wasteCategory,
        weightKg: parseMoney(body?.weightKg, 0),
        bagsCount: parseNonNegInt(body?.bagsCount, 0),
        cost: parseMoney(body?.cost, 0),
        handedOverBy: cleanText(body?.handedOverBy, 160) || auth.dbUser!.fullName,
        receivedByDriver: cleanText(body?.receivedByDriver, 160),
        vehiclePlate: cleanText(body?.vehiclePlate, 60),
        status,
        notes: cleanText(body?.notes, 1000),
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_MEDICAL_WASTE_RECORD',
      entity: 'GovernmentMedicalWaste',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ record: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/government/medical-waste error:', error);
    return NextResponse.json({ error: 'تعذر حفظ سجل النفايات الطبية' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireGovernmentAuth(req, 'medical-waste', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = cleanText(body?.id, 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentMedicalWaste)
      .where(eq(governmentMedicalWaste.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    const [updated] = await db
      .update(governmentMedicalWaste)
      .set({
        manifestNumber:
          body?.manifestNumber !== undefined
            ? cleanText(body.manifestNumber, 120) || existing.manifestNumber
            : existing.manifestNumber,
        contractorName:
          body?.contractorName !== undefined
            ? cleanText(body.contractorName, 200) || existing.contractorName
            : existing.contractorName,
        contractNumber:
          body?.contractNumber !== undefined
            ? cleanText(body.contractNumber, 120)
            : existing.contractNumber,
        pickupDate:
          body?.pickupDate !== undefined
            ? cleanDateIso(body.pickupDate) || existing.pickupDate
            : existing.pickupDate,
        expiryDate:
          body?.expiryDate !== undefined ? cleanDateIso(body.expiryDate) : existing.expiryDate,
        wasteCategory:
          body?.wasteCategory !== undefined && ALLOWED_CATEGORIES.has(String(body.wasteCategory))
            ? String(body.wasteCategory)
            : existing.wasteCategory,
        weightKg:
          body?.weightKg !== undefined ? parseMoney(body.weightKg, existing.weightKg) : existing.weightKg,
        bagsCount:
          body?.bagsCount !== undefined
            ? parseNonNegInt(body.bagsCount, existing.bagsCount)
            : existing.bagsCount,
        cost: body?.cost !== undefined ? parseMoney(body.cost, existing.cost) : existing.cost,
        handedOverBy:
          body?.handedOverBy !== undefined
            ? cleanText(body.handedOverBy, 160)
            : existing.handedOverBy,
        receivedByDriver:
          body?.receivedByDriver !== undefined
            ? cleanText(body.receivedByDriver, 160)
            : existing.receivedByDriver,
        vehiclePlate:
          body?.vehiclePlate !== undefined
            ? cleanText(body.vehiclePlate, 60)
            : existing.vehiclePlate,
        status:
          body?.status !== undefined && ALLOWED_STATUSES.has(String(body.status))
            ? String(body.status)
            : existing.status,
        notes: body?.notes !== undefined ? cleanText(body.notes, 1000) : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(governmentMedicalWaste.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_MEDICAL_WASTE_RECORD',
      entity: 'GovernmentMedicalWaste',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ record: updated });
  } catch (error) {
    console.error('PATCH /api/government/medical-waste error:', error);
    return NextResponse.json({ error: 'تعذر تحديث سجل النفايات الطبية' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireGovernmentAuth(req, 'medical-waste', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = cleanText(searchParams.get('id'), 100);
    if (!id) return NextResponse.json({ error: 'معرّف السجل مطلوب' }, { status: 400 });

    const [existing] = await db
      .select()
      .from(governmentMedicalWaste)
      .where(eq(governmentMedicalWaste.id, id));
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 });

    await db.delete(governmentMedicalWaste).where(eq(governmentMedicalWaste.id, id));

    await Promise.all([
      logAudit({
        userId: auth.dbUser!.id,
        action: 'DELETE_MEDICAL_WASTE_RECORD',
        entity: 'GovernmentMedicalWaste',
        entityId: id,
        oldData: existing,
      }),
      logDeletion({
        userId: auth.dbUser!.id,
        entity: 'GovernmentMedicalWaste',
        entityId: id,
        snapshot: existing,
        reason: 'حذف سجل نفايات طبية',
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/government/medical-waste error:', error);
    return NextResponse.json({ error: 'تعذر حذف السجل' }, { status: 500 });
  }
}
