'use client';

import readXlsxFile from 'read-excel-file/browser';

const MAX_EXCEL_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

export function isExcelFileName(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return lower.endsWith('.xlsx') || lower.endsWith('.xls');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a cell value returned by read-excel-file (where dates are UTC Date objects)
 * into a clean string suitable for CSV / biometric parsers.
 */
export function formatExcelCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const y = value.getUTCFullYear();
    const mo = pad2(value.getUTCMonth() + 1);
    const d = pad2(value.getUTCDate());
    const h = value.getUTCHours();
    const mi = value.getUTCMinutes();
    const s = value.getUTCSeconds();

    // Time-only Excel value (serial < 1 maps to 1899-12-30 or 1899-12-31)
    if (y <= 1900) {
      return `${pad2(h)}:${pad2(mi)}:${pad2(s)}`;
    }
    if (h === 0 && mi === 0 && s === 0) {
      return `${y}-${mo}-${d}`;
    }
    return `${y}-${mo}-${d} ${pad2(h)}:${pad2(mi)}:${pad2(s)}`;
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function isZipHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function isOle2BinaryHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

function parseHtmlTableToGrid(htmlText: string, maxRows: number): string[][] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');
  const trs = Array.from(doc.querySelectorAll('tr')).slice(0, maxRows);
  const rows: string[][] = [];
  for (const tr of trs) {
    const cells = Array.from(tr.querySelectorAll('th, td')).map((el) =>
      (el.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
    );
    if (cells.some((c) => c !== '')) {
      rows.push(cells);
    }
  }
  return rows;
}

function parseDelimitedTextToGrid(text: string, maxRows: number): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, maxRows);
  const rows: string[][] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.includes('\t')) {
      rows.push(trimmed.split('\t').map((c) => c.trim().replace(/^"|"$/g, '')));
    } else if (trimmed.includes(';')) {
      rows.push(trimmed.split(';').map((c) => c.trim().replace(/^"|"$/g, '')));
    } else {
      rows.push(trimmed.split(',').map((c) => c.trim().replace(/^"|"$/g, '')));
    }
  }
  return rows;
}

/**
 * Reads an uploaded Excel (.xlsx or text/HTML .xls) file in the browser
 * and returns a clean 2D string grid from the first non-empty worksheet.
 */
export async function readSpreadsheetToGrid(
  file: File,
  maxRows = 5000
): Promise<{ rows: string[][]; sheetName?: string }> {
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    throw new Error('حجم ملف الإكسيل يتجاوز الحد المسموح (10 ميجابايت)');
  }

  const headSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());

  // True modern Excel .xlsx (ZIP OOXML)
  if (isZipHeader(headSlice) || file.name.toLowerCase().endsWith('.xlsx')) {
    if (isOle2BinaryHeader(headSlice)) {
      throw new Error(
        'هذا الملف بصيغة إكسيل قديمة (Excel 97-2003 .xls). يرجى فتحه في برنامج Excel وحفظه بصيغة Excel Workbook (.xlsx) أو CSV UTF-8 ثم إعادة رفعه.'
      );
    }

    const sheets = await readXlsxFile(file);
    const targetSheet =
      sheets.find((s) => Array.isArray(s.data) && s.data.length > 0) || sheets[0];

    if (!targetSheet || !Array.isArray(targetSheet.data) || targetSheet.data.length === 0) {
      throw new Error('ملف الإكسيل فارغ أو لا يحتوي على صفوف بيانات');
    }

    const rows: string[][] = [];
    for (const rawRow of targetSheet.data) {
      if (rows.length >= maxRows) break;
      const formatted = rawRow.map((cell) => formatExcelCellValue(cell));
      if (formatted.some((c) => c !== '')) {
        rows.push(formatted);
      }
    }

    if (rows.length === 0) {
      throw new Error('لم يتم العثور على بيانات صالحة داخل ورقة الإكسيل');
    }

    return { rows, sheetName: targetSheet.sheet };
  }

  // Legacy binary .xls (OLE2 BIFF8)
  if (isOle2BinaryHeader(headSlice)) {
    throw new Error(
      'ملفات إكسيل القديمة بصيغة (.xls 97-2003) غير مدعومة مباشرة — يرجى فتح الملف في Excel واختيار "حفظ باسم" بصيغة (.xlsx) أو (CSV UTF-8) ثم رفعه هنا.'
    );
  }

  // Many Arabic ERP & ZKTeco apps export HTML tables or TSV saved with .xls extension
  const text = await file.text();
  if (/<table[\s>]|<tr[\s>]|<html[\s>]/i.test(text.slice(0, 4000))) {
    const rows = parseHtmlTableToGrid(text, maxRows);
    if (rows.length === 0) {
      throw new Error('لم يتم العثور على جدول بيانات صالح داخل الملف');
    }
    return { rows };
  }

  const rows = parseDelimitedTextToGrid(text, maxRows);
  if (rows.length === 0) {
    throw new Error('الملف فارغ أو لا يحتوي على صفوف بيانات صالحة');
  }
  return { rows };
}

function escapeCsvCell(val: string): string {
  const safe = val.replace(/\r?\n/g, ' ');
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Converts a 2D spreadsheet grid into RFC-4180 UTF-8 CSV text so it integrates
 * cleanly with the server-side Data Management importer.
 */
export function gridToCsvText(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\n');
}

function normalizeHeaderToken(raw: string): string {
  return normalizeArabicDigits(raw)
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[_\-\s/\\().]+/g, '')
    .trim();
}

/**
 * Converts an Excel attendance sheet into tab-separated biometric log lines
 * (`PIN\tDateTime\tStatus\tVerify`), supporting Arabic headers, Arabic numerals,
 * combined date-time columns, separate date + time columns, and paired check-in/check-out columns.
 */
export function gridToBiometricLogText(rows: string[][]): string {
  if (rows.length === 0) return '';

  const firstRowTokens = rows[0].map(normalizeHeaderToken);

  const findCol = (patterns: RegExp[]): number =>
    firstRowTokens.findIndex((tok) => patterns.some((re) => re.test(tok)));

  const pinCol = findCol([
    /^(pin|userid|biometricid|biometricuserid|empid|empno|enroll|enrollid|acno|badgenumber|id|no)$/,
    /(رقمال?بصم|كودال?بصم|رقمال?موظف|كودال?موظف|الرقمالتعريفي|رقمالجهاز|المعرف|رقمالمستخدم)/,
  ]);
  const dateTimeCol = findCol([
    /^(datetime|timestamp|punchtime|punchedat|time|checktime|logtime)$/,
    /(التاريخوالوقت|وقتالبصمه|تاريخووقت|التوقيت|وقتالحركه)/,
  ]);
  const dateCol = findCol([
    /^(date|workdate|punchdate|day)$/,
    /^(التاريخ|تاريخاليوم|اليوم|تاريخالحضور)$/,
  ]);
  const timeCol = findCol([
    /^(clock|clocktime|punchhour)$/,
    /^(الوقت|الساعه|وقتالبصم)$/,
  ]);
  const checkInCol = findCol([
    /^(checkin|in|clockin|timein|firstin|signin)$/,
    /(الحضور|الدخول|وقتال?حضور|وقتال?دخول|بصمهال?حضور)/,
  ]);
  const checkOutCol = findCol([
    /^(checkout|out|clockout|timeout|lastout|signout)$/,
    /(الانصراف|الخروج|وقتال?انصراف|وقتال?خروج|بصمهال?انصراف)/,
  ]);
  const statusCol = findCol([
    /^(status|state|punchtype|type|inout|direction|cstate)$/,
    /(الحاله|النوع|نوعالحركه|حضوروانصراف)/,
  ]);
  const verifyCol = findCol([
    /^(verify|verifymode|method|mode)$/,
    /(طريقهالتحقق|نوعالبصمه|التحقق)/,
  ]);

  const hasRecognizedHeader =
    pinCol !== -1 &&
    (dateTimeCol !== -1 ||
      (dateCol !== -1 && (timeCol !== -1 || checkInCol !== -1 || checkOutCol !== -1)));

  const outLines: string[] = [];

  if (hasRecognizedHeader) {
    for (let i = 1; i < rows.length; i += 1) {
      const row = rows[i];
      const pin = normalizeArabicDigits(row[pinCol] || '').trim();
      if (!pin) continue;

      const verify = verifyCol !== -1 ? normalizeArabicDigits(row[verifyCol] || '').trim() : '';

      // Case A: Separate Check-In and/or Check-Out columns on the same date row
      if (dateCol !== -1 && (checkInCol !== -1 || checkOutCol !== -1)) {
        const datePart = normalizeArabicDigits(row[dateCol] || '').trim();
        if (!datePart) continue;
        const inVal = checkInCol !== -1 ? normalizeArabicDigits(row[checkInCol] || '').trim() : '';
        const outVal = checkOutCol !== -1 ? normalizeArabicDigits(row[checkOutCol] || '').trim() : '';

        if (inVal) {
          const dtStr = /\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(inVal)
            ? inVal
            : `${datePart} ${inVal}`;
          outLines.push([pin, dtStr, '0', verify || '1'].join('\t'));
        }
        if (outVal) {
          const dtStr = /\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(outVal)
            ? outVal
            : `${datePart} ${outVal}`;
          outLines.push([pin, dtStr, '1', verify || '1'].join('\t'));
        }
        continue;
      }

      // Case B: Combined DateTime OR Date + Time columns
      let dtStr = '';
      if (dateTimeCol !== -1) {
        dtStr = normalizeArabicDigits(row[dateTimeCol] || '').trim();
      }
      if (!dtStr && dateCol !== -1 && timeCol !== -1) {
        const dPart = normalizeArabicDigits(row[dateCol] || '').trim();
        const tPart = normalizeArabicDigits(row[timeCol] || '').trim();
        dtStr = dPart && tPart ? `${dPart} ${tPart}` : dPart || tPart;
      }
      if (!dtStr) continue;

      const status = statusCol !== -1 ? normalizeArabicDigits(row[statusCol] || '').trim() : '';
      outLines.push([pin, dtStr, status, verify].join('\t'));
    }
    return outLines.join('\n');
  }

  // Fallback: preserve sheet columns as tab-separated lines with Arabic digits normalized
  for (const row of rows) {
    const clean = row.map((cell) => normalizeArabicDigits(cell).trim());
    if (clean.some((c) => c !== '')) {
      outLines.push(clean.join('\t'));
    }
  }
  return outLines.join('\n');
}
