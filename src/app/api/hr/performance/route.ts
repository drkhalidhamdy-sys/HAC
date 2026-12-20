import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { hrPerformanceMetrics, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { resolveEffectivePermissions } from '@/lib/permissions';
import { logAudit, logDeletion } from '@/lib/security';

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function checkPerformancePermission(
  dbUser: { role: string; permissions: unknown },
  action: 'view' | 'create' | 'edit' | 'delete'
): boolean {
  if (dbUser.role === 'SUPER_ADMIN') return true;
  const eff = resolveEffectivePermissions(dbUser.role, dbUser.permissions);
  return Boolean(eff.subModules['hr:kpis']?.[action]);
}

function clampScore(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 10) / 10;
}

function computeGrade(overall: number): string {
  if (overall >= 90) return 'EXCELLENT';
  if (overall >= 80) return 'VERY_GOOD';
  if (overall >= 65) return 'GOOD';
  return 'NEEDS_IMPROVEMENT';
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPerformancePermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض معدلات الأداء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period')?.trim() || '';
    const grade = searchParams.get('grade')?.trim() || '';
    const employeeId = searchParams.get('employeeId')?.trim() || '';

    const conditions = [];
    if (period && PERIOD_REGEX.test(period)) {
      conditions.push(eq(hrPerformanceMetrics.period, period));
    }
    if (
      grade &&
      ['EXCELLENT', 'VERY_GOOD', 'GOOD', 'NEEDS_IMPROVEMENT'].includes(grade)
    ) {
      conditions.push(eq(hrPerformanceMetrics.grade, grade));
    }
    if (employeeId) {
      conditions.push(eq(hrPerformanceMetrics.employeeId, employeeId));
    }

    const rows = await db
      .select({
        id: hrPerformanceMetrics.id,
        employeeId: hrPerformanceMetrics.employeeId,
        employeeName: users.fullName,
        employeeDepartment: users.department,
        employeeJobTitle: users.jobTitle,
        period: hrPerformanceMetrics.period,
        attendanceScore: hrPerformanceMetrics.attendanceScore,
        qualityScore: hrPerformanceMetrics.qualityScore,
        productivityScore: hrPerformanceMetrics.productivityScore,
        teamworkScore: hrPerformanceMetrics.teamworkScore,
        overallScore: hrPerformanceMetrics.overallScore,
        grade: hrPerformanceMetrics.grade,
        goals: hrPerformanceMetrics.goals,
        reviewerNotes: hrPerformanceMetrics.reviewerNotes,
        createdAt: hrPerformanceMetrics.createdAt,
      })
      .from(hrPerformanceMetrics)
      .leftJoin(users, eq(hrPerformanceMetrics.employeeId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(hrPerformanceMetrics.period), desc(hrPerformanceMetrics.createdAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        employeeName: r.employeeName || 'موظف غير محدد',
        employeeDepartment: r.employeeDepartment || 'غير محدد',
        employeeJobTitle: r.employeeJobTitle || '',
        period: r.period,
        attendanceScore: Number(r.attendanceScore || 0),
        qualityScore: Number(r.qualityScore || 0),
        productivityScore: Number(r.productivityScore || 0),
        teamworkScore: Number(r.teamworkScore || 0),
        overallScore: Number(r.overallScore || 0),
        grade: r.grade,
        goals: r.goals || '',
        reviewerNotes: r.reviewerNotes || '',
        createdAt: r.createdAt?.toISOString() || new Date().toISOString(),
      }))
    );
  } catch (error: any) {
    console.error('GET /api/hr/performance error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر جلب تقييمات الأداء' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPerformancePermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تسجيل تقييمات الأداء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const employeeId = String(body.employeeId || '').trim();
    const period = String(body.period || '').trim();
    const attendanceScore = clampScore(body.attendanceScore);
    const qualityScore = clampScore(body.qualityScore);
    const productivityScore = clampScore(body.productivityScore);
    const teamworkScore = clampScore(body.teamworkScore);
    const goals = String(body.goals || '').trim();
    const reviewerNotes = String(body.reviewerNotes || '').trim();

    if (!employeeId) {
      return NextResponse.json({ error: 'يرجى اختيار الموظف' }, { status: 400 });
    }
    if (!PERIOD_REGEX.test(period)) {
      return NextResponse.json(
        { error: 'يرجى تحديد شهر/فترة التقييم (YYYY-MM)' },
        { status: 400 }
      );
    }
    if (
      attendanceScore === null ||
      qualityScore === null ||
      productivityScore === null ||
      teamworkScore === null
    ) {
      return NextResponse.json(
        { error: 'يجب أن تتراوح جميع درجات التقييم بين 0 و 100' },
        { status: 400 }
      );
    }

    const [employee] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
      })
      .from(users)
      .where(eq(users.id, employeeId))
      .limit(1);

    if (!employee) {
      return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
    }

    const overallScore =
      Math.round(
        ((attendanceScore + qualityScore + productivityScore + teamworkScore) / 4) *
          10
      ) / 10;
    const grade = computeGrade(overallScore);

    const [created] = await db
      .insert(hrPerformanceMetrics)
      .values({
        employeeId,
        period,
        attendanceScore,
        qualityScore,
        productivityScore,
        teamworkScore,
        overallScore,
        grade,
        goals: goals || null,
        reviewerNotes: reviewerNotes || null,
        createdById: auth.dbUser.id,
      })
      .returning();

    await logAudit({
      userId: auth.dbUser.id,
      action: 'CREATE_HR_PERFORMANCE',
      entity: 'HR_PERFORMANCE',
      entityId: created.id,
      newData: created,
    });

    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({
      success: true,
      item: {
        id: created.id,
        employeeId: created.employeeId,
        employeeName: employee.fullName,
        employeeDepartment: employee.department || 'غير محدد',
        employeeJobTitle: employee.jobTitle || '',
        period: created.period,
        attendanceScore: Number(created.attendanceScore || 0),
        qualityScore: Number(created.qualityScore || 0),
        productivityScore: Number(created.productivityScore || 0),
        teamworkScore: Number(created.teamworkScore || 0),
        overallScore: Number(created.overallScore || 0),
        grade: created.grade,
        goals: created.goals || '',
        reviewerNotes: created.reviewerNotes || '',
        createdAt: created.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('POST /api/hr/performance error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حفظ تقييم الأداء' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPerformancePermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل تقييمات الأداء' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'معرف التقييم مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(hrPerformanceMetrics)
      .where(eq(hrPerformanceMetrics.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'التقييم غير موجود' }, { status: 404 });
    }

    const updates: Partial<typeof hrPerformanceMetrics.$inferInsert> = {};

    if (body.employeeId !== undefined) {
      const nextEmpId = String(body.employeeId || '').trim();
      const [emp] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, nextEmpId))
        .limit(1);
      if (!emp) {
        return NextResponse.json({ error: 'الموظف المحدد غير موجود' }, { status: 404 });
      }
      updates.employeeId = nextEmpId;
    }

    if (body.period !== undefined) {
      const nextPeriod = String(body.period || '').trim();
      if (!PERIOD_REGEX.test(nextPeriod)) {
        return NextResponse.json({ error: 'صيغة الفترة غير صالحة' }, { status: 400 });
      }
      updates.period = nextPeriod;
    }

    const attendanceScore =
      body.attendanceScore !== undefined
        ? clampScore(body.attendanceScore)
        : Number(existing.attendanceScore || 0);
    const qualityScore =
      body.qualityScore !== undefined
        ? clampScore(body.qualityScore)
        : Number(existing.qualityScore || 0);
    const productivityScore =
      body.productivityScore !== undefined
        ? clampScore(body.productivityScore)
        : Number(existing.productivityScore || 0);
    const teamworkScore =
      body.teamworkScore !== undefined
        ? clampScore(body.teamworkScore)
        : Number(existing.teamworkScore || 0);

    if (
      attendanceScore === null ||
      qualityScore === null ||
      productivityScore === null ||
      teamworkScore === null
    ) {
      return NextResponse.json(
        { error: 'يجب أن تتراوح جميع درجات التقييم بين 0 و 100' },
        { status: 400 }
      );
    }

    const overallScore =
      Math.round(
        ((attendanceScore + qualityScore + productivityScore + teamworkScore) / 4) *
          10
      ) / 10;
    const grade = computeGrade(overallScore);

    updates.attendanceScore = attendanceScore;
    updates.qualityScore = qualityScore;
    updates.productivityScore = productivityScore;
    updates.teamworkScore = teamworkScore;
    updates.overallScore = overallScore;
    updates.grade = grade;

    if (body.goals !== undefined) {
      updates.goals = String(body.goals || '').trim() || null;
    }
    if (body.reviewerNotes !== undefined) {
      updates.reviewerNotes = String(body.reviewerNotes || '').trim() || null;
    }

    const [updated] = await db
      .update(hrPerformanceMetrics)
      .set(updates)
      .where(eq(hrPerformanceMetrics.id, id))
      .returning();

    const [employee] = await db
      .select({
        fullName: users.fullName,
        department: users.department,
        jobTitle: users.jobTitle,
      })
      .from(users)
      .where(eq(users.id, updated.employeeId))
      .limit(1);

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_HR_PERFORMANCE',
      entity: 'HR_PERFORMANCE',
      entityId: updated.id,
      oldData: existing,
      newData: updated,
    });

    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({
      success: true,
      item: {
        id: updated.id,
        employeeId: updated.employeeId,
        employeeName: employee?.fullName || 'موظف غير محدد',
        employeeDepartment: employee?.department || 'غير محدد',
        employeeJobTitle: employee?.jobTitle || '',
        period: updated.period,
        attendanceScore: Number(updated.attendanceScore || 0),
        qualityScore: Number(updated.qualityScore || 0),
        productivityScore: Number(updated.productivityScore || 0),
        teamworkScore: Number(updated.teamworkScore || 0),
        overallScore: Number(updated.overallScore || 0),
        grade: updated.grade,
        goals: updated.goals || '',
        reviewerNotes: updated.reviewerNotes || '',
        createdAt: updated.createdAt?.toISOString() || new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('PATCH /api/hr/performance error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر تحديث التقييم' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkPerformancePermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف تقييمات الأداء' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id) {
      return NextResponse.json({ error: 'معرف التقييم مطلوب' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(hrPerformanceMetrics)
      .where(eq(hrPerformanceMetrics.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'التقييم غير موجود' }, { status: 404 });
    }

    await db.delete(hrPerformanceMetrics).where(eq(hrPerformanceMetrics.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'HR_PERFORMANCE',
      entityId: id,
      snapshot: existing,
      reason: 'حذف تقييم أداء من شاشة معدلات الأداء',
    });

    revalidatePath('/dashboard/hr/performance');

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE /api/hr/performance error:', error);
    return NextResponse.json(
      { error: error?.message || 'تعذر حذف التقييم' },
      { status: 500 }
    );
  }
}
