'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CloudUpload, HardDrive, Loader2, X } from 'lucide-react';
import {
  clearDriveSession,
  connectGoogleDrive,
  getAuthHeaders,
  getDriveSession,
  onAnyAuthStateChanged,
  onDriveSessionChange,
} from '@/lib/firebase';
import type { GoogleDriveBackupConfig } from '@/lib/drive-backup';

const DISMISS_STORAGE_KEY = 'med_erp_drive_daily_prompt_dismissed';

export default function DailyDriveBackupWatcher() {
  const [dueConfig, setDueConfig] = useState<GoogleDriveBackupConfig | null>(
    null
  );
  const [todayDate, setTodayDate] = useState('');
  const [googleToken, setGoogleToken] = useState<string | null>(
    () => getDriveSession().accessToken
  );
  const [uploading, setUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubToken = onDriveSessionChange((sess) =>
      setGoogleToken(sess.accessToken)
    );
    return unsubToken;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const checkDailyBackupStatus = async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;

        const res = await fetch('/api/settings/data-management/google-drive', {
          headers,
        });
        if (!res.ok) return;

        const data = await res.json();
        if (cancelled) return;

        const cfg = data?.config as GoogleDriveBackupConfig | undefined;
        const today = String(data?.todayDate || '');
        if (!cfg?.enabled || !data?.canBackup || !data?.isDueToday) {
          setDueConfig(null);
          return;
        }

        // Respect per-day dismissal in this browser
        try {
          const dismissedFor = window.sessionStorage.getItem(DISMISS_STORAGE_KEY);
          if (dismissedFor === today) return;
        } catch {
          // ignore storage errors
        }

        setTodayDate(today);
        setDueConfig(cfg);
      } catch {
        // Silent check — never interrupt dashboard navigation
      }
    };

    const unsubAuth = onAnyAuthStateChanged((user) => {
      if (user) {
        checkDailyBackupStatus();
      } else {
        setDueConfig(null);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  const handleDismiss = () => {
    try {
      if (todayDate) {
        window.sessionStorage.setItem(DISMISS_STORAGE_KEY, todayDate);
      }
    } catch {
      // ignore
    }
    setDueConfig(null);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const handleConfirmDailyUpload = async () => {
    setErrorMessage(null);
    setUploading(true);
    try {
      let activeToken = googleToken || getDriveSession().accessToken;
      if (!activeToken) {
        const connected = await connectGoogleDrive();
        activeToken = connected.accessToken;
        setGoogleToken(activeToken);
      }

      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management/google-drive', {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
          'X-Google-Access-Token': activeToken,
        },
        body: JSON.stringify({ trigger: 'auto' }),
      });

      const data = await res.json();
      if (data?.needsGoogleAuth) {
        clearDriveSession();
      }
      if (!res.ok) {
        throw new Error(data?.error || 'تعذر رفع النسخة الاحتياطية اليومية');
      }

      setStatusMessage(
        data?.skipped
          ? 'تم رفع نسخة اليوم بالفعل على Google Drive'
          : `تم حفظ نسخة اليوم بنجاح (${data?.file?.fileName || ''})`
      );

      setTimeout(() => {
        setDueConfig(null);
        setStatusMessage(null);
      }, 3500);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'تعذر رفع النسخة اليومية إلى Google Drive'
      );
    } finally {
      setUploading(false);
    }
  };

  if (!dueConfig) return null;

  return (
    <div
      dir="rtl"
      className="fixed bottom-4 left-4 z-40 max-w-sm w-[calc(100vw-2rem)] bg-white rounded-2xl border border-sky-200 shadow-lg p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center shrink-0">
            <HardDrive className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900">
              النسخة الاحتياطية اليومية لـ Google Drive
            </div>
            <div className="text-[11px] text-slate-500">
              {dueConfig.folderName
                ? `المجلد: ${dueConfig.folderName}`
                : 'مجلد النسخ الاحتياطي المحدد'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="إغلاق"
          className="text-slate-400 hover:text-slate-600 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-600 leading-relaxed">
            لم يتم رفع نسخة اليوم ({todayDate}) إلى Google Drive بعد. اضغط للتأكيد وحفظ نسخة كاملة الآن.
          </p>

          {errorMessage && (
            <p className="text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
              {errorMessage}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={handleDismiss}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              لاحقاً
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={handleConfirmDailyUpload}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              {uploading
                ? 'جاري الرفع...'
                : googleToken
                ? 'تأكيد ورفع نسخة اليوم'
                : 'ربط Drive ورفع نسخة اليوم'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
