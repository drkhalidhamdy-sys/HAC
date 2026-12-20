import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireApiAuth } from '@/lib/api-auth';
import {
  checkDataManagementPermission,
  sanitizeBackupPolicy,
} from '@/lib/data-management';
import {
  loadBackupPolicy,
  loadDataManagementDashboard,
  saveBackupPolicy,
} from '@/lib/data-management-server';
import { logAudit } from '@/lib/security';

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الوصول إلى أدوات النسخ الاحتياطي وإدارة البيانات' },
      { status: 403 }
    );
  }

  try {
    const data = await loadDataManagementDashboard(auth.dbUser);
    return NextResponse.json(data);
  } catch (error) {
    console.error('GET /api/settings/data-management error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل بيانات الصيانة والنسخ الاحتياطي' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'backup')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل سياسة النسخ الاحتياطي' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { policy: prevPolicy } = await loadBackupPolicy();
    const cleanInput = sanitizeBackupPolicy({
      ...prevPolicy,
      frequency: body?.frequency ?? prevPolicy.frequency,
      reminderDays: body?.reminderDays ?? prevPolicy.reminderDays,
      includeAuditLogs:
        body?.includeAuditLogs !== undefined
          ? Boolean(body.includeAuditLogs)
          : prevPolicy.includeAuditLogs,
      notes: body?.notes !== undefined ? String(body.notes) : prevPolicy.notes,
    });

    const saved = await saveBackupPolicy(cleanInput);

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_BACKUP_POLICY',
      entity: 'BACKUP_POLICY',
      entityId: 'default',
      oldData: prevPolicy,
      newData: saved,
    });

    revalidatePath('/dashboard/settings/maintenance-tools');
    const dashboard = await loadDataManagementDashboard(auth.dbUser);
    return NextResponse.json({ success: true, ...dashboard });
  } catch (error) {
    console.error('PUT /api/settings/data-management error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات سياسة النسخ الاحتياطي' },
      { status: 500 }
    );
  }
}
