import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import {
  biometricPunchLogs,
  hrAttendanceRecords,
  hrFaceTemplates,
  users,
} from '@/db/schema.ts';
import { requireHrAuth } from '@/lib/hr-auth';
import {
  formatWorkDateLocal,
  recomputeAttendanceForEmployeeDate,
} from '@/lib/biometric';
import {
  FACE_MATCH_THRESHOLD,
  matchDescriptorAgainstTemplates,
  sanitizeFaceImageDataUrl,
  validateDescriptor,
  type FaceTemplateCandidate,
} from '@/lib/face-recognition-server';

const COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes anti-double-punch window

function buildFaceDedupeKey(employeeId: string, punchedAt: Date): string {
  const y = punchedAt.getFullYear();
  const m = String(punchedAt.getMonth() + 1).padStart(2, '0');
  const d = String(punchedAt.getDate()).padStart(2, '0');
  const h = String(punchedAt.getHours()).padStart(2, '0');
  const mi = String(punchedAt.getMinutes()).padStart(2, '0');
  return `face|${employeeId}|${y}-${m}-${d}T${h}:${mi}`;
}

export async function POST(req: Request) {
  const auth = await requireHrAuth(req, 'attendance', 'create');
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const probe = validateDescriptor(body?.descriptor);
    if (!probe) {
      return NextResponse.json(
        { error: 'تعذر قراءة بصمة الوجه من الكاميرا — يرجى المحاولة مرة أخرى' },
        { status: 400 }
      );
    }

    const livenessPassed = Boolean(body?.livenessPassed);
    const requestedPunchType =
      body?.punchType === 'CHECK_IN' || body?.punchType === 'CHECK_OUT'
        ? body.punchType
        : 'AUTO';
    const kioskName =
      typeof body?.kioskName === 'string' && body.kioskName.trim()
        ? body.kioskName.trim().slice(0, 80)
        : 'كاميرا الويب (بصمة الوجه)';
    const snapshotDataUrl = sanitizeFaceImageDataUrl(body?.snapshotDataUrl);

    // Fetch all enrolled templates joined with active employees for server-side verification
    const rows = await db
      .select({
        employeeId: hrFaceTemplates.employeeId,
        descriptors: hrFaceTemplates.descriptors,
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
        role: users.role,
        biometricId: users.biometricId,
        isActive: users.isActive,
      })
      .from(hrFaceTemplates)
      .innerJoin(users, eq(hrFaceTemplates.employeeId, users.id));

    const candidates: FaceTemplateCandidate[] = rows
      .filter((r) => r.isActive !== false && Array.isArray(r.descriptors))
      .map((r) => ({
        employeeId: r.employeeId,
        fullName: r.fullName,
        department: r.department,
        jobTitle: r.jobTitle,
        role: r.role,
        biometricId: r.biometricId,
        descriptors: r.descriptors as number[][],
      }));

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          error:
            'لا توجد بصمات وجه مسجلة للموظفين بعد — يرجى تسجيل وجه موظف أولاً من القائمة أو ملف الموظف',
        },
        { status: 400 }
      );
    }

    const match = matchDescriptorAgainstTemplates(
      probe,
      candidates,
      FACE_MATCH_THRESHOLD
    );

    if (!match.matched || !match.best) {
      return NextResponse.json(
        {
          matched: false,
          ambiguous: match.ambiguous,
          error: match.ambiguous
            ? 'الوجه قريب من أكثر من موظف — يرجى الاقتراب قليلاً من الكاميرا في إضاءة واضحة'
            : 'لم يتم التعرف على الوجه — تأكد من تسجيل بصمة وجه الموظف ووضوح الإضاءة',
        },
        { status: 404 }
      );
    }

    const employee = match.best.candidate;
    const now = new Date();
    const punchDate = formatWorkDateLocal(now);

    // Check recent punch cooldown to prevent accidental double check-ins
    const [latestPunch] = await db
      .select({
        id: biometricPunchLogs.id,
        punchedAt: biometricPunchLogs.punchedAt,
        punchType: biometricPunchLogs.punchType,
      })
      .from(biometricPunchLogs)
      .where(
        and(
          eq(biometricPunchLogs.employeeId, employee.employeeId),
          eq(biometricPunchLogs.punchDate, punchDate)
        )
      )
      .orderBy(desc(biometricPunchLogs.punchedAt))
      .limit(1);

    if (latestPunch && now.getTime() - latestPunch.punchedAt.getTime() < COOLDOWN_MS) {
      return NextResponse.json({
        status: 'COOLDOWN',
        matched: true,
        employee: {
          id: employee.employeeId,
          fullName: employee.fullName,
          department: employee.department || 'عام',
          jobTitle: employee.jobTitle || employee.role || 'موظف',
        },
        confidence: match.best.confidence,
        lastPunchedAt: latestPunch.punchedAt.toISOString(),
        message: `تم تسجيل بصمة ${employee.fullName} بالفعل قبل قليل`,
      });
    }

    // Determine effective punch type (first punch today = CHECK_IN, subsequent = CHECK_OUT unless forced)
    const effectivePunchType =
      requestedPunchType === 'AUTO'
        ? latestPunch
          ? 'CHECK_OUT'
          : 'CHECK_IN'
        : requestedPunchType;

    const dedupeKey = buildFaceDedupeKey(employee.employeeId, now);
    const biometricUserId =
      employee.biometricId?.trim() || `FACE-${employee.employeeId.slice(0, 6).toUpperCase()}`;

    await db
      .insert(biometricPunchLogs)
      .values({
        deviceId: null,
        deviceName: kioskName,
        employeeId: employee.employeeId,
        biometricUserId,
        punchedAt: now,
        punchDate,
        punchType: effectivePunchType,
        verifyMode: 'FACE',
        source: 'WEBCAM_KIOSK',
        dedupeKey,
        snapshotDataUrl,
        confidenceScore: match.best.confidence,
        rawPayload: JSON.stringify({
          livenessPassed,
          distance: match.best.distance,
          confidence: match.best.confidence,
        }),
      })
      .onConflictDoNothing();

    // Recompute shift-aware daily attendance (checkInAt, checkOutAt, lateMinutes, workedMinutes, overtimeMinutes)
    await recomputeAttendanceForEmployeeDate(employee.employeeId, punchDate);

    const [attendanceRecord] = await db
      .select()
      .from(hrAttendanceRecords)
      .where(
        and(
          eq(hrAttendanceRecords.employeeId, employee.employeeId),
          eq(hrAttendanceRecords.workDate, punchDate)
        )
      )
      .limit(1);

    revalidatePath('/dashboard/hr/attendance');
    revalidatePath(`/dashboard/hr/employees/${employee.employeeId}`);

    return NextResponse.json({
      status: 'RECORDED',
      matched: true,
      punchType: effectivePunchType,
      punchedAt: now.toISOString(),
      confidence: match.best.confidence,
      livenessPassed,
      employee: {
        id: employee.employeeId,
        fullName: employee.fullName,
        department: employee.department || 'عام',
        jobTitle: employee.jobTitle || employee.role || 'موظف',
      },
      attendance: attendanceRecord
        ? {
            checkInAt: attendanceRecord.checkInAt?.toISOString() || null,
            checkOutAt: attendanceRecord.checkOutAt?.toISOString() || null,
            workedMinutes: attendanceRecord.workedMinutes,
            lateMinutes: attendanceRecord.lateMinutes,
            overtimeMinutes: attendanceRecord.overtimeMinutes,
            status: attendanceRecord.status,
          }
        : null,
    });
  } catch (error) {
    console.error('POST /api/hr/biometric/face/punch error:', error);
    return NextResponse.json(
      { error: 'تعذر تسجيل بصمة الوجه على الخادم' },
      { status: 500 }
    );
  }
}
