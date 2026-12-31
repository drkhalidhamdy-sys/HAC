export interface DriveBackupHistoryEntry {
  fileId: string;
  fileName: string;
  webViewLink: string;
  uploadedAt: string;
  uploadedBy: string;
  totalRecords: number;
  sizeBytes: number;
  trigger: 'manual' | 'auto';
}

export interface GoogleDriveBackupConfig {
  enabled: boolean;
  folderUrl: string;
  folderId: string;
  folderName: string;
  includeAuditLogs: boolean;
  lastUploadedDate: string | null;
  lastUploadedAt: string | null;
  lastUploadedBy: string | null;
  lastFileId: string | null;
  lastFileName: string | null;
  lastFileWebViewLink: string | null;
  lastTotalRecords: number | null;
  history: DriveBackupHistoryEntry[];
}

export const DEFAULT_GOOGLE_DRIVE_BACKUP_CONFIG: GoogleDriveBackupConfig = {
  enabled: false,
  folderUrl: '',
  folderId: '',
  folderName: '',
  includeAuditLogs: false,
  lastUploadedDate: null,
  lastUploadedAt: null,
  lastUploadedBy: null,
  lastFileId: null,
  lastFileName: null,
  lastFileWebViewLink: null,
  lastTotalRecords: null,
  history: [],
};

/**
 * Extracts a Google Drive folder ID from standard Drive folder links or a raw ID.
 * Supported examples:
 * - https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz
 * - https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing
 * - https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz
 * - 1AbCdEfGhIjKlMnOpQrStUvWxYz
 */
export function extractGoogleDriveFolderId(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';

  // Match /folders/<id>
  const foldersMatch = /\/folders\/([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (foldersMatch?.[1]) return foldersMatch[1];

  // Match ?id=<id> or &id=<id>
  const queryIdMatch = /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(raw);
  if (queryIdMatch?.[1]) return queryIdMatch[1];

  // Match raw folder ID (no slashes or spaces)
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(raw)) {
    return raw;
  }

  return '';
}

export function buildGoogleDriveFolderUrl(folderId: string): string {
  const id = String(folderId || '').trim();
  if (!id) return '';
  return `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
}

export function getTodayDateStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function sanitizeGoogleDriveBackupConfig(
  raw: unknown
): GoogleDriveBackupConfig {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const folderUrl = String(obj.folderUrl || '').trim();
  const explicitFolderId = String(obj.folderId || '').trim();
  const folderId = explicitFolderId || extractGoogleDriveFolderId(folderUrl);

  const rawHistory = Array.isArray(obj.history) ? obj.history : [];
  const history: DriveBackupHistoryEntry[] = rawHistory
    .filter((entry): entry is Record<string, unknown> =>
      Boolean(entry && typeof entry === 'object')
    )
    .map((entry) => ({
      fileId: String(entry.fileId || '').trim(),
      fileName: String(entry.fileName || '').trim(),
      webViewLink: String(entry.webViewLink || '').trim(),
      uploadedAt: String(entry.uploadedAt || '').trim(),
      uploadedBy: String(entry.uploadedBy || '').trim(),
      totalRecords: Number(entry.totalRecords || 0) || 0,
      sizeBytes: Number(entry.sizeBytes || 0) || 0,
      trigger: (entry.trigger === 'auto' ? 'auto' : 'manual') as
        | 'manual'
        | 'auto',
    }))
    .filter((entry) => Boolean(entry.fileId && entry.fileName))
    .slice(0, 20);

  return {
    enabled: Boolean(obj.enabled),
    folderUrl: folderUrl || (folderId ? buildGoogleDriveFolderUrl(folderId) : ''),
    folderId,
    folderName: String(obj.folderName || '').trim(),
    includeAuditLogs: Boolean(obj.includeAuditLogs),
    lastUploadedDate: obj.lastUploadedDate
      ? String(obj.lastUploadedDate).trim()
      : null,
    lastUploadedAt: obj.lastUploadedAt
      ? String(obj.lastUploadedAt).trim()
      : null,
    lastUploadedBy: obj.lastUploadedBy
      ? String(obj.lastUploadedBy).trim()
      : null,
    lastFileId: obj.lastFileId ? String(obj.lastFileId).trim() : null,
    lastFileName: obj.lastFileName ? String(obj.lastFileName).trim() : null,
    lastFileWebViewLink: obj.lastFileWebViewLink
      ? String(obj.lastFileWebViewLink).trim()
      : null,
    lastTotalRecords:
      typeof obj.lastTotalRecords === 'number' ? obj.lastTotalRecords : null,
    history,
  };
}
