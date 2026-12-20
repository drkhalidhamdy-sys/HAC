import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { inventoryInvoices, inventorySuppliers } from '@/db/schema.ts';
import { requireInventoryAuth } from '@/lib/inventory-auth';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireInventoryAuth(req, 'suppliers', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [suppliers, invoices] = await Promise.all([
      db
        .select()
        .from(inventorySuppliers)
        .orderBy(desc(inventorySuppliers.createdAt)),
      db.select().from(inventoryInvoices),
    ]);

    const statsMap = new Map<string, { count: number; total: number }>();
    for (const inv of invoices) {
      if (!inv.supplierId || inv.status === 'CANCELLED') continue;
      const prev = statsMap.get(inv.supplierId) || { count: 0, total: 0 };
      const sign = inv.type === 'RETURN' ? -1 : 1;
      prev.count += 1;
      prev.total += sign * Number(inv.totalAmount || 0);
      statsMap.set(inv.supplierId, prev);
    }

    const enriched = suppliers.map((s) => {
      const st = statsMap.get(s.id) || { count: 0, total: 0 };
      return {
        ...s,
        invoiceCount: st.count,
        totalPurchased: Number(st.total.toFixed(2)),
      };
    });

    return NextResponse.json({ suppliers: enriched });
  } catch (error) {
    console.error('GET /api/inventory/suppliers error:', error);
    return NextResponse.json({ error: 'تعذر جلب قائمة الموردين' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireInventoryAuth(req, 'suppliers', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = String(body?.name ?? '').trim();
    if (!name) {
      return NextResponse.json({ error: 'اسم المورد مطلوب' }, { status: 400 });
    }

    const rating = Math.min(5, Math.max(1, Math.round(Number(body?.rating ?? 5) || 5)));

    const [created] = await db
      .insert(inventorySuppliers)
      .values({
        name,
        contactPerson: body?.contactPerson ? String(body.contactPerson).trim() : null,
        phone: body?.phone ? String(body.phone).trim() : null,
        email: body?.email ? String(body.email).trim() : null,
        address: body?.address ? String(body.address).trim() : null,
        taxNumber: body?.taxNumber ? String(body.taxNumber).trim() : null,
        category: String(body?.category ?? 'مستلزمات طبية').trim() || 'مستلزمات طبية',
        rating,
        paymentTerms: body?.paymentTerms
          ? String(body.paymentTerms).trim()
          : 'نقدي عند الاستلام',
        notes: body?.notes ? String(body.notes).trim() : null,
        isActive: true,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'CREATE_INVENTORY_SUPPLIER',
      entity: 'InventorySupplier',
      entityId: created.id,
      newData: created,
    });

    return NextResponse.json({ supplier: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/inventory/suppliers error:', error);
    return NextResponse.json({ error: 'تعذر إضافة المورد' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireInventoryAuth(req, 'suppliers', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = String(body?.id ?? '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف المورد مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(inventorySuppliers)
      .where(eq(inventorySuppliers.id, id));
    if (!existing) {
      return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 });
    }

    const rating =
      body?.rating !== undefined
        ? Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)))
        : existing.rating;

    const [updated] = await db
      .update(inventorySuppliers)
      .set({
        name: body?.name !== undefined ? String(body.name).trim() || existing.name : existing.name,
        contactPerson:
          body?.contactPerson !== undefined
            ? String(body.contactPerson).trim() || null
            : existing.contactPerson,
        phone: body?.phone !== undefined ? String(body.phone).trim() || null : existing.phone,
        email: body?.email !== undefined ? String(body.email).trim() || null : existing.email,
        address:
          body?.address !== undefined ? String(body.address).trim() || null : existing.address,
        taxNumber:
          body?.taxNumber !== undefined
            ? String(body.taxNumber).trim() || null
            : existing.taxNumber,
        category:
          body?.category !== undefined
            ? String(body.category).trim() || existing.category
            : existing.category,
        rating,
        paymentTerms:
          body?.paymentTerms !== undefined
            ? String(body.paymentTerms).trim() || null
            : existing.paymentTerms,
        notes: body?.notes !== undefined ? String(body.notes).trim() || null : existing.notes,
        isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(inventorySuppliers.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'UPDATE_INVENTORY_SUPPLIER',
      entity: 'InventorySupplier',
      entityId: id,
      oldData: existing,
      newData: updated,
    });

    return NextResponse.json({ supplier: updated });
  } catch (error) {
    console.error('PATCH /api/inventory/suppliers error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات المورد' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireInventoryAuth(req, 'suppliers', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'معرّف المورد مطلوب' }, { status: 400 });
    }

    const [updated] = await db
      .update(inventorySuppliers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(inventorySuppliers.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 });
    }

    await logAudit({
      userId: auth.dbUser!.id,
      action: 'ARCHIVE_INVENTORY_SUPPLIER',
      entity: 'InventorySupplier',
      entityId: id,
      newData: updated,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/inventory/suppliers error:', error);
    return NextResponse.json({ error: 'تعذر تعطيل المورد' }, { status: 500 });
  }
}
