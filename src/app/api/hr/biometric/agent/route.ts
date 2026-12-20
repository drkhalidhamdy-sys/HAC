import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { biometricDevices } from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import { buildLocalSyncAgentScript } from '@/lib/biometric';

export async function GET(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'view');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const url = new URL(req.url);
    const deviceId = (url.searchParams.get('deviceId') || '').trim();
    if (!deviceId) {
      return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
    }

    const [device] = await db
      .select()
      .from(biometricDevices)
      .where(eq(biometricDevices.id, deviceId))
      .limit(1);

    if (!device) {
      return NextResponse.json({ error: 'جهاز البصمة غير موجود' }, { status: 404 });
    }

    const rawProto = (req.headers.get('x-forwarded-proto') || url.protocol.replace(':', '') || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'http' ? 'http' : 'https';
    const rawHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || url.host)
      .split(',')[0]
      .trim();
    const host = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : url.host;
    const pushUrl = `${proto}://${host}/api/hr/biometric/push`;

    const script = buildLocalSyncAgentScript({
      pushUrl,
      serialNumber: device.serialNumber,
      apiToken: device.apiToken,
      ipAddress: device.ipAddress || '192.168.1.201',
      port: device.port || 4370,
      deviceName: device.name,
    });

    return new NextResponse(script, {
      status: 200,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Disposition': `attachment; filename="biometric-sync-${device.serialNumber.toLowerCase()}.mjs"`,
      },
    });
  } catch (error) {
    console.error('GET /api/hr/biometric/agent error:', error);
    return NextResponse.json({ error: 'تعذر تجهيز ملف أداة المزامنة' }, { status: 500 });
  }
}
