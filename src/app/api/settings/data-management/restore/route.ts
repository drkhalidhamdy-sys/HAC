import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import { checkDataManagementPermission } from '@/lib/data-management';
import {
  loadDataManagementDashboard,
  restoreFromBackupDocument,
  validateBackupDocument,
} from '@/lib/data-management-server';
import { logAudit } from '@/lib/security';

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'restore')) {
    return NextResponse.json(
      {
        error:
          'استعادة النسخ الاحتياطية مقتصرة على مدير النظام العام (Super Admin) فقط لحماية البيانات',
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = String(body?.action || 'validate').trim().toLowerCase();
    const rawBackup = body?.backup;
    const fileName =
      typeof body?.fileName === 'string' ? body.fileName.trim() : undefined;

    if (!rawBackup) {
      return NextResponse.json(
        { error: 'يرجى إرفاق ملف النسخة الاحتياطية أولاً' },
        { status: 400 }
      );
    }

    if (action === 'validate') {
      const validation = await validateBackupDocument(rawBackup, fileName);
      return NextResponse.json({ success: true, validation });
    }

    if (action === 'restore') {
      const mode =
        String(body?.mode || 'MERGE').toUpperCase() === 'REPLACE'
          ? 'REPLACE'
          : 'MERGE';

      const confirmPhrase = String(body?.confirmPhrase || '').trim();
      if (confirmPhrase !== 'استعادة') {
        return NextResponse.json(
          { error: 'يرجى كتابة كلمة "استعادة" للتأكيد قبل تنفيذ العملية' },
          { status: 400 }
        );
      }

      const selectedTables = Array.isArray(body?.selectedTables)
        ? body.selectedTables
            .map((t: unknown) => String(t).trim())
            .filter(Boolean)
        : undefined;

      const summary = await restoreFromBackupDocument({
        rawBackup,
        fileName,
        mode,
        selectedTables,
        allowUnverifiedChecksum: Boolean(body?.allowUnverifiedChecksum),
        actorUserId: auth.dbUser.id,
      });

      await logAudit({
        userId: auth.dbUser.id,
        action: 'RESTORE_BACKUP',
        entity: 'DATABASE_BACKUP',
        entityId: mode,
        newData: summary,
      });

      revalidatePath('/dashboard', 'layout');
      const dashboard = await loadDataManagementDashboard(auth.dbUser);

      return NextResponse.json({
        success: true,
        summary,
        dashboard,
      });
    }

    return NextResponse.json(
      { error: 'نوع العملية غير مدعوم' },
      { status: 400 }
    );
  } catch (error) {
    console.error('POST /api/settings/data-management/restore error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'تعذر التحقق من النسخة الاحتياطية أو استعادتها',
      },
      { status: 400 }
    );
  }
}
