'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  ArrowLeftRight,
  X,
} from 'lucide-react';
import {
  clearDriveSession,
  connectGoogleDrive,
  getAuthHeaders,
  getDriveSession,
  onDriveSessionChange,
  type DriveSessionState,
} from '@/lib/firebase';
import {
  DEFAULT_GOOGLE_DRIVE_BACKUP_CONFIG,
  extractGoogleDriveFolderId,
  type GoogleDriveBackupConfig,
} from '@/lib/drive-backup';

interface LiveDriveFile {
  id: string;
  name: string;
  size: number;
  createdTime: string;
  webViewLink: string;
}

interface GoogleDriveBackupCardProps {
  canBackup: boolean;
  onBackupUploaded?: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDateTimeAr(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function GoogleDriveBackupCard({
  canBackup,
  onBackupUploaded,
}: GoogleDriveBackupCardProps) {
  const [driveSession, setDriveSession] = useState<DriveSessionState>(() =>
    getDriveSession()
  );
  const googleToken = driveSession.accessToken;
  const googleEmail = driveSession.email;
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<GoogleDriveBackupConfig>(
    DEFAULT_GOOGLE_DRIVE_BACKUP_CONFIG
  );
  const [isDueToday, setIsDueToday] = useState(true);
  const [todayDate, setTodayDate] = useState('');
  const [liveDriveFiles, setLiveDriveFiles] = useState<LiveDriveFile[]>([]);

  // Form inputs
  const [folderUrlInput, setFolderUrlInput] = useState('');
  const [enabledInput, setEnabledInput] = useState(false);
  const [includeAuditInput, setIncludeAuditInput] = useState(false);

  // Action states
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Mandatory explicit confirmation modal state (for uploading or deleting in Drive)
  const [confirmUploadOpen, setConfirmUploadOpen] = useState(false);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<{
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const unsub = onDriveSessionChange((nextSession) => {
      setDriveSession(nextSession);
    });
    return unsub;
  }, []);

  const fetchDriveStatus = useCallback(async (tokenOverride?: string | null) => {
    setLoading(true);
    try {
      const authHeaders = await getAuthHeaders();
      const activeToken =
        tokenOverride !== undefined ? tokenOverride : getDriveSession().accessToken;
      const headers: Record<string, string> = { ...authHeaders };
      if (activeToken) {
        headers['X-Google-Access-Token'] = activeToken;
      }

      const res = await fetch('/api/settings/data-management/google-drive', {
        headers,
      });
      if (!res.ok) {
        setLoading(false);
        return;
      }

      const data = await res.json();
      if (data?.needsGoogleAuth) {
        clearDriveSession();
      }
      if (data?.config) {
        setConfig(data.config);
        setFolderUrlInput(data.config.folderUrl || '');
        setEnabledInput(Boolean(data.config.enabled));
        setIncludeAuditInput(Boolean(data.config.includeAuditLogs));
      }
      setIsDueToday(Boolean(data?.isDueToday));
      setTodayDate(String(data?.todayDate || ''));
      setLiveDriveFiles(Array.isArray(data?.driveFiles) ? data.driveFiles : []);
    } catch {
      // Keep current state silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDriveStatus(googleToken);
  }, [fetchDriveStatus, googleToken]);

  const handleConnectGoogle = async () => {
    setConnectingGoogle(true);
    setFeedback(null);
    try {
      const result = await connectGoogleDrive();
      setDriveSession(getDriveSession());
      setFeedback({
        type: 'success',
        message: result.user.email
          ? `تم ربط حساب Google Drive (${result.user.email}) بنجاح دون تغيير حساب دخولك للنظام`
          : 'تم ربط حساب Google Drive بنجاح',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'تعذر الاتصال بحساب Google Drive — يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً',
      });
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = () => {
    clearDriveSession();
    setLiveDriveFiles([]);
    setFeedback({
      type: 'success',
      message: 'تم فصل جلسة Google Drive الحالية (إعدادات المجلد ما زالت محفوظة)',
    });
  };

  const handleSaveSettings = async (createDefaultFolder = false) => {
    if (!canBackup) return;
    setSavingSettings(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const headers: Record<string, string> = {
        ...authHeaders,
        'Content-Type': 'application/json',
      };
      if (googleToken) {
        headers['X-Google-Access-Token'] = googleToken;
      }

      const res = await fetch('/api/settings/data-management/google-drive', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          enabled: enabledInput,
          folderUrl: createDefaultFolder ? '' : folderUrlInput.trim(),
          includeAuditLogs: includeAuditInput,
          createDefaultFolder,
        }),
      });
      const data = await res.json();
      if (data?.needsGoogleAuth) {
        clearDriveSession();
      }
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر حفظ إعدادات Google Drive');
      }

      setConfig(data.config);
      setFolderUrlInput(data.config.folderUrl || '');
      setEnabledInput(Boolean(data.config.enabled));
      setIncludeAuditInput(Boolean(data.config.includeAuditLogs));
      setIsDueToday(Boolean(data.isDueToday));
      setFeedback({
        type: 'success',
        message: data.config.folderName
          ? `تم حفظ الإعدادات والتحقق من مجلد «${data.config.folderName}» بنجاح`
          : 'تم حفظ إعدادات النسخ الاحتياطي اليومي على Google Drive',
      });
      await fetchDriveStatus(googleToken);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'تعذر حفظ إعدادات Google Drive',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const executeUploadBackup = async () => {
    setConfirmUploadOpen(false);
    if (!canBackup) return;

    let activeToken = googleToken;
    if (!activeToken) {
      setFeedback({
        type: 'error',
        message: 'يرجى ربط حساب Google Drive أولاً قبل رفع النسخة الاحتياطية',
      });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management/google-drive', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
          'X-Google-Access-Token': activeToken,
        },
        body: JSON.stringify({
          trigger: 'manual',
          folderUrl: folderUrlInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data?.needsGoogleAuth) {
        clearDriveSession();
        activeToken = null;
      }
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر رفع النسخة الاحتياطية إلى Google Drive');
      }

      setConfig(data.config);
      setFolderUrlInput(data.config.folderUrl || '');
      setIsDueToday(false);
      setFeedback({
        type: 'success',
        message: `تم رفع النسخة الاحتياطية بنجاح (${data.file.fileName}) — ${data.file.totalRecords.toLocaleString('ar-EG')} سجل`,
      });
      onBackupUploaded?.();
      await fetchDriveStatus(activeToken);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'تعذر رفع النسخة الاحتياطية إلى Google Drive',
      });
    } finally {
      setUploading(false);
    }
  };

  const executeDeleteDriveFile = async () => {
    const target = confirmDeleteFile;
    setConfirmDeleteFile(null);
    if (!target || !googleToken) return;

    setDeletingFileId(target.id);
    setFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(
        `/api/settings/data-management/google-drive?fileId=${encodeURIComponent(
          target.id
        )}`,
        {
          method: 'DELETE',
          headers: {
            ...authHeaders,
            'X-Google-Access-Token': googleToken,
          },
        }
      );
      const data = await res.json();
      if (data?.needsGoogleAuth) {
        clearDriveSession();
      }
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر حذف الملف من Google Drive');
      }
      if (data?.config) {
        setConfig(data.config);
      }
      setLiveDriveFiles((prev) => prev.filter((f) => f.id !== target.id));
      setFeedback({
        type: 'success',
        message: `تم حذف الملف «${target.name}» من Google Drive`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'تعذر حذف الملف من Google Drive',
      });
    } finally {
      setDeletingFileId(null);
    }
  };

  const detectedFolderId = extractGoogleDriveFolderId(folderUrlInput);
  const displayFiles =
    googleToken && liveDriveFiles.length > 0
      ? liveDriveFiles.map((f) => ({
          id: f.id,
          name: f.name,
          webViewLink: f.webViewLink,
          createdAt: f.createdTime,
          sizeBytes: f.size,
          source: 'live' as const,
        }))
      : config.history.map((h) => ({
          id: h.fileId,
          name: h.fileName,
          webViewLink: h.webViewLink,
          createdAt: h.uploadedAt,
          sizeBytes: h.sizeBytes,
          source: 'history' as const,
        }));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 lg:col-span-2">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 text-[#0284c7] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                النسخ الاحتياطي اليومي على Google Drive
              </h2>
              {!loading && (
                <span
                  className={`text-xs font-bold ${
                    !isDueToday ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  · {!isDueToday ? `تم رفع نسخة اليوم (${todayDate})` : 'لم تُرفع نسخة اليوم بعد'}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-1">
              اربط حسابك في Google Drive وألصق رابط مجلد النسخ الاحتياطي لحفظ نسخة يومية كاملة وموثّقة ببصمة SHA-256 مباشرة في مجلدك السحابي.
            </p>
          </div>
        </div>

        {/* Google Sign-In / Connected Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {!googleToken ? (
            <button
              type="button"
              disabled={connectingGoogle || !canBackup}
              onClick={handleConnectGoogle}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              {connectingGoogle ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0284c7]" />
              ) : (
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              )}
              <span>Sign in with Google · اختيار حساب Google Drive</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="text-xs">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <span>متصل بـ Google Drive</span>
                  {driveSession.isSeparateAccount && (
                    <span className="text-[10px] font-semibold text-sky-700">
                      (حساب مستقل)
                    </span>
                  )}
                </div>
                {googleEmail && (
                  <div className="text-[11px] text-emerald-700 font-mono" dir="ltr">
                    {googleEmail}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={connectingGoogle || !canBackup}
                onClick={handleConnectGoogle}
                title="تبديل إلى حساب Google آخر للنسخ الاحتياطي"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
              >
                {connectingGoogle ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <ArrowLeftRight className="w-3 h-3" />
                )}
                تبديل الحساب
              </button>
              <button
                type="button"
                onClick={handleDisconnectGoogle}
                title="فصل جلسة Google Drive"
                className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-semibold border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 border-t border-slate-100 pt-5">
        {/* Left: Folder Link & Daily Schedule Toggle */}
        <div className="lg:col-span-7 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              رابط مجلد Google Drive للنسخ الاحتياطي
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                dir="ltr"
                disabled={!canBackup}
                value={folderUrlInput}
                onChange={(e) => setFolderUrlInput(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-left outline-none focus:border-[#0284c7] disabled:bg-slate-50"
              />
              {googleToken && canBackup && (
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => handleSaveSettings(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  إنشاء مجلد تلقائي
                </button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              {folderUrlInput.trim() ? (
                detectedFolderId ? (
                  <span className="text-emerald-700 font-semibold">
                    معرّف المجلد: <span className="font-mono">{detectedFolderId}</span>
                    {config.folderId === detectedFolderId && config.folderName
                      ? ` (${config.folderName})`
                      : ''}
                  </span>
                ) : (
                  <span className="text-rose-600 font-semibold">
                    الرابط لا يحتوي على معرّف مجلد Google Drive صالح
                  </span>
                )
              ) : (
                <span>
                  اتركه فارغاً ليقوم النظام بإنشاء مجلد «نسخ احتياطي يومي - النظام الطبي» في Google Drive تلقائياً عند أول رفع.
                </span>
              )}
              {config.folderUrl && (
                <a
                  href={config.folderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0284c7] hover:underline font-semibold"
                >
                  فتح المجلد في Drive
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canBackup}
                checked={enabledInput}
                onChange={(e) => setEnabledInput(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0284c7] focus:ring-[#0284c7]"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">
                  تفعيل النسخ اليومي التلقائي
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  يتحقق يومياً عند فتح النظام وينبّهك فوراً لرفع نسخة اليوم بضغطة واحدة.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canBackup}
                checked={includeAuditInput}
                onChange={(e) => setIncludeAuditInput(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0284c7] focus:ring-[#0284c7]"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">
                  تضمين سجلات التدقيق
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  يشمل سجل حركات المستخدمين داخل ملف النسخة المرفوعة.
                </div>
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={!canBackup || savingSettings}
              onClick={() => handleSaveSettings(false)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[#0284c7]" />
              )}
              حفظ الإعدادات {googleToken ? 'والتحقق من المجلد' : ''}
            </button>

            <button
              type="button"
              disabled={!canBackup || uploading || !googleToken}
              onClick={() => setConfirmUploadOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              {uploading
                ? 'جاري تجهيز ورفع النسخة...'
                : 'رفع نسخة احتياطية الآن إلى Google Drive'}
            </button>

            {googleToken && (
              <button
                type="button"
                disabled={loading}
                onClick={() => fetchDriveStatus(googleToken)}
                title="تحديث قائمة الملفات من Google Drive"
                className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
            )}
          </div>
        </div>

        {/* Right: Recent Uploaded Backups */}
        <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-r border-slate-100 pt-4 lg:pt-0 lg:pr-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800">
              النسخ المحفوظة على Google Drive
            </h3>
            {config.lastUploadedAt && (
              <span className="text-[11px] text-slate-500">
                آخر رفع: {formatDateTimeAr(config.lastUploadedAt)}
              </span>
            )}
          </div>

          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              جاري التحميل...
            </div>
          ) : displayFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">
                لا توجد نسخ مرفوعة على Google Drive بعد
              </p>
              <p className="text-[11px]">
                {googleToken
                  ? 'اضغط «رفع نسخة احتياطية الآن» لإنشاء أول نسخة يومية داخل مجلدك.'
                  : 'اربط حساب Google Drive لعرض الملفات المرفوعة ورفع نسخة اليوم.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
              {displayFiles.map((file) => (
                <div
                  key={file.id}
                  className="px-3 py-2.5 bg-white hover:bg-slate-50/80 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold text-slate-800 truncate font-mono"
                      dir="ltr"
                      title={file.name}
                    >
                      {file.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                      <span>{formatDateTimeAr(file.createdAt)}</span>
                      <span>·</span>
                      <span className="font-mono">{formatBytes(file.sizeBytes)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="فتح الملف في Google Drive"
                      className="p-1.5 rounded-lg text-[#0284c7] hover:bg-sky-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {googleToken && canBackup && (
                      <button
                        type="button"
                        disabled={deletingFileId === file.id}
                        onClick={() =>
                          setConfirmDeleteFile({ id: file.id, name: file.name })
                        }
                        title="حذف من Google Drive"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                      >
                        {deletingFileId === file.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal: Upload Backup to Google Drive */}
      {confirmUploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center">
                  <CloudUpload className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  تأكيد رفع النسخة الاحتياطية إلى Google Drive
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmUploadOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              سيقوم النظام بإنشاء نسخة احتياطية كاملة وموثّقة من قاعدة البيانات بصيغة JSON (دون كلمات المرور) ورفعها إلى{' '}
              <strong className="text-slate-900">
                {config.folderName || 'مجلد النسخ الاحتياطي في Google Drive'}
              </strong>
              . هل تريد المتابعة؟
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmUploadOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeUploadBackup}
                className="px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer"
              >
                تأكيد الرفع الآن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal: Delete Backup File from Google Drive */}
      {confirmDeleteFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  تأكيد حذف ملف النسخة من Google Drive
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف ملف النسخة الاحتياطية{' '}
              <strong className="text-slate-900 font-mono" dir="ltr">
                {confirmDeleteFile.name}
              </strong>{' '}
              نهائياً من Google Drive؟ لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeDeleteDriveFile}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
