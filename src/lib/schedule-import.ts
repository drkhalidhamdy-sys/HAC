import { SCHEDULE_TIME_RE } from '@/lib/doctor-schedule';

export interface ParsedScheduleShift {
  dayOfWeek: number; // 0=Sun..6=Sat
  startTime: string; // HH:MM (24h)
  endTime: string;   // HH:MM (24h)
  notes?: string;
}

export type ExtractedDoctorStatus = 'active' | 'on_call' | 'leave';

export interface ExtractedDoctorScheduleRow {
  tempId: string;
  doctorName: string;
  specialtyName: string;
  status: ExtractedDoctorStatus;
  statusNote: string;
  shifts: ParsedScheduleShift[];
  // Matching against live database
  matchedDoctorId: string | null;
  matchedDoctorName: string | null;
  matchConfidence: 'exact' | 'similar' | 'none';
  matchedSpecialtyId: string | null;
  matchedSpecialtyName: string | null;
  existingShiftsCount: number;
  // User editable decision
  action: 'update' | 'create' | 'skip';
}

export interface DbDoctorOption {
  id: string;
  fullName: string;
  specialtyId: string;
  specialtyName: string;
  isActive: boolean;
  existingShiftsCount: number;
}

export interface DbSpecialtyOption {
  id: string;
  name: string;
  isDental: boolean;
}

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * Normalizes Arabic doctor/specialty names for robust matching regardless of
 * hamza, yaa/alef-maqsura, taa-marbuta, or leading "د." prefixes.
 */
export function normalizeArabicEntityName(raw: string): string {
  if (!raw) return '';
  let s = raw
    .trim()
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[()\[\].,/\\\-_:;،؛]/g, ' ');

  // Remove common Arabic & English doctor prefixes
  s = s.replace(
    /^(ا\s*د|أ\s*د|دكتور|دكتوره|د|dr|prof|طب|عياده|قسم)\s+/g,
    ''
  );
  s = s.replace(/^(د|dr)\s+/g, '');

  // Normalize definite article "ال" at start of tokens for specialty/name comparisons
  return s.replace(/\s+/g, ' ').trim();
}

function stripLeadingAl(s: string): string {
  return s
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w))
    .join(' ');
}

export function matchDoctorInDatabase(
  rawName: string,
  dbDoctors: DbDoctorOption[]
): {
  doctor: DbDoctorOption | null;
  confidence: 'exact' | 'similar' | 'none';
} {
  const norm = normalizeArabicEntityName(rawName);
  if (!norm) return { doctor: null, confidence: 'none' };
  const normNoAl = stripLeadingAl(norm);

  // 1. Exact normalized match
  for (const doc of dbDoctors) {
    const docNorm = normalizeArabicEntityName(doc.fullName);
    if (docNorm === norm || stripLeadingAl(docNorm) === normNoAl) {
      return { doctor: doc, confidence: 'exact' };
    }
  }

  // 2. Token containment / high overlap (handles 2-part vs 3-part names)
  const targetTokens = normNoAl.split(' ').filter((t) => t.length >= 2);
  if (targetTokens.length >= 2) {
    let bestDoc: DbDoctorOption | null = null;
    let bestScore = 0;

    for (const doc of dbDoctors) {
      const docTokens = stripLeadingAl(normalizeArabicEntityName(doc.fullName))
        .split(' ')
        .filter((t) => t.length >= 2);
      if (docTokens.length === 0) continue;

      let matched = 0;
      for (const t of targetTokens) {
        if (docTokens.some((dt) => dt === t || (t.length >= 4 && dt.startsWith(t)))) {
          matched++;
        }
      }

      const ratio = matched / Math.min(targetTokens.length, docTokens.length);
      if (matched >= 2 && ratio >= 0.85 && ratio > bestScore) {
        bestScore = ratio;
        bestDoc = doc;
      }
    }

    if (bestDoc) {
      return { doctor: bestDoc, confidence: 'similar' };
    }
  }

  return { doctor: null, confidence: 'none' };
}

export function matchSpecialtyInDatabase(
  rawSpecialty: string,
  dbSpecialties: DbSpecialtyOption[]
): DbSpecialtyOption | null {
  const norm = normalizeArabicEntityName(rawSpecialty);
  if (!norm) return null;
  const normNoAl = stripLeadingAl(norm);

  // 1. Exact normalized match
  for (const sp of dbSpecialties) {
    const spNorm = normalizeArabicEntityName(sp.name);
    if (spNorm === norm || stripLeadingAl(spNorm) === normNoAl) {
      return sp;
    }
  }

  // 2. Containment match (e.g. "الاسنان" matches "طب الاسنان", "النسا" matches "النساء والتوليد")
  for (const sp of dbSpecialties) {
    const spNoAl = stripLeadingAl(normalizeArabicEntityName(sp.name));
    if (
      spNoAl.length >= 3 &&
      normNoAl.length >= 3 &&
      (spNoAl.includes(normNoAl) || normNoAl.includes(spNoAl))
    ) {
      return sp;
    }
  }

  return null;
}

export function sanitizeExtractedShifts(raw: unknown): ParsedScheduleShift[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: ParsedScheduleShift[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dayNum = Number(obj.dayOfWeek);
    if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) continue;

    const startTime =
      typeof obj.startTime === 'string' ? obj.startTime.trim() : '';
    const endTime = typeof obj.endTime === 'string' ? obj.endTime.trim() : '';
    if (!SCHEDULE_TIME_RE.test(startTime) || !SCHEDULE_TIME_RE.test(endTime)) {
      continue;
    }
    if (startTime === endTime) continue;

    const key = `${dayNum}|${startTime}|${endTime}`;
    if (seen.has(key)) continue;
    seen.add(key);

    clean.push({
      dayOfWeek: dayNum,
      startTime,
      endTime,
      notes:
        typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 120) : '',
    });
  }

  // Order Saturday (6) -> Friday (5)
  const dayOrder: Record<number, number> = {
    6: 0,
    0: 1,
    1: 2,
    2: 3,
    3: 4,
    4: 5,
    5: 6,
  };
  clean.sort((a, b) => {
    const dDiff = (dayOrder[a.dayOfWeek] ?? 7) - (dayOrder[b.dayOfWeek] ?? 7);
    if (dDiff !== 0) return dDiff;
    return a.startTime.localeCompare(b.startTime);
  });

  return clean;
}

export const SCHEDULE_DAY_LABELS: Record<number, string> = {
  6: 'السبت',
  0: 'الأحد',
  1: 'الإثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
};

export function formatScheduleTime12Ar(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const period = h >= 12 ? 'م' : 'ص';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}
