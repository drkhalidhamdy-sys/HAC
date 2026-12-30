import crypto from 'crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  biometricPunchLogs,
  hrAttendanceRecords,
  hrDepartmentSchedules,
  users,
} from '@/db/schema.ts';

export type BiometricBrand = 'ZKTECO' | 'HIKVISION' | 'ANVIZ' | 'GENERIC';
export type BiometricConnectionMode = 'CLOUD_PUSH' | 'USB_IMPORT' | 'LOCAL_AGENT';
export type BiometricPunchType = 'CHECK_IN' | 'CHECK_OUT' | 'AUTO';
export type BiometricVerifyMode =
  | 'FINGERPRINT'
  | 'FACE'
  | 'CARD'
  | 'PASSWORD'
  | 'MANUAL'
  | 'GPS';
export type BiometricSource =
  | 'DEVICE_PUSH'
  | 'USB_IMPORT'
  | 'LOCAL_AGENT'
  | 'MANUAL'
  | 'GEO_LOCATION';

export interface ParsedPunchInput {
  biometricUserId: string;
  punchedAt: Date;
  punchDate: string; // YYYY-MM-DD
  punchType: BiometricPunchType;
  verifyMode: BiometricVerifyMode;
  rawLine?: string;
}

export function generateDeviceApiToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function constantTimeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a || '', 'utf8');
  const bufB = Buffer.from(b || '', 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function formatWorkDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeBiometricDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

export function mapZkVerifyCode(code: string | undefined): BiometricVerifyMode {
  const clean = normalizeBiometricDigits(code || '').trim().toUpperCase();
  if (clean === 'FACE' || clean === '15' || /وجه/.test(clean)) return 'FACE';
  if (clean === 'CARD' || clean === '4' || clean === 'RFID' || /كارت|بطاق/.test(clean)) return 'CARD';
  if (clean === 'PASSWORD' || clean === '3' || clean === 'PIN' || /سري|مرور/.test(clean)) return 'PASSWORD';
  if (clean === 'MANUAL' || /يدوي/.test(clean)) return 'MANUAL';
  return 'FINGERPRINT';
}

export function mapZkPunchStatus(code: string | undefined): BiometricPunchType {
  const clean = normalizeBiometricDigits(code || '').trim().toUpperCase();
  if (
    clean === '0' ||
    clean === '4' ||
    clean === 'IN' ||
    clean === 'CHECK_IN' ||
    clean === 'CHECKIN' ||
    /حضور|دخول/.test(clean)
  ) {
    return 'CHECK_IN';
  }
  if (
    clean === '1' ||
    clean === '5' ||
    clean === 'OUT' ||
    clean === 'CHECK_OUT' ||
    clean === 'CHECKOUT' ||
    /انصراف|خروج/.test(clean)
  ) {
    return 'CHECK_OUT';
  }
  return 'AUTO';
}

function applyMeridiem(hour: number, meridiem?: string): number {
  if (!meridiem) return hour;
  const m = meridiem.trim().toUpperCase();
  const isPm = m === 'PM' || m === 'م' || m.startsWith('مساء');
  const isAm = m === 'AM' || m === 'ص' || m.startsWith('صباح');
  if (isPm && hour >= 1 && hour <= 11) return hour + 12;
  if (isAm && hour === 12) return 0;
  return hour;
}

export function parseFlexibleTimestamp(raw: string): Date | null {
  const trimmed = normalizeBiometricDigits(raw)
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, ' ');
  if (!trimmed) return null;

  // Excel numeric serial date-time (e.g. 46015.3715)
  if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 20000 && serial < 70000) {
      const excelEpoch = Date.UTC(1899, 11, 30);
      const utc = new Date(excelEpoch + Math.round(serial * 86400 * 1000));
      if (!Number.isNaN(utc.getTime())) {
        return new Date(
          utc.getUTCFullYear(),
          utc.getUTCMonth(),
          utc.getUTCDate(),
          utc.getUTCHours(),
          utc.getUTCMinutes(),
          utc.getUTCSeconds()
        );
      }
    }
  }

  // ISO or YYYY-MM-DD HH:MM(:SS) [AM/PM/ص/م]
  const isoMatch = trimmed.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM|ص|م|صباحاً|صباحا|مساءً|مساءا))?/i
  );
  if (isoMatch) {
    const [, y, mo, d, hRaw, mi, s, mer] = isoMatch;
    const h = applyMeridiem(Number(hRaw), mer);
    const dt = new Date(
      Number(y),
      Number(mo) - 1,
      Number(d),
      h,
      Number(mi),
      Number(s || 0)
    );
    if (!Number.isNaN(dt.getTime())) return dt;
  }

  // DD/MM/YYYY HH:MM(:SS) [AM/PM/ص/م]
  const dmyMatch = trimmed.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM|ص|م|صباحاً|صباحا|مساءً|مساءا))?/i
  );
  if (dmyMatch) {
    const [, d, mo, y, hRaw, mi, s, mer] = dmyMatch;
    const h = applyMeridiem(Number(hRaw), mer);
    const dt = new Date(
      Number(y),
      Number(mo) - 1,
      Number(d),
      h,
      Number(mi),
      Number(s || 0)
    );
    if (!Number.isNaN(dt.getTime())) return dt;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Parses ZKTeco attlog.dat (tab-separated), ZKTeco ADMS push text,
 * Hikvision/Anviz CSV/Excel exports (including Arabic numerals), or semicolon-separated attendance logs.
 */
export function parseBiometricTextLogs(rawText: string, maxLines = 10000): {
  punches: ParsedPunchInput[];
  skippedLines: number;
} {
  const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, maxLines);
  const punches: ParsedPunchInput[] = [];
  let skippedLines = 0;

  for (const rawLine of lines) {
    const line = normalizeBiometricDigits(rawLine).trim();
    if (!line || line.startsWith('#')) continue;

    // Skip obvious CSV/Excel header rows
    if (
      /^(pin|user|userid|biometric|emp|id|enroll|الرقم|رقم|الموظف|الكود|كود)/i.test(line) &&
      !/\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(line)
    ) {
      continue;
    }

    // Split by tab first (ZKTeco attlog.dat & ADMS), else comma or semicolon
    let parts: string[];
    if (line.includes('\t')) {
      parts = line.split('\t').map((p) => p.trim());
    } else if (line.includes(',')) {
      parts = line.split(',').map((p) => p.trim().replace(/^"|"$/g, ''));
    } else if (line.includes(';')) {
      parts = line.split(';').map((p) => p.trim().replace(/^"|"$/g, ''));
    } else {
      // Whitespace-separated: PIN YYYY-MM-DD HH:MM:SS [status] [verify]
      const wsMatch = line.match(
        /^(\S+)\s+((?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM|ص|م|صباحاً|صباحا|مساءً|مساءا))?)(?:\s+(\S+))?(?:\s+(\S+))?/i
      );
      if (wsMatch) {
        parts = [wsMatch[1], wsMatch[2], wsMatch[3] || '', wsMatch[4] || ''];
      } else {
        skippedLines += 1;
        continue;
      }
    }

    if (parts.length < 2) {
      skippedLines += 1;
      continue;
    }

    const biometricUserId = normalizeBiometricDigits(parts[0])
      .replace(/^0+(?=\d)/, '')
      .trim()
      .slice(0, 40);
    if (!biometricUserId || !/^[A-Za-z0-9_-]+$/.test(biometricUserId)) {
      skippedLines += 1;
      continue;
    }

    // Handle either single timestamp column OR separate date + time columns
    let dt = parseFlexibleTimestamp(parts[1]);
    let statusIdx = 2;
    let verifyIdx = 3;

    if (!dt && parts.length >= 3) {
      dt = parseFlexibleTimestamp(`${parts[1]} ${parts[2]}`);
      statusIdx = 3;
      verifyIdx = 4;
    }

    if (!dt) {
      skippedLines += 1;
      continue;
    }

    // In ZKTeco attlog.dat: col[0]=PIN, col[1]=DateTime, col[2]=VerifyOrStatus, col[3]=InOut
    // In ZKTeco ADMS: PIN \t DateTime \t Status(0=in,1=out) \t Verify(1=fp,15=face,4=card)
    const statusRaw = parts[statusIdx];
    const verifyRaw = parts[verifyIdx];

    punches.push({
      biometricUserId,
      punchedAt: dt,
      punchDate: formatWorkDateLocal(dt),
      punchType: mapZkPunchStatus(statusRaw),
      verifyMode: mapZkVerifyCode(verifyRaw || statusRaw),
      rawLine: line.slice(0, 200),
    });
  }

  return { punches, skippedLines };
}

function buildDedupeKey(biometricUserId: string, punchedAt: Date): string {
  // Minute-level deduplication per biometric PIN prevents duplicate double-taps & re-uploads
  const y = punchedAt.getFullYear();
  const m = String(punchedAt.getMonth() + 1).padStart(2, '0');
  const d = String(punchedAt.getDate()).padStart(2, '0');
  const h = String(punchedAt.getHours()).padStart(2, '0');
  const mi = String(punchedAt.getMinutes()).padStart(2, '0');
  return `${biometricUserId.toLowerCase()}|${y}-${m}-${d}T${h}:${mi}`;
}

const JS_DAY_TO_KEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function parseTimeToMinutes(hhmm: string | null | undefined, fallbackMin: number): number {
  if (!hhmm) return fallbackMin;
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMin;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Recomputes daily hr_attendance_records for a given employeeId + workDate
 * from all stored biometric_punch_logs on that day.
 */
export async function recomputeAttendanceForEmployeeDate(
  employeeId: string,
  workDate: string,
  defaultShiftStart = '09:00',
  defaultShiftDurationMin = 480
) {
  const dayPunches = await db
    .select()
    .from(biometricPunchLogs)
    .where(
      and(
        eq(biometricPunchLogs.employeeId, employeeId),
        eq(biometricPunchLogs.punchDate, workDate)
      )
    )
    .orderBy(asc(biometricPunchLogs.punchedAt));

  if (dayPunches.length === 0) return;

  // Determine scheduled shift start/end for that weekday if configured
  const [y, mo, d] = workDate.split('-').map(Number);
  const weekdayKey = JS_DAY_TO_KEY[new Date(y, mo - 1, d).getDay()] || 'sun';

  const shiftRows = await db
    .select({
      startTime: hrDepartmentSchedules.startTime,
      endTime: hrDepartmentSchedules.endTime,
      shiftType: hrDepartmentSchedules.shiftType,
    })
    .from(hrDepartmentSchedules)
    .where(
      and(
        eq(hrDepartmentSchedules.staffId, employeeId),
        eq(hrDepartmentSchedules.day, weekdayKey)
      )
    )
    .limit(1);

  const shift = shiftRows[0];
  const expectedStartMin =
    shift && shift.shiftType !== 'off'
      ? parseTimeToMinutes(shift.startTime, parseTimeToMinutes(defaultShiftStart, 540))
      : parseTimeToMinutes(defaultShiftStart, 540);
  const expectedEndMin =
    shift && shift.shiftType !== 'off' && shift.endTime
      ? parseTimeToMinutes(shift.endTime, expectedStartMin + defaultShiftDurationMin)
      : expectedStartMin + defaultShiftDurationMin;
  const expectedDuration = Math.max(60, expectedEndMin - expectedStartMin);

  const firstPunch = dayPunches[0];
  const lastPunch = dayPunches[dayPunches.length - 1];

  const checkInAt = firstPunch.punchedAt;
  let checkOutAt: Date | null = null;

  // Consider last punch a checkout if at least 5 minutes after check-in OR explicitly marked CHECK_OUT
  const diffMs = lastPunch.punchedAt.getTime() - checkInAt.getTime();
  if (dayPunches.length > 1 && (diffMs >= 5 * 60 * 1000 || lastPunch.punchType === 'CHECK_OUT')) {
    checkOutAt = lastPunch.punchedAt;
  }

  const checkInMin = checkInAt.getHours() * 60 + checkInAt.getMinutes();
  // 10-minute grace period before counting as late
  const lateMinutes = checkInMin > expectedStartMin + 10 ? checkInMin - expectedStartMin : 0;

  const workedMinutes = checkOutAt
    ? Math.max(0, Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60000))
    : 0;
  const overtimeMinutes =
    checkOutAt && workedMinutes > expectedDuration + 15
      ? workedMinutes - expectedDuration
      : 0;

  const status = lateMinutes > 0 ? 'LATE' : checkOutAt ? 'PRESENT' : 'PRESENT';
  const latestDeviceName = lastPunch.deviceName || firstPunch.deviceName || 'جهاز البصمة';
  const recordSource =
    lastPunch.source === 'GEO_LOCATION' || firstPunch.source === 'GEO_LOCATION'
      ? 'GPS'
      : 'BIOMETRIC';

  const existing = await db
    .select({ id: hrAttendanceRecords.id })
    .from(hrAttendanceRecords)
    .where(
      and(
        eq(hrAttendanceRecords.employeeId, employeeId),
        eq(hrAttendanceRecords.workDate, workDate)
      )
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(hrAttendanceRecords)
      .set({
        checkInAt,
        checkOutAt,
        workedMinutes,
        lateMinutes,
        overtimeMinutes,
        status,
        source: recordSource,
        deviceName: latestDeviceName,
        updatedAt: new Date(),
      })
      .where(eq(hrAttendanceRecords.id, existing[0].id));
  } else {
    await db.insert(hrAttendanceRecords).values({
      employeeId,
      workDate,
      checkInAt,
      checkOutAt,
      workedMinutes,
      lateMinutes,
      overtimeMinutes,
      status,
      source: recordSource,
      deviceName: latestDeviceName,
    });
  }
}

export async function ingestBiometricPunches(params: {
  punches: ParsedPunchInput[];
  deviceId?: string | null;
  deviceName?: string | null;
  source: BiometricSource;
}) {
  const { punches, deviceId = null, deviceName = null, source } = params;
  if (punches.length === 0) {
    return {
      totalParsed: 0,
      insertedCount: 0,
      duplicateCount: 0,
      matchedCount: 0,
      unmatchedPins: [] as string[],
      affectedAttendanceDays: 0,
    };
  }

  // Load employee biometric ID map
  const allUsers = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      biometricId: users.biometricId,
    })
    .from(users);

  const pinToUser = new Map<string, { id: string; fullName: string }>();
  for (const u of allUsers) {
    if (u.biometricId && u.biometricId.trim()) {
      const cleanPin = u.biometricId.trim().replace(/^0+(?=\d)/, '').toLowerCase();
      pinToUser.set(cleanPin, { id: u.id, fullName: u.fullName });
    }
  }

  let insertedCount = 0;
  let duplicateCount = 0;
  let matchedCount = 0;
  const unmatchedSet = new Set<string>();
  const affectedPairs = new Set<string>();

  // Prepare rows with dedupe keys
  const dedupeMap = new Map<string, ParsedPunchInput>();
  for (const p of punches) {
    const key = buildDedupeKey(p.biometricUserId, p.punchedAt);
    if (!dedupeMap.has(key)) {
      dedupeMap.set(key, p);
    } else {
      duplicateCount += 1;
    }
  }

  const keys = Array.from(dedupeMap.keys());
  const existingKeys = new Set<string>();

  // Query existing keys in batches of 500
  for (let i = 0; i < keys.length; i += 500) {
    const slice = keys.slice(i, i + 500);
    const found = await db
      .select({ dedupeKey: biometricPunchLogs.dedupeKey })
      .from(biometricPunchLogs)
      .where(inArray(biometricPunchLogs.dedupeKey, slice));
    for (const row of found) existingKeys.add(row.dedupeKey);
  }

  const rowsToInsert: (typeof biometricPunchLogs.$inferInsert)[] = [];

  for (const [dedupeKey, p] of dedupeMap.entries()) {
    const cleanPin = p.biometricUserId.trim().replace(/^0+(?=\d)/, '').toLowerCase();
    const matchedUser = pinToUser.get(cleanPin);

    if (matchedUser) {
      matchedCount += 1;
    } else {
      unmatchedSet.add(p.biometricUserId);
    }

    if (existingKeys.has(dedupeKey)) {
      duplicateCount += 1;
      continue;
    }

    rowsToInsert.push({
      deviceId,
      deviceName,
      employeeId: matchedUser ? matchedUser.id : null,
      biometricUserId: p.biometricUserId,
      punchedAt: p.punchedAt,
      punchDate: p.punchDate,
      punchType: p.punchType,
      verifyMode: p.verifyMode,
      source,
      dedupeKey,
      rawPayload: p.rawLine || null,
    });

    if (matchedUser) {
      affectedPairs.add(`${matchedUser.id}|${p.punchDate}`);
    }
  }

  if (rowsToInsert.length > 0) {
    for (let i = 0; i < rowsToInsert.length; i += 250) {
      await db
        .insert(biometricPunchLogs)
        .values(rowsToInsert.slice(i, i + 250))
        .onConflictDoNothing();
    }
    insertedCount = rowsToInsert.length;
  }

  // Recompute daily attendance for every affected (employeeId, workDate)
  for (const pair of affectedPairs) {
    const [employeeId, workDate] = pair.split('|');
    await recomputeAttendanceForEmployeeDate(employeeId, workDate);
  }

  return {
    totalParsed: punches.length,
    insertedCount,
    duplicateCount,
    matchedCount,
    unmatchedPins: Array.from(unmatchedSet),
    affectedAttendanceDays: affectedPairs.size,
  };
}

/**
 * Generates a lightweight, zero-dependency-setup Node.js Local Sync Agent script
 * for LAN-only fingerprint devices (ZKTeco TCP/4370 or CSV folder watcher).
 */
export function buildLocalSyncAgentScript(params: {
  pushUrl: string;
  serialNumber: string;
  apiToken: string;
  ipAddress: string;
  port: number;
  deviceName: string;
}): string {
  const safeName = params.deviceName.replace(/[`$\\]/g, '');
  const safeSn = params.serialNumber.replace(/[`$\\]/g, '');
  const safeIp = (params.ipAddress || '192.168.1.201').replace(/[`$\\]/g, '');
  const safePort = Number(params.port) || 4370;

  return `#!/usr/bin/env node
/**
 * Medical Center ERP — Biometric Local Sync Agent
 * Device: ${safeName} (SN: ${safeSn})
 *
 * Usage on reception PC (Node.js 18+):
 *   1) For ZKTeco LAN direct pull:
 *        npm install node-zklib
 *        node biometric-sync-agent.mjs
 *   2) Or push an exported attlog.dat / CSV file directly:
 *        node biometric-sync-agent.mjs ./attlog.dat
 */
import fs from 'node:fs';

const CONFIG = {
  pushUrl: ${JSON.stringify(params.pushUrl)},
  serialNumber: ${JSON.stringify(safeSn)},
  apiToken: ${JSON.stringify(params.apiToken)},
  deviceIp: ${JSON.stringify(safeIp)},
  devicePort: ${safePort},
  intervalSeconds: 180,
};

async function pushToCloud(payload, contentType = 'application/json') {
  const res = await fetch(CONFIG.pushUrl, {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      'X-Biometric-Token': CONFIG.apiToken,
      'X-Biometric-SN': CONFIG.serialNumber,
    },
    body: contentType === 'application/json' ? JSON.stringify(payload) : payload,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(\`Cloud push failed (\${res.status}): \${text}\`);
  }
  console.log('[Biometric Sync] OK:', text);
}

async function syncFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  await pushToCloud(raw, 'text/plain; charset=utf-8');
}

async function syncLanZkDevice() {
  let ZKLib;
  try {
    const mod = await import('node-zklib');
    ZKLib = mod.default || mod;
  } catch {
    console.error('Install "node-zklib" first (npm install node-zklib) or pass an attlog.dat file path.');
    process.exit(1);
  }

  const zk = new ZKLib(CONFIG.deviceIp, CONFIG.devicePort, 10000, 4000);
  try {
    await zk.createSocket();
    const logs = await zk.getAttendances();
    const rows = Array.isArray(logs?.data) ? logs.data : [];
    const punches = rows.map((r) => ({
      biometricUserId: String(r.deviceUserId ?? r.userSn ?? ''),
      timestamp: new Date(r.recordTime).toISOString(),
      verifyMode: 'FINGERPRINT',
      punchType: 'AUTO',
    })).filter((p) => p.biometricUserId);

    if (punches.length > 0) {
      await pushToCloud({ serialNumber: CONFIG.serialNumber, punches });
    } else {
      console.log('[Biometric Sync] No attendance records returned.');
    }
  } finally {
    try { await zk.disconnect(); } catch {}
  }
}

const fileArg = process.argv[2];
if (fileArg) {
  syncFile(fileArg).catch((err) => {
    console.error('[Biometric Sync] Error:', err.message);
    process.exit(1);
  });
} else {
  console.log(\`[Biometric Sync] Polling \${CONFIG.deviceIp}:\${CONFIG.devicePort} every \${CONFIG.intervalSeconds}s...\`);
  const run = () => syncLanZkDevice().catch((err) => console.error('[Biometric Sync] Error:', err.message));
  run();
  setInterval(run, CONFIG.intervalSeconds * 1000);
}
`;
}
