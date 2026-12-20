import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkDataManagementPermission,
  DATA_MODULE_MAP,
  rowsToCsv,
  type DataModuleKey,
} from '@/lib/data-management';
import {
  createFullBackupDocument,
  exportModuleRows,
  saveBackupPolicy,
} from '@/lib/data-management-server';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const kind = (searchParams.get('kind') || 'module').trim().toLowerCase();
    const todayStamp = new Date().toISOString().slice(0, 10);

    // 1. Full or Selective System Backup Snapshot (JSON + SHA-256)
    if (kind === 'backup') {
      if (!checkDataManagementPermission(auth.dbUser, 'backup')) {
        return NextResponse.json(
          { error: 'ليس لديك صلاحية إنشاء وتحميل النسخ الاحتياطية' },
          { status: 403 }
        );
      }

      const tablesParam = (searchParams.get('tables') || '').trim();
      const selectedTables = tablesParam
        ? tablesParam
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : undefined;
      const includeAuditLogs = searchParams.get('includeAuditLogs') === 'true';

      const backupDoc = await createFullBackupDocument({
        actorName: auth.dbUser.fullName,
        selectedTables,
        includeAuditLogs,
      });

      await saveBackupPolicy({
        lastBackupAt: backupDoc.createdAt,
        lastBackupBy: auth.dbUser.fullName,
        lastBackupRecords: backupDoc.totalRecords,
      });

      await logAudit({
        userId: auth.dbUser.id,
        action: 'DOWNLOAD_BACKUP',
        entity: 'DATABASE_BACKUP',
        entityId: selectedTables ? 'selective' : 'full',
        newData: {
          totalRecords: backupDoc.totalRecords,
          tablesCount: backupDoc.includedTables.length,
          checksum: backupDoc.checksum.slice(0, 16),
          selective: Boolean(selectedTables),
        },
      });

      revalidatePath('/dashboard/settings/maintenance-tools');

      const filename = selectedTables
        ? `medical-erp-selective-backup-${todayStamp}.json`
        : `medical-erp-full-backup-${todayStamp}.json`;

      return new NextResponse(JSON.stringify(backupDoc, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // 2. Single-Module Export (CSV or JSON)
    if (!checkDataManagementPermission(auth.dbUser, 'export')) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية تصدير بيانات النظام' },
        { status: 403 }
      );
    }

    const moduleKey = (searchParams.get('module') || '').trim() as DataModuleKey;
    const format = (searchParams.get('format') || 'csv').trim().toLowerCase();
    const headersMode = (searchParams.get('headers') || 'arabic').trim().toLowerCase();
    const fromDate = (searchParams.get('from') || '').trim() || undefined;
    const toDate = (searchParams.get('to') || '').trim() || undefined;

    if (!DATA_MODULE_MAP.has(moduleKey)) {
      return NextResponse.json(
        { error: 'القسم المطلوب غير صالح للتصدير' },
        { status: 400 }
      );
    }

    const exported = await exportModuleRows({
      moduleKey,
      fromDate,
      toDate,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'EXPORT_DATA',
      entity: moduleKey.toUpperCase(),
      entityId: moduleKey,
      newData: {
        moduleLabel: exported.label,
        rowCount: exported.rows.length,
        format: format.toUpperCase(),
        fromDate: fromDate || null,
        toDate: toDate || null,
      },
    });

    if (format === 'json') {
      const payload = {
        module: moduleKey,
        label: exported.label,
        exportedAt: new Date().toISOString(),
        exportedBy: auth.dbUser.fullName,
        totalRows: exported.rows.length,
        rows: exported.rows,
      };
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${moduleKey}-${todayStamp}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const csvText = rowsToCsv(
      exported.columns,
      exported.rows,
      headersMode === 'arabic'
    );

    return new NextResponse(csvText, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${moduleKey}-${todayStamp}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET /api/settings/data-management/export error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'تعذر تصدير البيانات المطلوبة',
      },
      { status: 500 }
    );
  }
}
