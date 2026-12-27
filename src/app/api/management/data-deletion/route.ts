import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkDataDeletionPermission,
  DELETION_CONFIRMATION_PHRASE,
  VALID_DELETION_CATEGORY_IDS,
  type DataDeletionCategoryId,
} from '@/lib/data-deletion';
import {
  executeBulkDataDeletion,
  loadDataDeletionDashboard,
  parseDateRange,
} from '@/lib/data-deletion-server';

function revalidateAffectedDashboards() {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/settings');
  revalidatePath('/dashboard/settings/data-deletion');
  revalidatePath('/dashboard/invoices');
  revalidatePath('/dashboard/invoices/expenses');
  revalidatePath('/dashboard/treasury');
  revalidatePath('/dashboard/finance');
  revalidatePath('/dashboard/appointments');
  revalidatePath('/dashboard/patients');
  revalidatePath('/dashboard/doctors');
  revalidatePath('/dashboard/inventory');
  revalidatePath('/dashboard/equipment');
  revalidatePath('/dashboard/hr');
  revalidatePath('/dashboard/government');
  revalidatePath('/dashboard/settings/delete-log');
  revalidatePath('/dashboard/settings/audit-log');
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataDeletionPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الوصول إلى أداة حذف البيانات' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const fromDate = searchParams.get('fromDate');
    const toDate = searchParams.get('toDate');
    const parsed = parseDateRange(fromDate, toDate);
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const data = await loadDataDeletionDashboard(fromDate, toDate);
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/management/data-deletion error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إحصائيات البيانات القابلة للحذف' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataDeletionPermission(auth.dbUser, 'delete')) {
    return NextResponse.json(
      {
        error:
          'ليس لديك صلاحية تنفيذ حذف البيانات الجماعي (مقتصرة على مدير النظام العام أو المخولين صراحةً)',
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const rawCategories = Array.isArray(body?.categories) ? body.categories : [];
    const categories: DataDeletionCategoryId[] = Array.from(
      new Set(
        rawCategories
          .map((item: unknown) => String(item || '').trim())
          .filter((id: string): id is DataDeletionCategoryId =>
            VALID_DELETION_CATEGORY_IDS.has(id as DataDeletionCategoryId)
          )
      )
    );

    if (categories.length === 0) {
      return NextResponse.json(
        { error: 'يرجى تحديد فئة بيانات واحدة على الأقل للحذف' },
        { status: 400 }
      );
    }

    const confirmationText =
      typeof body?.confirmationText === 'string'
        ? body.confirmationText.trim()
        : '';
    if (confirmationText !== DELETION_CONFIRMATION_PHRASE) {
      return NextResponse.json(
        {
          error: `عبارة التأكيد غير مطابقة. يرجى كتابة «${DELETION_CONFIRMATION_PHRASE}» بدقة`,
        },
        { status: 400 }
      );
    }

    const reason =
      typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 4) {
      return NextResponse.json(
        { error: 'يرجى كتابة سبب واضح لعملية الحذف (4 أحرف على الأقل)' },
        { status: 400 }
      );
    }

    const fromDate =
      typeof body?.fromDate === 'string' ? body.fromDate.trim() : '';
    const toDate = typeof body?.toDate === 'string' ? body.toDate.trim() : '';
    const parsed = parseDateRange(fromDate, toDate);
    if (parsed.error || !parsed.range) {
      return NextResponse.json(
        { error: parsed.error || 'نطاق التاريخ غير صالح' },
        { status: 400 }
      );
    }

    const resetSafeBalances = Boolean(body?.resetSafeBalances);

    const result = await executeBulkDataDeletion({
      categories,
      range: parsed.range,
      resetSafeBalances,
      reason,
      actorId: auth.dbUser.id,
    });

    revalidateAffectedDashboards();

    const refreshed = await loadDataDeletionDashboard(fromDate, toDate);
    return NextResponse.json({
      success: true,
      result,
      dashboard: refreshed,
    });
  } catch (error) {
    console.error('POST /api/management/data-deletion error:', error);
    return NextResponse.json(
      { error: 'تعذر تنفيذ عملية حذف البيانات، تم التراجع تلقائياً عن التعديلات' },
      { status: 500 }
    );
  }
}
