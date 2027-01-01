import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkDataManagementPermission,
  DATA_MODULE_MAP,
  normalizeExternalJsonRows,
  parseCsvText,
  stripUtf8Bom,
  type ImportableModuleKey,
} from '@/lib/data-management';
import {
  MAX_IMPORT_ROWS,
  runModuleImport,
} from '@/lib/data-management-server';
import { logAudit } from '@/lib/security';

const MAX_RAW_TEXT_BYTES = 10 * 1024 * 1024; // 10 MB cap

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'import')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية استيراد البيانات للنظام' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const moduleKey = String(body?.module || '').trim() as ImportableModuleKey;
    const def = DATA_MODULE_MAP.get(moduleKey);

    if (!def || !def.importable) {
      return NextResponse.json(
        { error: 'القسم المحدد غير مدعوم للاستيراد المباشر' },
        { status: 400 }
      );
    }

    const dryRun = body?.dryRun !== false;
    const duplicatePolicy =
      String(body?.duplicatePolicy || 'SKIP').toUpperCase() === 'UPDATE'
        ? 'UPDATE'
        : 'SKIP';

    let rawRows: Record<string, unknown>[] = [];

    if (Array.isArray(body?.rows)) {
      rawRows = normalizeExternalJsonRows(body.rows);
    } else if (typeof body?.fileText === 'string') {
      if (body.fileText.length > MAX_RAW_TEXT_BYTES) {
        return NextResponse.json(
          { error: 'حجم الملف يتجاوز الحد الأقصى المسموح (10 ميجابايت)' },
          { status: 413 }
        );
      }

      const fileFormat = String(body?.fileFormat || 'csv').toLowerCase();
      if (fileFormat === 'json') {
        const parsed = JSON.parse(stripUtf8Bom(body.fileText));
        rawRows = normalizeExternalJsonRows(parsed);
        if (rawRows.length === 0) {
          return NextResponse.json(
            {
              error:
                'ملف JSON يجب أن يحتوي على مصفوفة سجلات (كائنات أو أزواج [مفتاح، قيمة]) أو خاصية rows/data',
            },
            { status: 400 }
          );
        }
      } else {
        const parsedCsv = parseCsvText(body.fileText);
        rawRows = parsedCsv.rows;
      }
    }

    if (rawRows.length === 0) {
      return NextResponse.json(
        { error: 'الملف فارغ أو لا يحتوي على صفوف بيانات صالحة للاستيراد' },
        { status: 400 }
      );
    }

    if (rawRows.length > MAX_IMPORT_ROWS) {
      return NextResponse.json(
        { error: `الحد الأقصى للاستيراد في الدفعة الواحدة هو ${MAX_IMPORT_ROWS} سجل` },
        { status: 400 }
      );
    }

    const result = await runModuleImport({
      moduleKey,
      rawRows,
      dryRun,
      duplicatePolicy,
      actorUserId: auth.dbUser.id,
    });

    if (!dryRun) {
      await logAudit({
        userId: auth.dbUser.id,
        action: 'IMPORT_DATA',
        entity: moduleKey.toUpperCase(),
        entityId: moduleKey,
        newData: {
          moduleLabel: def.label,
          duplicatePolicy,
          totalRows: result.totalRows,
          insertedCount: result.insertedCount,
          updatedCount: result.updatedCount,
          skippedCount: result.skippedCount,
          errorCount: result.errorCount,
        },
      });

      revalidatePath('/dashboard/settings/maintenance-tools');
      revalidatePath('/dashboard/patients/list');
      revalidatePath('/dashboard/patients/statement');
      revalidatePath('/dashboard/specialties/list');
      revalidatePath('/dashboard/specialties/services');
      revalidatePath('/dashboard/doctors/list');
      revalidatePath('/dashboard/doctors/statement');
      revalidatePath('/dashboard/doctors/reports');
      revalidatePath('/dashboard/invoices/list');
      revalidatePath('/dashboard/invoices/receivables');
      revalidatePath('/dashboard/invoices/expenses');
      revalidatePath('/dashboard/treasury');
      revalidatePath('/dashboard/finance/statements');
      revalidatePath('/dashboard/inventory/items');
      revalidatePath('/dashboard/hr/departments');
      revalidatePath('/dashboard/hr/employees');
      revalidatePath('/dashboard/hr/payroll');
      revalidatePath('/dashboard/finance/assets');
    }

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error('POST /api/settings/data-management/import error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'تعذر معالجة ملف الاستيراد — تأكد من سلامة التنسيق',
      },
      { status: 400 }
    );
  }
}
