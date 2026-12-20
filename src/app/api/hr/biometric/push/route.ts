import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { biometricDevices } from '@/db/schema.ts';
import {
  ParsedPunchInput,
  constantTimeTokenEquals,
  formatWorkDateLocal,
  ingestBiometricPunches,
  mapZkPunchStatus,
  mapZkVerifyCode,
  parseBiometricTextLogs,
  parseFlexibleTimestamp,
} from '@/lib/biometric';

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap

async function authenticateDevice(req: Request, snOverride?: string) {
  const url = new URL(req.url);
  const sn = (
    snOverride ||
    url.searchParams.get('SN') ||
    url.searchParams.get('sn') ||
    req.headers.get('x-biometric-sn') ||
    ''
  )
    .trim()
    .toUpperCase();

  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const token = (
    req.headers.get('x-biometric-token') ||
    bearerToken ||
    url.searchParams.get('token') ||
    ''
  ).trim();

  if (!sn || !token) {
    return { error: 'Missing device serial number or API token', status: 401 as const };
  }

  const [device] = await db
    .select()
    .from(biometricDevices)
    .where(eq(biometricDevices.serialNumber, sn))
    .limit(1);

  if (!device || !device.isActive) {
    return { error: 'Unknown or inactive biometric device', status: 401 as const };
  }

  if (!constantTimeTokenEquals(token, device.apiToken)) {
    return { error: 'Invalid device API token', status: 401 as const };
  }

  return { device };
}

/**
 * ZKTeco ADMS / iClock handshake (GET /api/hr/biometric/push?SN=XXX&token=YYY&options=all)
 * Responds in plain text expected by ZKTeco push firmware.
 */
export async function GET(req: Request) {
  const auth = await authenticateDevice(req);
  if ('error' in auth) {
    return new NextResponse(auth.error, { status: auth.status });
  }

  await db
    .update(biometricDevices)
    .set({ lastSyncAt: new Date(), updatedAt: new Date() })
    .where(eq(biometricDevices.id, auth.device.id));

  const body = [
    `GET OPTION FROM: ${auth.device.serialNumber}`,
    'Stamp=0',
    'OpStamp=0',
    'ErrorDelay=60',
    'Delay=30',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog',
    'Realtime=1',
    'Encrypt=0',
  ].join('\n');

  return new NextResponse(body, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/**
 * Receives real-time attendance punches from:
 *  1) ZKTeco ADMS / iClock HTTP Push (text/plain tab-separated ATTLOG lines)
 *  2) Hikvision / Local Sync Agent JSON push ({ serialNumber, punches: [...] })
 */
export async function POST(req: Request) {
  try {
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large (max 2MB)' }, { status: 413 });
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large (max 2MB)' }, { status: 413 });
    }

    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let snFromBody = '';
    let parsedPunches: ParsedPunchInput[] = [];
    let isJson = false;

    if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      isJson = true;
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
      }
      if (parsed && typeof parsed.serialNumber === 'string') {
        snFromBody = parsed.serialNumber;
      }

      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.punches)
        ? parsed.punches
        : Array.isArray(parsed?.logs)
        ? parsed.logs
        : [];

      for (const entry of rawList.slice(0, 5000)) {
        const pin = String(
          entry?.biometricUserId ?? entry?.pin ?? entry?.userId ?? entry?.employeeNoString ?? ''
        )
          .trim()
          .replace(/^0+(?=\d)/, '')
          .slice(0, 40);
        const dt = parseFlexibleTimestamp(
          String(entry?.timestamp ?? entry?.punchedAt ?? entry?.time ?? entry?.recordTime ?? '')
        );
        if (!pin || !/^[A-Za-z0-9_-]+$/.test(pin) || !dt) continue;

        parsedPunches.push({
          biometricUserId: pin,
          punchedAt: dt,
          punchDate: formatWorkDateLocal(dt),
          punchType: mapZkPunchStatus(entry?.punchType ?? entry?.status),
          verifyMode: mapZkVerifyCode(entry?.verifyMode ?? entry?.verify),
          rawLine: JSON.stringify(entry).slice(0, 200),
        });
      }
    } else {
      const result = parseBiometricTextLogs(rawText);
      parsedPunches = result.punches;
    }

    const auth = await authenticateDevice(req, snFromBody || undefined);
    if ('error' in auth) {
      return isJson
        ? NextResponse.json({ error: auth.error }, { status: auth.status })
        : new NextResponse(auth.error, { status: auth.status });
    }

    const summary = await ingestBiometricPunches({
      punches: parsedPunches,
      deviceId: auth.device.id,
      deviceName: auth.device.name,
      source: auth.device.connectionMode === 'LOCAL_AGENT' ? 'LOCAL_AGENT' : 'DEVICE_PUSH',
    });

    await db
      .update(biometricDevices)
      .set({
        lastSyncAt: new Date(),
        lastPunchCount: auth.device.lastPunchCount + summary.insertedCount,
        updatedAt: new Date(),
      })
      .where(eq(biometricDevices.id, auth.device.id));

    if (!isJson) {
      return new NextResponse(`OK: ${summary.insertedCount}`, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    return NextResponse.json({ success: true, summary });
  } catch (error) {
    console.error('POST /api/hr/biometric/push error:', error);
    return NextResponse.json({ error: 'Biometric push processing failed' }, { status: 500 });
  }
}
