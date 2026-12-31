import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { doctors, specialties } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { checkDataManagementPermission } from '@/lib/data-management';
import { sanitizeWorkSchedule, type DoctorShiftSlot } from '@/lib/doctor-schedule';
import { formatGeminiError, getGeminiClient } from '@/lib/gemini';
import { logAudit } from '@/lib/security';
import {
  matchDoctorInDatabase,
  matchSpecialtyInDatabase,
  parseScheduleGridDeterministic,
  sanitizeExtractedShifts,
  type DbDoctorOption,
  type DbSpecialtyOption,
  type ExtractedDoctorScheduleRow,
  type ExtractedDoctorStatus,
} from '@/lib/schedule-import';

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const EXTRACTION_SYSTEM_INSTRUCTION = `You are a precision medical clinic schedule extractor.
Your job is to read an Arabic or English weekly doctors' work schedule table (from PDF, image, or spreadsheet text) and output STRICT JSON listing EVERY doctor row, their medical specialty, status, and exact weekly work shifts.

Critical rules:
1. Extract EVERY single doctor row from the schedule without skipping anyone.
2. Day-of-week integer mapping MUST follow JavaScript Date.getDay():
   - Sunday (الأحد) = 0
   - Monday (الإثنين / الاثنين) = 1
   - Tuesday (الثلاثاء) = 2
   - Wednesday (الأربعاء / الاربعاء) = 3
   - Thursday (الخميس) = 4
   - Friday (الجمعة) = 5
   - Saturday (السبت) = 6
3. Convert ALL times to strict 24-hour "HH:MM" format:
   - "ص" (AM): 9:00 ص -> "09:00", 10:00 ص -> "10:00", 11:00 ص -> "11:00"
   - "ظ" (noon/afternoon): 12 ظ -> "12:00", 1 ظ -> "13:00"
   - "م" (PM): 12:00 م -> "12:00", 1:00 م -> "13:00", 2:00 م -> "14:00", ..., 10:00 م -> "22:00"
4. Notice Arabic RTL table column order carefully: under each day header, "من" (From) is the startTime and "الى/إلى" (To) is the endTime. Verify column alignment meticulously for every single cell.
5. If a doctor's row says "on call" / "تحت الطلب", set status = "on_call", statusNote = "تحت الطلب (On Call)", shifts = [].
6. If a doctor's row says "اجازة" / "إجازة" / "leave", set status = "leave", statusNote = "إجازة", shifts = [].
7. Otherwise set status = "active", statusNote = "".
8. Preserve the doctor's Arabic name and specialty name cleanly as written in the table.`;

const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    doctors: {
      type: 'array',
      description: 'Every doctor row found in the schedule table.',
      items: {
        type: 'object',
        properties: {
          doctorName: {
            type: 'string',
            description: 'Doctor full name as written in the schedule.',
          },
          specialtyName: {
            type: 'string',
            description: 'Medical specialty / clinic department name.',
          },
          status: {
            type: 'string',
            description: 'One of: active, on_call, leave',
          },
          statusNote: {
            type: 'string',
            description: 'Short note if on_call or leave, else empty string.',
          },
          shifts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                dayOfWeek: {
                  type: 'integer',
                  description: '0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat',
                },
                startTime: {
                  type: 'string',
                  description: 'Start time in 24h HH:MM format',
                },
                endTime: {
                  type: 'string',
                  description: 'End time in 24h HH:MM format',
                },
              },
              required: ['dayOfWeek', 'startTime', 'endTime'],
            },
          },
        },
        required: ['doctorName', 'specialtyName', 'status', 'shifts'],
      },
    },
  },
  required: ['doctors'],
};

async function loadDatabaseContext(): Promise<{
  dbDoctors: DbDoctorOption[];
  dbSpecialties: DbSpecialtyOption[];
}> {
  const [specRows, docRows] = await Promise.all([
    db
      .select({
        id: specialties.id,
        name: specialties.name,
        isDental: specialties.isDental,
      })
      .from(specialties)
      .orderBy(asc(specialties.name)),
    db
      .select({
        id: doctors.id,
        fullName: doctors.fullName,
        specialtyId: doctors.specialtyId,
        isActive: doctors.isActive,
        workSchedule: doctors.workSchedule,
      })
      .from(doctors)
      .orderBy(asc(doctors.fullName)),
  ]);

  const specMap = new Map(specRows.map((s) => [s.id, s.name]));

  const dbDoctors: DbDoctorOption[] = docRows.map((d) => ({
    id: d.id,
    fullName: d.fullName,
    specialtyId: d.specialtyId,
    specialtyName: specMap.get(d.specialtyId) || 'غير محدد',
    isActive: d.isActive,
    existingShiftsCount: sanitizeWorkSchedule(d.workSchedule).length,
  }));

  return {
    dbDoctors,
    dbSpecialties: specRows,
  };
}

function normalizeStatus(raw: unknown): ExtractedDoctorStatus {
  if (raw === 'on_call' || raw === 'leave' || raw === 'active') return raw;
  return 'active';
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض أداة استيراد جدول الأطباء' },
      { status: 403 }
    );
  }

  try {
    const { dbDoctors, dbSpecialties } = await loadDatabaseContext();
    return NextResponse.json({
      doctors: dbDoctors,
      specialties: dbSpecialties,
      canImport: checkDataManagementPermission(auth.dbUser, 'import'),
      aiPdfSupported: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  } catch (error) {
    console.error('GET doctor-schedule-import error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات الأطباء والتخصصات الحالية' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'import')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية استيراد جداول الأطباء في قاعدة البيانات' },
      { status: 403 }
    );
  }

  try {
    const contentType = req.headers.get('content-type') || '';

    // ------------------------------------------------------------------------
    // MODE 1: PARSE UPLOADED FILE (PDF / IMAGE via multipart/form-data)
    // ------------------------------------------------------------------------
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'يرجى اختيار ملف PDF أو صورة صالحة للجدول' },
          { status: 400 }
        );
      }

      if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'حجم الملف يجب أن يكون أقل من 12 ميجابايت' },
          { status: 400 }
        );
      }

      const rawMime = (file.type || '').toLowerCase().trim();
      const lowerName = file.name.toLowerCase();
      const resolvedMime =
        rawMime && ALLOWED_MIME_TYPES.has(rawMime)
          ? rawMime === 'image/jpg'
            ? 'image/jpeg'
            : rawMime
          : lowerName.endsWith('.pdf')
            ? 'application/pdf'
            : lowerName.endsWith('.png')
              ? 'image/png'
              : lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
                ? 'image/jpeg'
                : lowerName.endsWith('.webp')
                  ? 'image/webp'
                  : '';

      if (!resolvedMime) {
        return NextResponse.json(
          {
            error:
              'صيغة الملف غير مدعومة. الصيغ المدعومة: PDF، PNG، JPG، WEBP، أو Excel/CSV.',
          },
          { status: 400 }
        );
      }

      if (!process.env.GEMINI_API_KEY?.trim()) {
        return NextResponse.json(
          {
            error:
              'قراءة ملفات PDF والصور تتطلب إضافة GEMINI_API_KEY في ملف إعدادات الخادم (.env). يمكنك حالياً رفع الجدول بصيغة Excel (.xlsx) أو CSV للعمل مباشرة بدون مفتاح ذكاء اصطناعي.',
          },
          { status: 503 }
        );
      }

      const bytes = Buffer.from(await file.arrayBuffer());
      const base64Data = bytes.toString('base64');
      const isPdf = resolvedMime === 'application/pdf';

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
        input: [
          isPdf
            ? {
                type: 'document',
                mime_type: 'application/pdf',
                data: base64Data,
              }
            : {
                type: 'image',
                mime_type: resolvedMime,
                data: base64Data,
              },
          {
            type: 'text',
            text: 'استخرج جدول مواعيد جميع الأطباء والتخصصات بدقة كاملة من هذا الملف بصيغة JSON المطلوبة.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACTION_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '{"doctors":[]}';
      return await buildMatchedParseResponse(rawText);
    }

    // ------------------------------------------------------------------------
    // JSON BODY: EITHER parse_spreadsheet OR commit
    // ------------------------------------------------------------------------
    const body = await req.json();
    const mode = typeof body?.mode === 'string' ? body.mode.trim() : '';

    if (mode === 'parse_grid') {
      const rawGrid = Array.isArray(body?.grid) ? body.grid : [];
      if (rawGrid.length === 0) {
        return NextResponse.json(
          { error: 'ملف الجدول فارغ ولا يحتوي على بيانات' },
          { status: 400 }
        );
      }
      const grid: string[][] = rawGrid
        .slice(0, 1000)
        .filter((r: unknown) => Array.isArray(r))
        .map((r: unknown[]) => r.slice(0, 60).map((c) => String(c ?? '')));

      const deterministic = parseScheduleGridDeterministic(grid);
      if (deterministic.length > 0) {
        return await buildMatchedResponseFromList(deterministic);
      }

      // If table format was non-standard and GEMINI_API_KEY is available, fall back to AI text extraction
      if (process.env.GEMINI_API_KEY?.trim()) {
        const textContent = grid.map((r) => r.join('\t')).join('\n');
        const ai = getGeminiClient();
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
          input: `استخرج جدول مواعيد جميع الأطباء والتخصصات بدقة كاملة من الجدول التالي بصيغة JSON المطلوبة:\n\n${textContent}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EXTRACTION_RESPONSE_SCHEMA,
          },
          store: false,
        });
        const rawText = interaction.output_text?.trim() || '{"doctors":[]}';
        return await buildMatchedParseResponse(rawText);
      }

      return NextResponse.json(
        {
          error:
            'لم يتم التعرف على أعمدة الأيام أو عمود اسم الطبيب داخل ملف Excel/CSV. يرجى تحميل «نموذج جدول Excel/CSV» ومطابقة العناوين ثم إعادة الرفع.',
        },
        { status: 422 }
      );
    }

    if (mode === 'parse_json') {
      const rawList = Array.isArray(body?.doctors) ? body.doctors : [];
      if (rawList.length === 0) {
        return NextResponse.json(
          { error: 'ملف JSON لا يحتوي على قائمة أطباء (doctors)' },
          { status: 400 }
        );
      }
      return await buildMatchedResponseFromList(rawList);
    }

    if (mode === 'parse_text') {
      const textContent =
        typeof body?.textContent === 'string' ? body.textContent.trim() : '';
      if (!textContent || textContent.length > 200_000) {
        return NextResponse.json(
          { error: 'محتوى الجدول المرسل غير صالح أو كبير جداً' },
          { status: 400 }
        );
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: EXTRACTION_SYSTEM_INSTRUCTION,
        input: `استخرج جدول مواعيد جميع الأطباء والتخصصات بدقة كاملة من الجدول التالي بصيغة JSON المطلوبة:\n\n${textContent}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACTION_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '{"doctors":[]}';
      return await buildMatchedParseResponse(rawText);
    }

    if (mode === 'commit') {
      const rawItems = Array.isArray(body?.items) ? body.items : [];
      if (rawItems.length === 0) {
        return NextResponse.json(
          { error: 'لا توجد صفوف محددة للحفظ' },
          { status: 400 }
        );
      }

      const scheduleMode: 'REPLACE' | 'MERGE' =
        body?.scheduleMode === 'MERGE' ? 'MERGE' : 'REPLACE';
      const applyLeaveStatus = Boolean(body?.applyLeaveStatus);

      const { dbDoctors, dbSpecialties } = await loadDatabaseContext();
      const dbDoctorMap = new Map(dbDoctors.map((d) => [d.id, d]));
      const dbSpecById = new Map(dbSpecialties.map((s) => [s.id, s]));
      const createdSpecByName = new Map<string, string>();

      let updatedDoctorsCount = 0;
      let createdDoctorsCount = 0;
      let createdSpecialtiesCount = 0;
      let skippedCount = 0;
      let totalShiftsSaved = 0;

      const ensureSpecialtyId = async (
        preferredId: string | null,
        rawName: string
      ): Promise<string> => {
        if (preferredId && dbSpecById.has(preferredId)) {
          return preferredId;
        }
        const cleanName = rawName.trim() || 'تخصص عام';
        const matched = matchSpecialtyInDatabase(cleanName, dbSpecialties);
        if (matched) return matched.id;

        const key = cleanName.toLowerCase();
        const cachedId = createdSpecByName.get(key);
        if (cachedId) return cachedId;

        const newId = crypto.randomUUID();
        const isDental =
          cleanName.includes('اسنان') || cleanName.includes('أسنان');
        await db.insert(specialties).values({
          id: newId,
          name: cleanName,
          isDental,
          isActive: true,
        });
        createdSpecByName.set(key, newId);
        dbSpecialties.push({ id: newId, name: cleanName, isDental });
        dbSpecById.set(newId, { id: newId, name: cleanName, isDental });
        createdSpecialtiesCount++;
        return newId;
      };

      const toShiftSlots = (
        shifts: ReturnType<typeof sanitizeExtractedShifts>,
        prefix: string
      ): DoctorShiftSlot[] =>
        shifts.map((s, idx) => ({
          id: `${prefix}-${s.dayOfWeek}-${idx}-${Date.now().toString(36)}`,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          roomId: null,
          roomName: '',
          maxPatients: 15,
          notes: s.notes || '',
          isActive: true,
        }));

      for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const action =
          item.action === 'update' ||
          item.action === 'create' ||
          item.action === 'skip'
            ? item.action
            : 'skip';

        if (action === 'skip') {
          skippedCount++;
          continue;
        }

        const doctorName =
          typeof item.doctorName === 'string' ? item.doctorName.trim() : '';
        const specialtyName =
          typeof item.specialtyName === 'string'
            ? item.specialtyName.trim()
            : '';
        const status = normalizeStatus(item.status);
        const cleanShifts = sanitizeExtractedShifts(item.shifts);

        if (action === 'update') {
          const targetId =
            typeof item.matchedDoctorId === 'string'
              ? item.matchedDoctorId.trim()
              : '';
          if (!targetId || !dbDoctorMap.has(targetId)) {
            skippedCount++;
            continue;
          }

          const [existingDoc] = await db
            .select({
              id: doctors.id,
              workSchedule: doctors.workSchedule,
              isActive: doctors.isActive,
            })
            .from(doctors)
            .where(eq(doctors.id, targetId))
            .limit(1);

          if (!existingDoc) {
            skippedCount++;
            continue;
          }

          const newSlots = toShiftSlots(cleanShifts, targetId.slice(0, 6));
          let finalSlots: DoctorShiftSlot[] = newSlots;

          if (scheduleMode === 'MERGE') {
            const existingSlots = sanitizeWorkSchedule(existingDoc.workSchedule);
            const seenKeys = new Set(
              existingSlots.map(
                (sl) => `${sl.dayOfWeek}|${sl.startTime}|${sl.endTime}`
              )
            );
            const merged = [...existingSlots];
            for (const sl of newSlots) {
              const k = `${sl.dayOfWeek}|${sl.startTime}|${sl.endTime}`;
              if (!seenKeys.has(k)) {
                seenKeys.add(k);
                merged.push(sl);
              }
            }
            finalSlots = merged;
          }

          const updatePayload: {
            workSchedule: DoctorShiftSlot[];
            isActive?: boolean;
          } = {
            workSchedule: finalSlots,
          };

          if (applyLeaveStatus && status === 'leave') {
            updatePayload.isActive = false;
          }

          await db
            .update(doctors)
            .set(updatePayload)
            .where(eq(doctors.id, targetId));

          updatedDoctorsCount++;
          totalShiftsSaved += newSlots.length;
        } else if (action === 'create') {
          if (!doctorName) {
            skippedCount++;
            continue;
          }

          const preferredSpecId =
            typeof item.matchedSpecialtyId === 'string' &&
            item.matchedSpecialtyId.trim()
              ? item.matchedSpecialtyId.trim()
              : null;
          const specialtyId = await ensureSpecialtyId(
            preferredSpecId,
            specialtyName
          );
          const newDocId = crypto.randomUUID();
          const slots = toShiftSlots(cleanShifts, newDocId.slice(0, 6));
          const isActive = !(applyLeaveStatus && status === 'leave');

          await db.insert(doctors).values({
            id: newDocId,
            fullName: doctorName,
            phone: '',
            specialtyId,
            isActive,
            workSchedule: slots,
          });

          createdDoctorsCount++;
          totalShiftsSaved += slots.length;
        }
      }

      await logAudit({
        userId: auth.dbUser.id,
        action: 'IMPORT_DOCTOR_SCHEDULE',
        entity: 'doctors',
        entityId: 'bulk-schedule-import',
        newData: {
          scheduleMode,
          updatedDoctorsCount,
          createdDoctorsCount,
          createdSpecialtiesCount,
          skippedCount,
          totalShiftsSaved,
        },
      });

      revalidatePath('/dashboard/doctors/schedule');
      revalidatePath('/dashboard/doctors/list');
      revalidatePath('/dashboard/hr/shifts');
      revalidatePath('/dashboard/specialties');
      revalidatePath('/dashboard/settings/maintenance-tools');

      const refreshed = await loadDatabaseContext();

      return NextResponse.json({
        success: true,
        summary: {
          updatedDoctorsCount,
          createdDoctorsCount,
          createdSpecialtiesCount,
          skippedCount,
          totalShiftsSaved,
        },
        doctors: refreshed.dbDoctors,
        specialties: refreshed.dbSpecialties,
      });
    }

    return NextResponse.json(
      { error: 'العملية المطلوبة غير صالحة' },
      { status: 400 }
    );
  } catch (error) {
    console.error('POST doctor-schedule-import error:', error);
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}

async function buildMatchedParseResponse(rawJsonText: string) {
  let parsed: { doctors?: unknown[] } = {};
  try {
    const cleaned = rawJsonText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return NextResponse.json(
      {
        error:
          'تعذر تفسير الجدول من الملف المرفوع. يرجى التأكد من وضوح الملف أو تجربة صورة أوضح.',
      },
      { status: 422 }
    );
  }

  const rawList = Array.isArray(parsed?.doctors) ? parsed.doctors : [];
  if (rawList.length === 0) {
    return NextResponse.json(
      {
        error:
          'لم يتم العثور على صفوف أطباء داخل الملف المرفوع. تأكد من أن الملف يحتوي على جدول مواعيد الأطباء.',
      },
      { status: 422 }
    );
  }

  return await buildMatchedResponseFromList(rawList);
}

async function buildMatchedResponseFromList(rawList: unknown[]) {
  const { dbDoctors, dbSpecialties } = await loadDatabaseContext();

  const rows: ExtractedDoctorScheduleRow[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const doctorName =
      typeof obj.doctorName === 'string' ? obj.doctorName.trim() : '';
    if (!doctorName) continue;

    const specialtyName =
      typeof obj.specialtyName === 'string' ? obj.specialtyName.trim() : '';
    const status = normalizeStatus(obj.status);
    const statusNote =
      typeof obj.statusNote === 'string' ? obj.statusNote.trim() : '';
    const shifts = sanitizeExtractedShifts(obj.shifts);

    const docMatch = matchDoctorInDatabase(doctorName, dbDoctors);
    const specMatch = docMatch.doctor
      ? dbSpecialties.find((s) => s.id === docMatch.doctor?.specialtyId) || null
      : matchSpecialtyInDatabase(specialtyName, dbSpecialties);

    rows.push({
      tempId: `row-${i}-${Date.now().toString(36)}`,
      doctorName,
      specialtyName: specialtyName || specMatch?.name || 'غير محدد',
      status,
      statusNote,
      shifts,
      matchedDoctorId: docMatch.doctor?.id || null,
      matchedDoctorName: docMatch.doctor?.fullName || null,
      matchConfidence: docMatch.confidence,
      matchedSpecialtyId: specMatch?.id || null,
      matchedSpecialtyName: specMatch?.name || null,
      existingShiftsCount: docMatch.doctor?.existingShiftsCount || 0,
      // Safe default: matched doctors update schedule only (no duplicate); unmatched doctors default to create
      action: docMatch.doctor ? 'update' : 'create',
    });
  }

  return NextResponse.json({
    success: true,
    rows,
    doctors: dbDoctors,
    specialties: dbSpecialties,
  });
}
