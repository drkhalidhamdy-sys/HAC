import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { fixedAssets } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const ALLOWED_CATEGORIES = new Set([
  'MEDICAL_EQUIPMENT',
  'CLINIC_FURNITURE',
  'IT_HARDWARE',
  'BUILDING_FITOUT',
  'VEHICLES',
  'OTHER',
]);
const ALLOWED_STATUSES = new Set([
  'ACTIVE',
  'MAINTENANCE',
  'DISPOSED',
  'FULLY_DEPRECIATED',
]);

function checkAssetsPermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['finance:assets']?.[action]);
}

function revalidateFinancePaths() {
  revalidatePath('/dashboard/finance/assets');
  revalidatePath('/dashboard/finance/statements');
  revalidatePath('/dashboard/finance/analysis');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkAssetsPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض سجل الأصول الثابتة' },
      { status: 403 }
    );
  }

  try {
    const rows = await db
      .select()
      .from(fixedAssets)
      .orderBy(desc(fixedAssets.purchaseDate), desc(fixedAssets.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        assetCode: r.assetCode || '',
        name: r.name,
        category: r.category,
        location: r.location || '',
        purchaseDate: r.purchaseDate ? r.purchaseDate.toISOString().slice(0, 10) : '',
        purchaseCost: Number(r.purchaseCost || 0),
        salvageValue: Number(r.salvageValue || 0),
        usefulLifeYears: Number(r.usefulLifeYears || 5),
        depreciationMethod: r.depreciationMethod,
        status: r.status,
        serialNumber: r.serialNumber || '',
        notes: r.notes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/finance/assets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب الأصول الثابتة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkAssetsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية إضافة أصول ثابتة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    const rawCode = String(body.assetCode || '').trim();
    const assetCode =
      rawCode || `AST-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`;
    const category = String(body.category || 'MEDICAL_EQUIPMENT').trim().toUpperCase();
    const location = String(body.location || '').trim();
    const purchaseDateRaw = String(body.purchaseDate || '').trim();
    const purchaseDate = purchaseDateRaw ? new Date(purchaseDateRaw) : new Date();
    const purchaseCost = Number(body.purchaseCost);
    const salvageValue = Number(body.salvageValue || 0);
    const usefulLifeYears = Math.round(Number(body.usefulLifeYears || 5));
    const status = String(body.status || 'ACTIVE').trim().toUpperCase();
    const serialNumber = String(body.serialNumber || '').trim();
    const notes = String(body.notes || '').trim();

    if (!name || name.length > 200) {
      return NextResponse.json({ error: 'يرجى إدخال اسم الأصل الثابت' }, { status: 400 });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return NextResponse.json({ error: 'تصنيف الأصل غير صالح' }, { status: 400 });
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'حالة الأصل غير صالحة' }, { status: 400 });
    }
    if (Number.isNaN(purchaseDate.getTime())) {
      return NextResponse.json({ error: 'تاريخ الشراء غير صالح' }, { status: 400 });
    }
    if (!Number.isFinite(purchaseCost) || purchaseCost <= 0) {
      return NextResponse.json(
        { error: 'يجب أن تكون تكلفة الشراء أكبر من صفر' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(salvageValue) || salvageValue < 0 || salvageValue > purchaseCost) {
      return NextResponse.json(
        { error: 'القيمة التخريدية يجب أن تكون بين 0 وتكلفة الشراء' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(usefulLifeYears) || usefulLifeYears < 1 || usefulLifeYears > 50) {
      return NextResponse.json(
        { error: 'العمر الإنتاجي يجب أن يكون بين 1 و 50 سنة' },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(fixedAssets)
      .values({
        assetCode,
        name,
        category,
        location: location || null,
        purchaseDate,
        purchaseCost,
        salvageValue,
        usefulLifeYears,
        depreciationMethod: 'STRAIGHT_LINE',
        status,
        serialNumber: serialNumber || null,
        notes: notes || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_FIXED_ASSET',
      entity: 'FIXED_ASSET',
      entityId: created.id,
      newData: created,
    });

    revalidateFinancePaths();

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        assetCode: created.assetCode || '',
        name: created.name,
        category: created.category,
        location: created.location || '',
        purchaseDate: created.purchaseDate.toISOString().slice(0, 10),
        purchaseCost: Number(created.purchaseCost || 0),
        salvageValue: Number(created.salvageValue || 0),
        usefulLifeYears: Number(created.usefulLifeYears || 5),
        depreciationMethod: created.depreciationMethod,
        status: created.status,
        serialNumber: created.serialNumber || '',
        notes: created.notes || '',
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/finance/assets error:', error);
    const msg = String(error?.message || '').includes('unique')
      ? 'كود الأصل مستخدم بالفعل، يرجى اختيار كود آخر'
      : error?.message || 'تعذر حفظ الأصل الثابت';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkAssetsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل الأصول الثابتة' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف الأصل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(fixedAssets)
      .where(eq(fixedAssets.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الأصل غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof fixedAssets.$inferInsert> = {};

    if (body.name !== undefined) {
      const n = String(body.name || '').trim();
      if (!n || n.length > 200) {
        return NextResponse.json({ error: 'اسم الأصل غير صالح' }, { status: 400 });
      }
      updates.name = n;
    }
    if (body.assetCode !== undefined) {
      const code = String(body.assetCode || '').trim();
      if (code) updates.assetCode = code;
    }
    if (body.category !== undefined) {
      const cat = String(body.category || '').trim().toUpperCase();
      if (!ALLOWED_CATEGORIES.has(cat)) {
        return NextResponse.json({ error: 'تصنيف الأصل غير صالح' }, { status: 400 });
      }
      updates.category = cat;
    }
    if (body.status !== undefined) {
      const st = String(body.status || '').trim().toUpperCase();
      if (!ALLOWED_STATUSES.has(st)) {
        return NextResponse.json({ error: 'حالة الأصل غير صالحة' }, { status: 400 });
      }
      updates.status = st;
    }
    if (body.location !== undefined) {
      updates.location = String(body.location || '').trim() || null;
    }
    if (body.serialNumber !== undefined) {
      updates.serialNumber = String(body.serialNumber || '').trim() || null;
    }
    if (body.notes !== undefined) {
      updates.notes = String(body.notes || '').trim() || null;
    }
    if (body.purchaseDate !== undefined) {
      const d = new Date(String(body.purchaseDate));
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: 'تاريخ الشراء غير صالح' }, { status: 400 });
      }
      updates.purchaseDate = d;
    }

    const nextCost =
      body.purchaseCost !== undefined
        ? Number(body.purchaseCost)
        : Number(existing.purchaseCost);
    const nextSalvage =
      body.salvageValue !== undefined
        ? Number(body.salvageValue)
        : Number(existing.salvageValue);

    if (!Number.isFinite(nextCost) || nextCost <= 0) {
      return NextResponse.json({ error: 'تكلفة الشراء غير صالحة' }, { status: 400 });
    }
    if (!Number.isFinite(nextSalvage) || nextSalvage < 0 || nextSalvage > nextCost) {
      return NextResponse.json({ error: 'القيمة التخريدية غير صالحة' }, { status: 400 });
    }
    updates.purchaseCost = nextCost;
    updates.salvageValue = nextSalvage;

    if (body.usefulLifeYears !== undefined) {
      const y = Math.round(Number(body.usefulLifeYears));
      if (!Number.isFinite(y) || y < 1 || y > 50) {
        return NextResponse.json({ error: 'العمر الإنتاجي غير صالح' }, { status: 400 });
      }
      updates.usefulLifeYears = y;
    }

    const [updated] = await db
      .update(fixedAssets)
      .set(updates)
      .where(eq(fixedAssets.id, id))
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_FIXED_ASSET',
      entity: 'FIXED_ASSET',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidateFinancePaths();

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        assetCode: updated.assetCode || '',
        name: updated.name,
        category: updated.category,
        location: updated.location || '',
        purchaseDate: updated.purchaseDate.toISOString().slice(0, 10),
        purchaseCost: Number(updated.purchaseCost || 0),
        salvageValue: Number(updated.salvageValue || 0),
        usefulLifeYears: Number(updated.usefulLifeYears || 5),
        depreciationMethod: updated.depreciationMethod,
        status: updated.status,
        serialNumber: updated.serialNumber || '',
        notes: updated.notes || '',
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/finance/assets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث الأصل الثابت' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkAssetsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف الأصول الثابتة' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف الأصل مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(fixedAssets)
      .where(eq(fixedAssets.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'الأصل غير موجود' }, { status: 404 });
    }

    await db.delete(fixedAssets).where(eq(fixedAssets.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'FIXED_ASSET',
      entityId: id,
      snapshot: existing,
      reason: 'حذف أصل ثابت من سجل المالية',
    });

    revalidateFinancePaths();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/finance/assets error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف الأصل' },
      { status: 500 }
    );
  }
}
