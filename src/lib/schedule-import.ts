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

function toAsciiDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

export function parseArabicTimeTo24h(raw: string): string | null {
  if (!raw) return null;
  const cleaned = toAsciiDigits(String(raw)).trim();
  if (!cleaned) return null;

  // Excel fractional day number (e.g., 0.375 => 09:00, 0.583333 => 14:00)
  if (/^0?\.\d+$/.test(cleaned)) {
    const frac = Number(cleaned);
    if (Number.isFinite(frac) && frac >= 0 && frac < 1) {
      const totalMins = Math.round(frac * 24 * 60);
      const hh = Math.floor(totalMins / 60) % 24;
      const mm = totalMins % 60;
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  const lower = cleaned.toLowerCase();
  const isAm =
    /(?:^|\s|:)(?:ص|صباحا|صباحاً|am)(?:$|\s|\.)/i.test(lower) ||
    lower.endsWith('ص') ||
    lower.startsWith('ص:') ||
    lower.includes(':ص') ||
    lower.endsWith('am');
  const isNoon =
    /(?:^|\s|:)(?:ظ|ظهرا|ظهراً)(?:$|\s|\.)/i.test(lower) ||
    lower.endsWith('ظ') ||
    lower.includes('ظ');
  const isPm =
    /(?:^|\s|:)(?:م|مساء|مساءا|مساءً|pm)(?:$|\s|\.)/i.test(lower) ||
    lower.endsWith('م') ||
    lower.includes(':م') ||
    lower.endsWith('pm');

  const m = cleaned.match(/(\d{1,2})(?:\s*[:.]\s*(\d{1,2}))?/);
  if (!m) return null;

  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(min) || min < 0 || min > 59) {
    return null;
  }

  if (isAm) {
    if (h === 12) h = 0;
    else if (h > 12) return null;
  } else if (isPm || isNoon) {
    if (h >= 1 && h <= 11) h += 12;
    else if (h > 23) return null;
  } else {
    if (h < 0 || h > 23) return null;
  }

  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function detectDayOfWeek(raw: string): number | null {
  const norm = normalizeArabicEntityName(raw);
  if (!norm) return null;
  if (norm.includes('سبت') || norm === 'sat' || norm.includes('saturday'))
    return 6;
  if (norm.includes('احد') || norm === 'sun' || norm.includes('sunday'))
    return 0;
  if (norm.includes('اثنين') || norm === 'mon' || norm.includes('monday'))
    return 1;
  if (norm.includes('ثلاثاء') || norm === 'tue' || norm.includes('tuesday'))
    return 2;
  if (norm.includes('اربعاء') || norm === 'wed' || norm.includes('wednesday'))
    return 3;
  if (norm.includes('خميس') || norm === 'thu' || norm.includes('thursday'))
    return 4;
  if (norm.includes('جمعه') || norm === 'fri' || norm.includes('friday'))
    return 5;
  return null;
}

export interface RawExtractedDoctorRecord {
  doctorName: string;
  specialtyName: string;
  status: ExtractedDoctorStatus;
  statusNote: string;
  shifts: ParsedScheduleShift[];
}

function parseTimeRangeCell(
  cell: string
): { startTime: string; endTime: string } | null {
  const parts = cell.split(/\s*(?:-|–|—|إلى|الى|to)\s*/i).filter(Boolean);
  if (parts.length < 2) return null;
  const startTime = parseArabicTimeTo24h(parts[0]);
  const endTime = parseArabicTimeTo24h(parts[1]);
  if (!startTime || !endTime || startTime === endTime) return null;
  return { startTime, endTime };
}

/**
 * Deterministically parses a clinic schedule grid (Excel/CSV) without needing any AI key.
 * Supports:
 *  1) Clinic weekly matrix: Specialty | Doctor | Sat(From,To) | Sun(From,To) ... Fri(From,To)
 *  2) Single-column-per-day matrix: Specialty | Doctor | Sat ("9:00 ص - 2:00 م") | ...
 *  3) Row-per-shift table: Doctor | Specialty | Day | From | To
 */
export function parseScheduleGridDeterministic(
  grid: string[][]
): RawExtractedDoctorRecord[] {
  const cleanGrid = grid
    .map((row) => row.map((c) => String(c ?? '').trim()))
    .filter((row) => row.some((c) => c.length > 0));
  if (cleanGrid.length < 2) return [];

  // 1) Try Matrix layout: find header row containing >= 3 day names
  let headerRowIdx = -1;
  let dayCols: { day: number; col: number; label: string }[] = [];

  for (let r = 0; r < Math.min(6, cleanGrid.length); r++) {
    const found: { day: number; col: number; label: string }[] = [];
    const row = cleanGrid[r];
    for (let c = 0; c < row.length; c++) {
      const d = detectDayOfWeek(row[c]);
      if (d !== null) {
        found.push({ day: d, col: c, label: row[c] });
      }
    }
    const distinctDays = new Set(found.map((f) => f.day));
    if (distinctDays.size >= 3) {
      headerRowIdx = r;
      dayCols = found;
      break;
    }
  }

  if (headerRowIdx >= 0) {
    const headerRow = cleanGrid[headerRowIdx];
    const nextRow = cleanGrid[headerRowIdx + 1] || [];

    // Check if nextRow is a sub-header row ("من" / "الى")
    const hasSubHeader = nextRow.some((cell) => {
      const n = normalizeArabicEntityName(cell);
      return n === 'من' || n === 'الي' || n === 'from' || n === 'to';
    });

    // Build day -> { startCol, endCol } or { singleCol }
    interface DayColumnBinding {
      day: number;
      startCol: number;
      endCol: number | null;
    }

    const bindings: DayColumnBinding[] = [];

    // Case A: Single header row with explicit "السبت - من" and "السبت - إلى" columns
    const byDay = new Map<number, { col: number; label: string }[]>();
    for (const item of dayCols) {
      const arr = byDay.get(item.day) || [];
      arr.push({ col: item.col, label: item.label });
      byDay.set(item.day, arr);
    }

    for (const [day, cols] of byDay.entries()) {
      if (cols.length >= 2) {
        const fromItem = cols.find((x) => {
          const n = normalizeArabicEntityName(x.label);
          return n.includes('من') || n.includes('from') || n.includes('بداي');
        });
        const toItem = cols.find((x) => {
          const n = normalizeArabicEntityName(x.label);
          return n.includes('الي') || n.includes('to') || n.includes('نهاي');
        });
        bindings.push({
          day,
          startCol: fromItem ? fromItem.col : cols[0].col,
          endCol: toItem ? toItem.col : cols[1].col,
        });
      } else {
        const col = cols[0].col;
        if (hasSubHeader) {
          // Determine paired column (either col+1 or col-1)
          const curSub = normalizeArabicEntityName(nextRow[col] || '');
          const rightSub = normalizeArabicEntityName(nextRow[col + 1] || '');
          const leftSub = normalizeArabicEntityName(nextRow[col - 1] || '');

          if (
            (curSub === 'من' || curSub === 'from') &&
            (rightSub === 'الي' || rightSub === 'to')
          ) {
            bindings.push({ day, startCol: col, endCol: col + 1 });
          } else if (
            (curSub === 'الي' || curSub === 'to') &&
            (rightSub === 'من' || rightSub === 'from')
          ) {
            bindings.push({ day, startCol: col + 1, endCol: col });
          } else if (
            (curSub === 'من' || curSub === 'from') &&
            (leftSub === 'الي' || leftSub === 'to')
          ) {
            bindings.push({ day, startCol: col, endCol: col - 1 });
          } else if (
            (curSub === 'الي' || curSub === 'to') &&
            (leftSub === 'من' || leftSub === 'from')
          ) {
            bindings.push({ day, startCol: col - 1, endCol: col });
          } else {
            bindings.push({ day, startCol: col, endCol: col + 1 });
          }
        } else {
          bindings.push({ day, startCol: col, endCol: null });
        }
      }
    }

    const usedDayCols = new Set<number>();
    for (const b of bindings) {
      usedDayCols.add(b.startCol);
      if (b.endCol !== null) usedDayCols.add(b.endCol);
    }

    // Detect Doctor & Specialty columns (outside day columns)
    const maxCols = Math.max(...cleanGrid.map((r) => r.length));
    let doctorCol = -1;
    let specialtyCol = -1;

    for (let c = 0; c < maxCols; c++) {
      if (usedDayCols.has(c)) continue;
      const hText = normalizeArabicEntityName(
        `${headerRow[c] || ''} ${hasSubHeader ? nextRow[c] || '' : ''}`
      );
      if (
        doctorCol === -1 &&
        (hText.includes('طبيب') ||
          hText.includes('دكتور') ||
          hText.includes('اسم') ||
          hText.includes('doctor'))
      ) {
        doctorCol = c;
      } else if (
        specialtyCol === -1 &&
        (hText.includes('تخصص') ||
          hText.includes('عياد') ||
          hText.includes('قسم') ||
          hText.includes('specialty'))
      ) {
        specialtyCol = c;
      }
    }

    const nonDayCols: number[] = [];
    for (let c = 0; c < maxCols; c++) {
      if (!usedDayCols.has(c)) nonDayCols.push(c);
    }
    if (doctorCol === -1 && nonDayCols.length > 0) {
      // Pick non-day col with most non-empty rows as doctorCol
      const dataStart = headerRowIdx + (hasSubHeader ? 2 : 1);
      let bestCol = nonDayCols[0];
      let bestCount = -1;
      for (const c of nonDayCols) {
        if (c === specialtyCol) continue;
        let cnt = 0;
        for (let r = dataStart; r < cleanGrid.length; r++) {
          if (cleanGrid[r][c]) cnt++;
        }
        if (cnt > bestCount) {
          bestCount = cnt;
          bestCol = c;
        }
      }
      doctorCol = bestCol;
    }
    if (specialtyCol === -1) {
      const candidate = nonDayCols.find((c) => c !== doctorCol);
      if (candidate !== undefined) specialtyCol = candidate;
    }

    if (doctorCol === -1) return [];

    const dataStartRow = headerRowIdx + (hasSubHeader ? 2 : 1);
    const results: RawExtractedDoctorRecord[] = [];
    let currentSpecialty = '';

    for (let r = dataStartRow; r < cleanGrid.length; r++) {
      const row = cleanGrid[r];
      const specVal = specialtyCol >= 0 ? (row[specialtyCol] || '').trim() : '';
      if (specVal) currentSpecialty = specVal;

      const doctorName = (row[doctorCol] || '').trim();
      if (!doctorName) continue;

      const rowTextLower = row.join(' ').toLowerCase();
      const isOnCall =
        rowTextLower.includes('on call') ||
        rowTextLower.includes('on-call') ||
        rowTextLower.includes('تحت الطلب');
      const isLeave =
        rowTextLower.includes('اجازة') ||
        rowTextLower.includes('إجازة') ||
        rowTextLower.includes('اجازه') ||
        rowTextLower.includes('إجازه');

      const shifts: ParsedScheduleShift[] = [];
      for (const b of bindings) {
        if (b.endCol !== null) {
          const sCell = row[b.startCol] || '';
          const eCell = row[b.endCol] || '';
          const startTime = parseArabicTimeTo24h(sCell);
          const endTime = parseArabicTimeTo24h(eCell);
          if (startTime && endTime && startTime !== endTime) {
            shifts.push({ dayOfWeek: b.day, startTime, endTime });
          }
        } else {
          const range = parseTimeRangeCell(row[b.startCol] || '');
          if (range) {
            shifts.push({
              dayOfWeek: b.day,
              startTime: range.startTime,
              endTime: range.endTime,
            });
          }
        }
      }

      const status: ExtractedDoctorStatus =
        shifts.length > 0
          ? 'active'
          : isOnCall
            ? 'on_call'
            : isLeave
              ? 'leave'
              : 'active';

      results.push({
        doctorName,
        specialtyName: currentSpecialty || 'غير محدد',
        status,
        statusNote:
          status === 'on_call'
            ? 'تحت الطلب (On Call)'
            : status === 'leave'
              ? 'إجازة'
              : '',
        shifts: sanitizeExtractedShifts(shifts),
      });
    }

    return results;
  }

  // 2) Try Row-Per-Shift layout: Doctor | Specialty | Day | From | To
  const firstRow = cleanGrid[0];
  let docIdx = -1;
  let specIdx = -1;
  let dayIdx = -1;
  let startIdx = -1;
  let endIdx = -1;

  for (let c = 0; c < firstRow.length; c++) {
    const h = normalizeArabicEntityName(firstRow[c]);
    if (docIdx === -1 && (h.includes('طبيب') || h.includes('doctor') || h.includes('اسم'))) {
      docIdx = c;
    } else if (specIdx === -1 && (h.includes('تخصص') || h.includes('عياد') || h.includes('specialty'))) {
      specIdx = c;
    } else if (dayIdx === -1 && (h.includes('يوم') || h.includes('day'))) {
      dayIdx = c;
    } else if (startIdx === -1 && (h === 'من' || h.includes('بداي') || h.includes('start') || h.includes('from'))) {
      startIdx = c;
    } else if (endIdx === -1 && (h === 'الي' || h.includes('نهاي') || h.includes('end') || h.includes('to'))) {
      endIdx = c;
    }
  }

  if (docIdx >= 0 && dayIdx >= 0 && startIdx >= 0 && endIdx >= 0) {
    const grouped = new Map<string, RawExtractedDoctorRecord>();
    for (let r = 1; r < cleanGrid.length; r++) {
      const row = cleanGrid[r];
      const doctorName = (row[docIdx] || '').trim();
      if (!doctorName) continue;
      const specialtyName = specIdx >= 0 ? (row[specIdx] || '').trim() : '';
      const day = detectDayOfWeek(row[dayIdx] || '');
      const startTime = parseArabicTimeTo24h(row[startIdx] || '');
      const endTime = parseArabicTimeTo24h(row[endIdx] || '');

      const key = normalizeArabicEntityName(doctorName) || doctorName;
      let rec = grouped.get(key);
      if (!rec) {
        rec = {
          doctorName,
          specialtyName: specialtyName || 'غير محدد',
          status: 'active',
          statusNote: '',
          shifts: [],
        };
        grouped.set(key, rec);
      }
      if (specialtyName && rec.specialtyName === 'غير محدد') {
        rec.specialtyName = specialtyName;
      }
      if (day !== null && startTime && endTime && startTime !== endTime) {
        rec.shifts.push({ dayOfWeek: day, startTime, endTime });
      }
    }

    return Array.from(grouped.values()).map((rec) => ({
      ...rec,
      shifts: sanitizeExtractedShifts(rec.shifts),
    }));
  }

  return [];
}

export function buildDoctorScheduleTemplateCsv(): string {
  const headers = [
    'التخصص',
    'الطبيب',
    'السبت - من',
    'السبت - إلى',
    'الأحد - من',
    'الأحد - إلى',
    'الإثنين - من',
    'الإثنين - إلى',
    'الثلاثاء - من',
    'الثلاثاء - إلى',
    'الأربعاء - من',
    'الأربعاء - إلى',
    'الخميس - من',
    'الخميس - إلى',
    'الجمعة - من',
    'الجمعة - إلى',
  ];
  const sample1 = [
    'طب الاسنان',
    'محمد فرج',
    '2:00 م',
    '10:00 م',
    '2:00 م',
    '10:00 م',
    '',
    '',
    '12:00 م',
    '10:00 م',
    '',
    '',
    '12:00 م',
    '10:00 م',
    '',
    '',
  ];
  const sample2 = [
    'الجلدية',
    'خالد حمدى',
    '10:00 ص',
    '5:00 م',
    '',
    '',
    '',
    '',
    '',
    '',
    '5:00 م',
    '9:00 م',
    '5:00 م',
    '9:00 م',
    '',
    '',
  ];
  const lines = [headers, sample1, sample2].map((row) =>
    row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
  );
  return `\uFEFF${lines.join('\r\n')}`;
}

export function parseCsvToMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  // Detect delimiter from first non-empty line
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter =
    tabCount > commaCount && tabCount >= semiCount
      ? '\t'
      : semiCount > commaCount
        ? ';'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}


