import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { checkDataManagementPermission } from '@/lib/data-management';
import {
  createFullBackupDocument,
  saveBackupPolicy,
} from '@/lib/data-management-server';
import {
  buildGoogleDriveFolderUrl,
  extractGoogleDriveFolderId,
  getTodayDateStamp,
  sanitizeGoogleDriveBackupConfig,
  type DriveBackupHistoryEntry,
  type GoogleDriveBackupConfig,
} from '@/lib/drive-backup';
import { logAudit } from '@/lib/security';

const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const DEFAULT_BACKUP_FOLDER_NAME = 'نسخ احتياطي يومي - النظام الطبي';

async function loadDriveConfig(): Promise<{
  templates: Record<string, unknown>;
  config: GoogleDriveBackupConfig;
}> {
  const [row] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const templates =
    row?.printTemplates && typeof row.printTemplates === 'object'
      ? ({ ...(row.printTemplates as Record<string, unknown>) } as Record<
          string,
          unknown
        >)
      : {};

  return {
    templates,
    config: sanitizeGoogleDriveBackupConfig(templates.googleDriveBackup),
  };
}

async function persistDriveConfig(
  nextConfig: GoogleDriveBackupConfig
): Promise<GoogleDriveBackupConfig> {
  const { templates } = await loadDriveConfig();
  const clean = sanitizeGoogleDriveBackupConfig(nextConfig);
  const nextTemplates = {
    ...templates,
    googleDriveBackup: clean,
  };

  const [existing] = await db
    .select({ id: centerSettings.id })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  if (existing) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextTemplates,
        updatedAt: new Date(),
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: 'المركز الطبي',
      printTemplates: nextTemplates,
    });
  }

  return clean;
}

function readGoogleAccessToken(req: Request): string {
  return String(req.headers.get('x-google-access-token') || '').trim();
}

async function verifyDriveFolder(
  accessToken: string,
  folderId: string
): Promise<
  | { ok: true; id: string; name: string; webViewLink: string }
  | { ok: false; status: number; needsGoogleAuth?: boolean; error: string }
> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    folderId
  )}?fields=id,name,mimeType,webViewLink,trashed&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    return {
      ok: false,
      status: 401,
      needsGoogleAuth: true,
      error: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة الربط بحساب Google',
    };
  }

  if (res.status === 403) {
    return {
      ok: false,
      status: 403,
      error: 'لا يملك حساب Google الحالي صلاحية الوصول إلى هذا المجلد',
    };
  }

  if (res.status === 404) {
    return {
      ok: false,
      status: 404,
      error: 'لم يتم العثور على مجلد Google Drive بهذا الرابط أو المعرّف',
    };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      error: errText || 'تعذر التحقق من مجلد Google Drive',
    };
  }

  const data = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    webViewLink?: string;
    trashed?: boolean;
  };

  if (data.trashed) {
    return {
      ok: false,
      status: 400,
      error: 'هذا المجلد موجود في سلة المحذوفات داخل Google Drive',
    };
  }

  if (data.mimeType && data.mimeType !== DRIVE_FOLDER_MIME) {
    return {
      ok: false,
      status: 400,
      error: 'الرابط المدخل يشير إلى ملف وليس مجلد Google Drive — يرجى لصق رابط المجلد',
    };
  }

  const resolvedId = data.id || folderId;
  return {
    ok: true,
    id: resolvedId,
    name: data.name || 'مجلد النسخ الاحتياطي',
    webViewLink: data.webViewLink || buildGoogleDriveFolderUrl(resolvedId),
  };
}

async function createDefaultBackupFolder(
  accessToken: string,
  folderName = DEFAULT_BACKUP_FOLDER_NAME
): Promise<
  | { ok: true; id: string; name: string; webViewLink: string }
  | { ok: false; status: number; needsGoogleAuth?: boolean; error: string }
> {
  // Check if a folder with the same name already exists in root to avoid duplicates
  const q = `name='${folderName.replace(/'/g, "\\'")}' and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name,webViewLink)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (searchRes.status === 401) {
    return {
      ok: false,
      status: 401,
      needsGoogleAuth: true,
      error: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة الربط بحساب Google',
    };
  }

  if (searchRes.ok) {
    const searchData = (await searchRes.json()) as {
      files?: Array<{ id: string; name: string; webViewLink?: string }>;
    };
    const existing = searchData.files?.[0];
    if (existing?.id) {
      return {
        ok: true,
        id: existing.id,
        name: existing.name || folderName,
        webViewLink:
          existing.webViewLink || buildGoogleDriveFolderUrl(existing.id),
      };
    }
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: DRIVE_FOLDER_MIME,
      }),
    }
  );

  if (createRes.status === 401) {
    return {
      ok: false,
      status: 401,
      needsGoogleAuth: true,
      error: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة الربط بحساب Google',
    };
  }

  if (!createRes.ok) {
    return {
      ok: false,
      status: createRes.status,
      error: 'تعذر إنشاء مجلد النسخ الاحتياطي داخل Google Drive',
    };
  }

  const created = (await createRes.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
  };
  return {
    ok: true,
    id: created.id,
    name: created.name || folderName,
    webViewLink: created.webViewLink || buildGoogleDriveFolderUrl(created.id),
  };
}

async function listFolderBackupFiles(
  accessToken: string,
  folderId: string
): Promise<{
  files: Array<{
    id: string;
    name: string;
    size: number;
    createdTime: string;
    webViewLink: string;
  }>;
  needsGoogleAuth?: boolean;
}> {
  const q = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed=false and mimeType='application/json'`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&orderBy=createdTime%20desc&pageSize=15&fields=files(id,name,size,createdTime,webViewLink)&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    return { files: [], needsGoogleAuth: true };
  }
  if (!res.ok) {
    return { files: [] };
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      size?: string;
      createdTime?: string;
      webViewLink?: string;
    }>;
  };

  return {
    files: (data.files || []).map((f) => ({
      id: f.id,
      name: f.name,
      size: Number(f.size || 0) || 0,
      createdTime: f.createdTime || '',
      webViewLink:
        f.webViewLink ||
        `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`,
    })),
  };
}

async function uploadJsonToDrive(params: {
  accessToken: string;
  folderId: string;
  fileName: string;
  jsonString: string;
}): Promise<
  | {
      ok: true;
      id: string;
      name: string;
      webViewLink: string;
      size: number;
      createdTime: string;
    }
  | { ok: false; status: number; needsGoogleAuth?: boolean; error: string }
> {
  const boundary = `med_erp_backup_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const metadata = {
    name: params.fileName,
    mimeType: 'application/json',
    parents: [params.folderId],
    description: 'نسخة احتياطية كاملة وموثّقة من قاعدة بيانات المركز الطبي (SHA-256)',
  };

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${params.jsonString}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink,size,createdTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (res.status === 401) {
    return {
      ok: false,
      status: 401,
      needsGoogleAuth: true,
      error: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة تسجيل الدخول بحساب Google',
    };
  }

  if (res.status === 403 || res.status === 404) {
    return {
      ok: false,
      status: res.status,
      error:
        'تعذر الرفع إلى المجلد المحدد — تأكد أن حساب Google الحالي يملك صلاحية التعديل على هذا المجلد',
    };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      error: errText || 'فشل رفع النسخة الاحتياطية إلى Google Drive',
    };
  }

  const uploaded = (await res.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
    size?: string;
    createdTime?: string;
  };

  return {
    ok: true,
    id: uploaded.id,
    name: uploaded.name || params.fileName,
    webViewLink:
      uploaded.webViewLink ||
      `https://drive.google.com/file/d/${encodeURIComponent(uploaded.id)}/view`,
    size: Number(uploaded.size || 0) || Buffer.byteLength(params.jsonString, 'utf8'),
    createdTime: uploaded.createdTime || new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'view')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية عرض إعدادات النسخ الاحتياطي' },
      { status: 403 }
    );
  }

  try {
    const { config } = await loadDriveConfig();
    const todayDate = getTodayDateStamp();
    const isDueToday = config.lastUploadedDate !== todayDate;
    const canBackup = checkDataManagementPermission(auth.dbUser, 'backup');

    const accessToken = readGoogleAccessToken(req);
    let driveFiles: Array<{
      id: string;
      name: string;
      size: number;
      createdTime: string;
      webViewLink: string;
    }> = [];
    let needsGoogleAuth = false;

    if (accessToken && config.folderId) {
      const listed = await listFolderBackupFiles(accessToken, config.folderId);
      driveFiles = listed.files;
      needsGoogleAuth = Boolean(listed.needsGoogleAuth);
    }

    return NextResponse.json({
      config,
      canBackup,
      todayDate,
      isDueToday,
      driveFiles,
      needsGoogleAuth,
    });
  } catch (error) {
    console.error('GET /api/settings/data-management/google-drive error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات النسخ الاحتياطي على Google Drive' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'backup')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل إعدادات النسخ الاحتياطي على Google Drive' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { config: prevConfig } = await loadDriveConfig();
    const accessToken = readGoogleAccessToken(req);

    const enabled =
      body?.enabled !== undefined ? Boolean(body.enabled) : prevConfig.enabled;
    const includeAuditLogs =
      body?.includeAuditLogs !== undefined
        ? Boolean(body.includeAuditLogs)
        : prevConfig.includeAuditLogs;

    const rawFolderUrl =
      body?.folderUrl !== undefined
        ? String(body.folderUrl || '').trim()
        : prevConfig.folderUrl;

    let folderId = rawFolderUrl ? extractGoogleDriveFolderId(rawFolderUrl) : '';
    let folderName = prevConfig.folderName;
    let folderUrl = rawFolderUrl;

    if (rawFolderUrl && !folderId) {
      return NextResponse.json(
        {
          error:
            'رابط مجلد Google Drive غير صالح — يرجى لصق رابط المجلد مثل https://drive.google.com/drive/folders/...',
        },
        { status: 400 }
      );
    }

    if (folderId && accessToken) {
      const verified = await verifyDriveFolder(accessToken, folderId);
      if (!verified.ok) {
        return NextResponse.json(
          {
            error: verified.error,
            needsGoogleAuth: Boolean(verified.needsGoogleAuth),
          },
          { status: verified.status }
        );
      }
      folderId = verified.id;
      folderName = verified.name;
      folderUrl = verified.webViewLink;
    } else if (!folderId && body?.createDefaultFolder && accessToken) {
      const created = await createDefaultBackupFolder(accessToken);
      if (!created.ok) {
        return NextResponse.json(
          {
            error: created.error,
            needsGoogleAuth: Boolean(created.needsGoogleAuth),
          },
          { status: created.status }
        );
      }
      folderId = created.id;
      folderName = created.name;
      folderUrl = created.webViewLink;
    } else if (!rawFolderUrl) {
      folderId = '';
      folderName = '';
      folderUrl = '';
    } else if (folderId !== prevConfig.folderId) {
      folderName = '';
      folderUrl = buildGoogleDriveFolderUrl(folderId);
    }

    const saved = await persistDriveConfig({
      ...prevConfig,
      enabled,
      includeAuditLogs,
      folderId,
      folderName,
      folderUrl,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPDATE_DRIVE_BACKUP_CONFIG',
      entity: 'GOOGLE_DRIVE_BACKUP',
      entityId: 'default',
      oldData: {
        enabled: prevConfig.enabled,
        folderId: prevConfig.folderId,
        folderName: prevConfig.folderName,
      },
      newData: {
        enabled: saved.enabled,
        folderId: saved.folderId,
        folderName: saved.folderName,
      },
    });

    revalidatePath('/dashboard/settings/maintenance-tools');

    const todayDate = getTodayDateStamp();
    return NextResponse.json({
      success: true,
      config: saved,
      todayDate,
      isDueToday: saved.lastUploadedDate !== todayDate,
    });
  } catch (error) {
    console.error('PUT /api/settings/data-management/google-drive error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات Google Drive' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'backup')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية رفع النسخ الاحتياطية إلى Google Drive' },
      { status: 403 }
    );
  }

  const accessToken = readGoogleAccessToken(req);
  if (!accessToken) {
    return NextResponse.json(
      {
        error: 'يرجى ربط حساب Google Drive أولاً لرفع النسخة الاحتياطية',
        needsGoogleAuth: true,
      },
      { status: 401 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const trigger: 'manual' | 'auto' =
      body?.trigger === 'auto' ? 'auto' : 'manual';

    const { config: prevConfig } = await loadDriveConfig();
    const todayDate = getTodayDateStamp();

    if (trigger === 'auto') {
      if (!prevConfig.enabled) {
        return NextResponse.json({
          skipped: true,
          reason: 'disabled',
          config: prevConfig,
          todayDate,
          isDueToday: prevConfig.lastUploadedDate !== todayDate,
        });
      }
      if (prevConfig.lastUploadedDate === todayDate) {
        return NextResponse.json({
          skipped: true,
          reason: 'already_backed_up_today',
          config: prevConfig,
          todayDate,
          isDueToday: false,
        });
      }
    }

    // Resolve folder: use explicitly passed folderUrl if provided, else saved config, else create default folder
    const overrideUrl =
      typeof body?.folderUrl === 'string' ? body.folderUrl.trim() : '';
    let targetFolderId = overrideUrl
      ? extractGoogleDriveFolderId(overrideUrl)
      : prevConfig.folderId;
    let targetFolderName = prevConfig.folderName;
    let targetFolderUrl = overrideUrl || prevConfig.folderUrl;

    if (overrideUrl && !targetFolderId) {
      return NextResponse.json(
        {
          error:
            'رابط مجلد Google Drive غير صالح — يرجى لصق رابط المجلد الصحيح',
        },
        { status: 400 }
      );
    }

    if (targetFolderId) {
      const verified = await verifyDriveFolder(accessToken, targetFolderId);
      if (!verified.ok) {
        return NextResponse.json(
          {
            error: verified.error,
            needsGoogleAuth: Boolean(verified.needsGoogleAuth),
          },
          { status: verified.status }
        );
      }
      targetFolderId = verified.id;
      targetFolderName = verified.name;
      targetFolderUrl = verified.webViewLink;
    } else {
      const created = await createDefaultBackupFolder(accessToken);
      if (!created.ok) {
        return NextResponse.json(
          {
            error: created.error,
            needsGoogleAuth: Boolean(created.needsGoogleAuth),
          },
          { status: created.status }
        );
      }
      targetFolderId = created.id;
      targetFolderName = created.name;
      targetFolderUrl = created.webViewLink;
    }

    // Build full SHA-256 verified JSON backup document
    const backupDoc = await createFullBackupDocument({
      actorName: auth.dbUser.fullName,
      includeAuditLogs: prevConfig.includeAuditLogs,
    });

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const fileName = `medical-erp-backup-${todayDate}-${hh}${min}.json`;
    const jsonString = JSON.stringify(backupDoc, null, 2);

    const uploaded = await uploadJsonToDrive({
      accessToken,
      folderId: targetFolderId,
      fileName,
      jsonString,
    });

    if (!uploaded.ok) {
      return NextResponse.json(
        {
          error: uploaded.error,
          needsGoogleAuth: Boolean(uploaded.needsGoogleAuth),
        },
        { status: uploaded.status }
      );
    }

    const historyEntry: DriveBackupHistoryEntry = {
      fileId: uploaded.id,
      fileName: uploaded.name,
      webViewLink: uploaded.webViewLink,
      uploadedAt: uploaded.createdTime,
      uploadedBy: auth.dbUser.fullName,
      totalRecords: backupDoc.totalRecords,
      sizeBytes: uploaded.size,
      trigger,
    };

    const nextConfig = await persistDriveConfig({
      ...prevConfig,
      folderId: targetFolderId,
      folderName: targetFolderName,
      folderUrl: targetFolderUrl,
      lastUploadedDate: todayDate,
      lastUploadedAt: uploaded.createdTime,
      lastUploadedBy: auth.dbUser.fullName,
      lastFileId: uploaded.id,
      lastFileName: uploaded.name,
      lastFileWebViewLink: uploaded.webViewLink,
      lastTotalRecords: backupDoc.totalRecords,
      history: [
        historyEntry,
        ...prevConfig.history.filter((h) => h.fileId !== uploaded.id),
      ].slice(0, 20),
    });

    // Also update main backup policy stats so overall dashboard reflects today's backup
    await saveBackupPolicy({
      lastBackupAt: backupDoc.createdAt,
      lastBackupBy: `${auth.dbUser.fullName} (Google Drive)`,
      lastBackupRecords: backupDoc.totalRecords,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'UPLOAD_DRIVE_BACKUP',
      entity: 'GOOGLE_DRIVE_BACKUP',
      entityId: uploaded.id,
      newData: {
        fileName: uploaded.name,
        folderId: targetFolderId,
        folderName: targetFolderName,
        totalRecords: backupDoc.totalRecords,
        sizeBytes: uploaded.size,
        checksum: backupDoc.checksum.slice(0, 16),
        trigger,
      },
    });

    revalidatePath('/dashboard/settings/maintenance-tools');

    return NextResponse.json({
      success: true,
      file: historyEntry,
      config: nextConfig,
      todayDate,
      isDueToday: false,
    });
  } catch (error) {
    console.error('POST /api/settings/data-management/google-drive error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'تعذر رفع النسخة الاحتياطية إلى Google Drive',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireApiAuth(req);
  if ('errorResponse' in auth && auth.errorResponse) return auth.errorResponse;

  if (!checkDataManagementPermission(auth.dbUser, 'backup')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية حذف نسخ احتياطية من Google Drive' },
      { status: 403 }
    );
  }

  const accessToken = readGoogleAccessToken(req);
  if (!accessToken) {
    return NextResponse.json(
      {
        error: 'يرجى ربط حساب Google Drive أولاً لحذف الملف',
        needsGoogleAuth: true,
      },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const fileId = String(searchParams.get('fileId') || '').trim();
    if (!fileId) {
      return NextResponse.json(
        { error: 'معرّف الملف مطلوب للحذف' },
        { status: 400 }
      );
    }

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (res.status === 401) {
      return NextResponse.json(
        {
          error: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة الربط بحساب Google',
          needsGoogleAuth: true,
        },
        { status: 401 }
      );
    }

    if (!res.ok && res.status !== 404) {
      return NextResponse.json(
        { error: 'تعذر حذف الملف من Google Drive' },
        { status: res.status }
      );
    }

    const { config: prevConfig } = await loadDriveConfig();
    const updatedHistory = prevConfig.history.filter((h) => h.fileId !== fileId);
    const saved = await persistDriveConfig({
      ...prevConfig,
      history: updatedHistory,
    });

    await logAudit({
      userId: auth.dbUser.id,
      action: 'DELETE_DRIVE_BACKUP',
      entity: 'GOOGLE_DRIVE_BACKUP',
      entityId: fileId,
      newData: { fileId },
    });

    return NextResponse.json({
      success: true,
      config: saved,
    });
  } catch (error) {
    console.error('DELETE /api/settings/data-management/google-drive error:', error);
    return NextResponse.json(
      { error: 'تعذر حذف النسخة الاحتياطية من Google Drive' },
      { status: 500 }
    );
  }
}
