import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { biometricDevices } from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import {
  BiometricBrand,
  BiometricConnectionMode,
  formatWorkDateLocal,
  generateDeviceApiToken,
  ingestBiometricPunches,
} from '@/lib/biometric';

const VALID_BRANDS = new Set<BiometricBrand>(['ZKTECO', 'HIKVISION', 'ANVIZ', 'GENERIC']);
const VALID_MODES = new Set<BiometricConnectionMode>(['CLOUD_PUSH', 'USB_IMPORT', 'LOCAL_AGENT']);

export async function GET(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const devices = await db
      .select()
      .from(biometricDevices)
      .orderBy(desc(biometricDevices.createdAt));

    return NextResponse.json({ devices });
  } catch (error) {
    console.error('GET /api/hr/biometric/devices error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل قائمة أجهزة البصمة' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const serialNumber =
      typeof body?.serialNumber === 'string'
        ? body.serialNumber.trim().toUpperCase().slice(0, 64)
        : '';

    if (!name) {
      return NextResponse.json({ error: 'يرجى إدخال اسم جهاز البصمة' }, { status: 400 });
    }
    if (!serialNumber || !/^[A-Z0-9_-]{3,64}$/.test(serialNumber)) {
      return NextResponse.json(
        { error: 'الرقم التسلسلي غير صالح (استخدم حروف إنجليزية وأرقام فقط بدون مسافات)' },
        { status: 400 }
      );
    }

    const brandRaw = typeof body?.brand === 'string' ? body.brand.trim().toUpperCase() : 'ZKTECO';
    const brand: BiometricBrand = VALID_BRANDS.has(brandRaw as BiometricBrand)
      ? (brandRaw as BiometricBrand)
      : 'ZKTECO';

    const modeRaw =
      typeof body?.connectionMode === 'string' ? body.connectionMode.trim().toUpperCase() : 'CLOUD_PUSH';
    const connectionMode: BiometricConnectionMode = VALID_MODES.has(
      modeRaw as BiometricConnectionMode
    )
      ? (modeRaw as BiometricConnectionMode)
      : 'CLOUD_PUSH';

    const model = typeof body?.model === 'string' ? body.model.trim().slice(0, 80) : null;
    const location = typeof body?.location === 'string' ? body.location.trim().slice(0, 120) : null;
    const ipAddress =
      typeof body?.ipAddress === 'string' ? body.ipAddress.trim().slice(0, 64) : null;
    const portNum = Number(body?.port);
    const port = Number.isInteger(portNum) && portNum > 0 && portNum <= 65535 ? portNum : 4370;

    const existing = await db
      .select({ id: biometricDevices.id })
      .from(biometricDevices)
      .where(eq(biometricDevices.serialNumber, serialNumber))
      .limit(1);

    if (existing[0]) {
      return NextResponse.json(
        { error: 'يوجد جهاز بصمة مسجل بنفس الرقم التسلسلي بالفعل' },
        { status: 409 }
      );
    }

    const apiToken = generateDeviceApiToken();

    const [created] = await db
      .insert(biometricDevices)
      .values({
        name,
        brand,
        model: model || null,
        serialNumber,
        location: location || null,
        ipAddress: ipAddress || null,
        port,
        connectionMode,
        apiToken,
        isActive: true,
        createdById: auth.dbUser.id,
      })
      .returning();

    return NextResponse.json({ success: true, device: created }, { status: 201 });
  } catch (error) {
    console.error('POST /api/hr/biometric/devices error:', error);
    return NextResponse.json({ error: 'تعذر تسجيل جهاز البصمة' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'edit');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
    }

    const [device] = await db
      .select()
      .from(biometricDevices)
      .where(eq(biometricDevices.id, id))
      .limit(1);

    if (!device) {
      return NextResponse.json({ error: 'جهاز البصمة غير موجود' }, { status: 404 });
    }

    // Special action: simulate a real biometric punch through the ingestion pipeline
    if (body?.action === 'TEST_PUNCH') {
      const biometricUserId =
        typeof body?.biometricUserId === 'string' && body.biometricUserId.trim()
          ? body.biometricUserId.trim().slice(0, 40)
          : '101';
      const now = new Date();
      const summary = await ingestBiometricPunches({
        punches: [
          {
            biometricUserId,
            punchedAt: now,
            punchDate: formatWorkDateLocal(now),
            punchType: 'AUTO',
            verifyMode: 'FINGERPRINT',
            rawLine: `TEST_PUNCH ${biometricUserId} ${now.toISOString()}`,
          },
        ],
        deviceId: device.id,
        deviceName: device.name,
        source: 'DEVICE_PUSH',
      });

      await db
        .update(biometricDevices)
        .set({
          lastSyncAt: now,
          lastPunchCount: device.lastPunchCount + summary.insertedCount,
          updatedAt: now,
        })
        .where(eq(biometricDevices.id, device.id));

      return NextResponse.json({ success: true, summary });
    }

    const updateValues: Partial<typeof biometricDevices.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body?.regenerateToken === true) {
      updateValues.apiToken = generateDeviceApiToken();
    }
    if (typeof body?.isActive === 'boolean') {
      updateValues.isActive = body.isActive;
    }
    if (typeof body?.name === 'string' && body.name.trim()) {
      updateValues.name = body.name.trim().slice(0, 120);
    }
    if (typeof body?.location === 'string') {
      updateValues.location = body.location.trim().slice(0, 120) || null;
    }
    if (typeof body?.ipAddress === 'string') {
      updateValues.ipAddress = body.ipAddress.trim().slice(0, 64) || null;
    }
    if (body?.port !== undefined) {
      const p = Number(body.port);
      if (Number.isInteger(p) && p > 0 && p <= 65535) updateValues.port = p;
    }
    if (typeof body?.brand === 'string' && VALID_BRANDS.has(body.brand.toUpperCase() as BiometricBrand)) {
      updateValues.brand = body.brand.toUpperCase();
    }
    if (
      typeof body?.connectionMode === 'string' &&
      VALID_MODES.has(body.connectionMode.toUpperCase() as BiometricConnectionMode)
    ) {
      updateValues.connectionMode = body.connectionMode.toUpperCase();
    }

    const [updated] = await db
      .update(biometricDevices)
      .set(updateValues)
      .where(eq(biometricDevices.id, device.id))
      .returning();

    return NextResponse.json({ success: true, device: updated });
  } catch (error) {
    console.error('PATCH /api/hr/biometric/devices error:', error);
    return NextResponse.json({ error: 'تعذر تحديث بيانات جهاز البصمة' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'delete');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
    }

    const [deleted] = await db
      .delete(biometricDevices)
      .where(eq(biometricDevices.id, id))
      .returning({ id: biometricDevices.id });

    if (!deleted) {
      return NextResponse.json({ error: 'جهاز البصمة غير موجود' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/hr/biometric/devices error:', error);
    return NextResponse.json({ error: 'تعذر حذف جهاز البصمة' }, { status: 500 });
  }
}
