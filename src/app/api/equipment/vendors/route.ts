import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { equipmentVendors } from '@/db/schema.ts';
import { requireEquipmentAuth } from '@/lib/equipment-auth';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireEquipmentAuth(req, 'vendors', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rows = await db
      .select()
      .from(equipmentVendors)
      .orderBy(desc(equipmentVendors.createdAt));

    return NextResponse.json({ vendors: rows.filter((v) => v.isActive) });
  } catch (error) {
    console.error('GET /api/equipment/vendors error:', error);
    return NextResponse.json({ error: 'تعذر جلب شركات الصيانة' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireEquipmentAuth(req, 'vendors', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body?.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ error: 'اسم شركة الصيانة أو المهندس مطلوب' }, { status: 400 });
    }

    const rating = Math.min(5, Math.max(1, Math.round(Number(body?.rating ?? 5) || 5)));

    const [created] = await db
      .insert(equipmentVendors)
      .values({
        name,
        specialty:
          String(body?.specialty ?? 'صيانة أجهزة طبية عامة').trim() ||
          'صيانة أجهزة طبية عامة',
        contactPerson: body?.contactPerson ? String(body.contactPerson).trim() : null,
        phone: body?.phone ? String(body.phone).trim() : null,
        email: body?.email ? String(body.email).trim() : null,
        address: body?.address ? String(body.address).trim() : null,
        rating,
        notes: body?.notes ? String(body.notes).trim() : null,
        isActive: true,
        createdById: auth.dbUser!.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_EQUIPMENT_VENDOR',
      entity: 'EquipmentVendor',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ vendor: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/equipment/vendors error:', error);
    return NextResponse.json({ error: 'تعذر إضافة شركة الصيانة' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireEquipmentAuth(req, 'vendors', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الشركة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(equipmentVendors)
      .where(eq(equipmentVendors.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'شركة الصيانة غير موجودة' }, { status: 404 });
    }

    const [updated] = await db
      .update(equipmentVendors)
      .set({
        name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        specialty:
          body?.specialty !== undefined
            ? String(body.specialty).trim() || existing.specialty
            : existing.specialty,
        contactPerson:
          body?.contactPerson !== undefined
            ? String(body.contactPerson).trim() || null
            : existing.contactPerson,
        phone: body?.phone !== undefined ? String(body.phone).trim() || null : existing.phone,
        email: body?.email !== undefined ? String(body.email).trim() || null : existing.email,
        address:
          body?.address !== undefined ? String(body.address).trim() || null : existing.address,
        rating:
          body?.rating !== undefined
            ? Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)))
            : existing.rating,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(equipmentVendors.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_EQUIPMENT_VENDOR',
      entity: 'EquipmentVendor',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ vendor: updated });
  } catch (error) {
    console.error('PATCH /api/equipment/vendors error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات شركة الصيانة' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireEquipmentAuth(req, 'vendors', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرّف الشركة مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(equipmentVendors)
      .where(eq(equipmentVendors.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'شركة الصيانة غير موجودة' }, { status: 404 });
    }

    await db
      .update(equipmentVendors)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(equipmentVendors.id, id));

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'ARCHIVE_EQUIPMENT_VENDOR',
      entity: 'EquipmentVendor',
      entityId: id,
      oldData: existing,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/equipment/vendors error:', error);
    return NextResponse.json({ error: 'تعذر حذف شركة الصيانة' }, { status: 500 });
  }
}
