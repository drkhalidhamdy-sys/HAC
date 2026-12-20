import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { biometricDevices, users } from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import { ingestBiometricPunches, parseBiometricTextLogs } from '@/lib/biometric';

const MAX_CONTENT_CHARS = 2 * 1024 * 1024; // 2 MB

export async function POST(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const content = typeof body?.content === 'string' ? body.content : '';
    const fileName =
      typeof body?.fileName === 'string' ? body.fileName.trim().slice(0, 120) : 'attlog.dat';
    const deviceId = typeof body?.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : null;
    const previewOnly = Boolean(body?.previewOnly);

    if (!content.trim()) {
      return NextResponse.json({ error: 'الملف فارغ أو لا يحتوي على بيانات' }, { status: 400 });
    }
    if (content.length > MAX_CONTENT_CHARS) {
      return NextResponse.json(
        { error: 'حجم الملف كبير جداً (الحد الأقصى 2 ميجابايت)' },
        { status: 413 }
      );
    }

    const { punches, skippedLines } = parseBiometricTextLogs(content);
    if (punches.length === 0) {
      return NextResponse.json(
        {
          error:
            'لم يتم التعرف على أي سجل حضور صالح داخل الملف. تأكد أن الملف بصيغة attlog.dat أو CSV (رقم البصمة، التاريخ والوقت).',
        },
        { status: 400 }
      );
    }

    // Preview mode: return first 80 rows + employee matching stats without mutating DB
    if (previewOnly) {
      const allUsers = await db
        .select({ id: users.id, fullName: users.fullName, biometricId: users.biometricId })
        .from(users);

      const pinMap = new Map<string, { id: string; fullName: string }>();
      for (const u of allUsers) {
        if (u.biometricId?.trim()) {
          pinMap.set(u.biometricId.trim().replace(/^0+(?=\d)/, '').toLowerCase(), {
            id: u.id,
            fullName: u.fullName,
          });
        }
      }

      let matchedCount = 0;
      const unmatchedPins = new Set<string>();

      const previewRows = punches.map((p) => {
        const cleanPin = p.biometricUserId.trim().replace(/^0+(?=\d)/, '').toLowerCase();
        const emp = pinMap.get(cleanPin);
        if (emp) matchedCount += 1;
        else unmatchedPins.add(p.biometricUserId);
        return {
          biometricUserId: p.biometricUserId,
          employeeName: emp?.fullName || null,
          punchedAt: p.punchedAt.toISOString(),
          punchDate: p.punchDate,
          punchType: p.punchType,
          verifyMode: p.verifyMode,
        };
      });

      return NextResponse.json({
        preview: true,
        fileName,
        totalParsed: punches.length,
        skippedLines,
        matchedCount,
        unmatchedPins: Array.from(unmatchedPins),
        sampleRows: previewRows.slice(0, 80),
      });
    }

    let resolvedDeviceName = `استيراد ملف (${fileName})`;
    let resolvedDeviceId: string | null = null;

    if (deviceId) {
      const [dev] = await db
        .select()
        .from(biometricDevices)
        .where(eq(biometricDevices.id, deviceId))
        .limit(1);
      if (dev) {
        resolvedDeviceId = dev.id;
        resolvedDeviceName = dev.name;
      }
    }

    const summary = await ingestBiometricPunches({
      punches,
      deviceId: resolvedDeviceId,
      deviceName: resolvedDeviceName,
      source: 'USB_IMPORT',
    });

    if (resolvedDeviceId) {
      const [dev] = await db
        .select({ lastPunchCount: biometricDevices.lastPunchCount })
        .from(biometricDevices)
        .where(eq(biometricDevices.id, resolvedDeviceId))
        .limit(1);

      await db
        .update(biometricDevices)
        .set({
          lastSyncAt: new Date(),
          lastPunchCount: (dev?.lastPunchCount || 0) + summary.insertedCount,
          updatedAt: new Date(),
        })
        .where(eq(biometricDevices.id, resolvedDeviceId));
    }

    return NextResponse.json({
      success: true,
      skippedLines,
      summary,
    });
  } catch (error) {
    console.error('POST /api/hr/biometric/import error:', error);
    return NextResponse.json({ error: 'تعذر استيراد ملف البصمة' }, { status: 500 });
  }
}
