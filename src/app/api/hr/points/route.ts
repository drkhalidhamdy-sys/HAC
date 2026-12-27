import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db/index.ts';
import { hrIncentives, hrPointTransactions, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkHrPointsPermission,
  getCurrentYearMonth,
  getPointsBonusMarker,
  roundPoints,
  sanitizeHrPointsConfig,
} from '@/lib/hr-points';
import {
  loadHrPointsConfig,
  loadHrPointsDashboardData,
  saveHrPointsConfig,
  syncPointTransaction,
} from '@/lib/hr-points-server';
import { logAudit, logDeletion } from '@/lib/security';

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function revalidatePointsPaths() {
  revalidatePath('/dashboard/hr/incentives');
  revalidatePath('/dashboard/hr/performance');
  revalidatePath('/dashboard/hr/job-duties');
  revalidatePath('/dashboard/hr/daily-tasks');
  revalidatePath('/dashboard/hr/payroll');
  revalidatePath('/dashboard/workspace/my-tasks');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrPointsPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض نظام النقاط والحوافز' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const monthRaw = (searchParams.get('month') || '').trim();
    const month = MONTH_REGEX.test(monthRaw) ? monthRaw : getCurrentYearMonth();
    const data = await loadHrPointsDashboardData(month);
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/hr/points error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات نظام النقاط' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrPointsPermission(auth.dbUser, 'edit')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل إعدادات نظام النقاط' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const prevConfig = await loadHrPointsConfig();
    const nextConfig = sanitizeHrPointsConfig(body);

    const saved = await saveHrPointsConfig(nextConfig);

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_HR_POINTS_CONFIG',
      entity: 'HR_POINTS_CONFIG',
      entityId: 'default',
      oldData: prevConfig,
      newData: saved,
    });

    revalidatePointsPaths();
    const monthRaw =
      typeof body?.month === 'string' && MONTH_REGEX.test(body.month.trim())
        ? body.month.trim()
        : getCurrentYearMonth();
    const data = await loadHrPointsDashboardData(monthRaw);

    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('PUT /api/hr/points error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات نظام النقاط' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrPointsPermission(auth.dbUser, 'create')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية ترحيل أو تعديل نقاط الموظفين' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action || '').trim();
    const monthRaw = String(body?.month || '').trim();
    const month = MONTH_REGEX.test(monthRaw) ? monthRaw : getCurrentYearMonth();

    if (action === 'manual_points') {
      const employeeId = String(body?.employeeId || '').trim();
      const title = String(body?.title || '').trim();
      const notes = String(body?.notes || '').trim();
      const points = roundPoints(Number(body?.points));

      if (!employeeId) {
        return NextResponse.json(
          { error: 'يرجى اختيار الموظف' },
          { status: 400 }
        );
      }
      if (!title || title.length < 2) {
        return NextResponse.json(
          { error: 'يرجى إدخال سبب إضافة أو خصم النقاط' },
          { status: 400 }
        );
      }
      if (!Number.isFinite(points) || points === 0 || Math.abs(points) > 100000) {
        return NextResponse.json(
          { error: 'يرجى إدخال عدد نقاط صحيح غير صفري' },
          { status: 400 }
        );
      }

      const [emp] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, employeeId))
        .limit(1);
      if (!emp) {
        return NextResponse.json(
          { error: 'الموظف المحدد غير موجود' },
          { status: 404 }
        );
      }

      const created = await syncPointTransaction({
        employeeId,
        sourceType: 'MANUAL',
        sourceKey: `manual:${crypto.randomUUID()}`,
        title: title.slice(0, 200),
        points,
        month,
        notes: notes || null,
        createdById: auth.dbUser.id,
        forceEvenIfDisabled: true,
      });

      await logAudit({
        userId: auth.dbUser.id,
        action: 'CREATE_HR_POINT_TX',
        entity: 'HR_POINT_TRANSACTION',
        entityId: created?.id || '',
        newData: created,
      });

      revalidatePointsPaths();
      const data = await loadHrPointsDashboardData(month);
      return NextResponse.json({ success: true, ...data }, { status: 201 });
    }

    if (action === 'post_incentive' || action === 'post_all_incentives') {
      const targetEmployeeId =
        action === 'post_incentive'
          ? String(body?.employeeId || '').trim()
          : null;

      if (action === 'post_incentive' && !targetEmployeeId) {
        return NextResponse.json(
          { error: 'يرجى تحديد الموظف للترحيل' },
          { status: 400 }
        );
      }

      const dashboard = await loadHrPointsDashboardData(month);
      const marker = getPointsBonusMarker(month);
      const targets = dashboard.summary.filter((row) => {
        if (targetEmployeeId && row.employeeId !== targetEmployeeId) return false;
        return row.totalPoints > 0 && row.estimatedAmountEgp > 0;
      });

      if (targets.length === 0) {
        return NextResponse.json(
          { error: 'لا توجد نقاط موجبة مستحقة للترحيل في هذا الشهر' },
          { status: 400 }
        );
      }

      let postedCount = 0;
      for (const row of targets) {
        const amount = roundPoints(row.estimatedAmountEgp);
        const title = `حافز نقاط الأداء (${row.totalPoints} نقطة) - ${month}`;
        const notes = `${marker} المهام الوظيفية: ${row.jobDutyPoints} | المهام اليومية: ${row.dailyTaskPoints} | الفواتير: ${row.invoicePoints} | حجز المواعيد: ${row.appointmentPoints} | تأكيد المهام: ${row.managerConfirmationPoints} | يدوي: ${row.manualPoints} | قيمة النقطة: ${dashboard.config.pointValueEgp} ج.م`;

        const existingRows = await db
          .select()
          .from(hrIncentives)
          .where(
            and(
              eq(hrIncentives.employeeId, row.employeeId),
              eq(hrIncentives.month, month),
              eq(hrIncentives.type, 'BONUS')
            )
          );

        const existingPosted = existingRows.find((r) =>
          (r.notes || '').includes(marker)
        );

        if (existingPosted) {
          const [updated] = await db
            .update(hrIncentives)
            .set({ title, amount, notes })
            .where(eq(hrIncentives.id, existingPosted.id))
            .returning();

          await logAudit({
            userId: auth.dbUser.id,
            action: 'UPDATE_POINTS_INCENTIVE',
            entity: 'HR_INCENTIVE',
            entityId: updated.id,
            oldData: existingPosted,
            newData: updated,
          });
        } else {
          const [created] = await db
            .insert(hrIncentives)
            .values({
              employeeId: row.employeeId,
              type: 'BONUS',
              title,
              amount,
              month,
              status: 'APPROVED',
              notes,
              createdById: auth.dbUser.id,
            })
            .returning();

          await logAudit({
            userId: auth.dbUser.id,
            action: 'POST_POINTS_INCENTIVE',
            entity: 'HR_INCENTIVE',
            entityId: created.id,
            newData: created,
          });
        }
        postedCount += 1;
      }

      revalidatePointsPaths();
      const updatedDashboard = await loadHrPointsDashboardData(month);
      return NextResponse.json({
        success: true,
        postedCount,
        ...updatedDashboard,
      });
    }

    return NextResponse.json(
      { error: 'نوع العملية غير مدعوم' },
      { status: 400 }
    );
  } catch (error) {
    console.error('POST /api/hr/points error:', error);
    return NextResponse.json(
      { error: 'تعذر تنفيذ عملية النقاط' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkHrPointsPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف حركات النقاط' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    const monthRaw = (searchParams.get('month') || '').trim();
    const month = MONTH_REGEX.test(monthRaw) ? monthRaw : getCurrentYearMonth();

    if (!id) {
      return NextResponse.json(
        { error: 'معرف حركة النقاط مطلوب للحذف' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(hrPointTransactions)
      .where(eq(hrPointTransactions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'حركة النقاط غير موجودة' },
        { status: 404 }
      );
    }

    await db
      .delete(hrPointTransactions)
      .where(eq(hrPointTransactions.id, id));

    await logDeletion({
      userId: auth.dbUser.id,
      entity: 'HR_POINT_TRANSACTION',
      entityId: id,
      snapshot: existing,
      reason: 'حذف حركة نقاط موظف من شاشة الحوافز والنقاط',
    });

    revalidatePointsPaths();
    const data = await loadHrPointsDashboardData(month);
    return NextResponse.json({ success: true, ...data });
  } catch (error) {
    console.error('DELETE /api/hr/points error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف حركة النقاط' },
      { status: 500 }
    );
  }
}
