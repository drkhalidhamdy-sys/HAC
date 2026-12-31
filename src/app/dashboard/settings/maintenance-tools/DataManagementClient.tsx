'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  HardDriveDownload,
  HardDriveUpload,
  History,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import DoctorScheduleImporter from '@/components/DoctorScheduleImporter';
import GoogleDriveBackupCard from '@/components/GoogleDriveBackupCard';
import { getAuthHeaders, onAnyAuthStateChanged } from '@/lib/firebase';
import {
  gridToCsvText,
  isExcelFileName,
  readSpreadsheetToGrid,
} from '@/lib/excel-import';
import {
  buildImportTemplateCsv,
  DATA_MODULE_DEFINITIONS,
  formatBackupDateLabel,
  IMPORTABLE_MODULES,
  type BackupPolicyConfig,
  type BackupValidationPayload,
  type DataManagementDashboardPayload,
  type DataModuleKey,
  type ImportableModuleKey,
  type ImportResultPayload,
} from '@/lib/data-management';

const FREQUENCY_LABELS: Record<BackupPolicyConfig['frequency'], string> = {
  DAILY: 'يومي',
  WEEKLY: 'أسبوعي',
  MONTHLY: 'شهري',
  MANUAL: 'يدوي فقط',
};

const ACTION_LABELS: Record<string, string> = {
  DOWNLOAD_BACKUP: 'نسخة احتياطية',
  UPLOAD_DRIVE_BACKUP: 'نسخة على Google Drive',
  UPDATE_DRIVE_BACKUP_CONFIG: 'إعدادات Google Drive',
  DELETE_DRIVE_BACKUP: 'حذف نسخة من Drive',
  EXPORT_DATA: 'تصدير بيانات',
  IMPORT_DATA: 'استيراد بيانات',
  IMPORT_DOCTOR_SCHEDULE: 'استيراد جدول الأطباء',
  RESTORE_BACKUP: 'استعادة نسخة',
  UPDATE_BACKUP_POLICY: 'تحديث السياسة',
};

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function DataManagementClient({
  initialData,
}: {
  initialData: DataManagementDashboardPayload;
}) {
  const router = useRouter();
  const [data, setData] = useState<DataManagementDashboardPayload>(initialData);
  const [activeTab, setActiveTab] = useState<
    'BACKUP' | 'EXPORT' | 'IMPORT' | 'DOCTOR_SCHEDULE' | 'AUDIT'
  >('BACKUP');
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Selective Backup Modal
  const [selectiveModalOpen, setSelectiveModalOpen] = useState(false);
  const [selectedBackupTables, setSelectedBackupTables] = useState<string[]>(
    () =>
      initialData.tableStats
        .filter((t) => t.key !== 'audit_logs' && t.key !== 'deleted_logs')
        .map((t) => t.key)
  );

  // Backup Policy Modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [policyFreq, setPolicyFreq] = useState<BackupPolicyConfig['frequency']>(
    initialData.policy.frequency
  );
  const [policyReminderDays, setPolicyReminderDays] = useState(
    String(initialData.policy.reminderDays)
  );
  const [policyIncludeAudit, setPolicyIncludeAudit] = useState(
    initialData.policy.includeAuditLogs
  );
  const [policyNotes, setPolicyNotes] = useState(initialData.policy.notes);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Restore Workflow State
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreFileSizeKb, setRestoreFileSizeKb] = useState(0);
  const [parsedBackupDoc, setParsedBackupDoc] = useState<unknown | null>(null);
  const [restoreValidation, setRestoreValidation] =
    useState<BackupValidationPayload | null>(null);
  const [restoreSelectedTables, setRestoreSelectedTables] = useState<string[]>(
    []
  );
  const [restoreMode, setRestoreMode] = useState<'MERGE' | 'REPLACE'>('MERGE');
  const [allowUnverifiedChecksum, setAllowUnverifiedChecksum] = useState(false);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [restoreConfirmInput, setRestoreConfirmInput] = useState('');

  // Export Filters
  const [exportSearch, setExportSearch] = useState('');
  const [exportCategory, setExportCategory] = useState<string>('ALL');
  const [exportFromDate, setExportFromDate] = useState('');
  const [exportToDate, setExportToDate] = useState('');
  const [csvHeadersMode, setCsvHeadersMode] = useState<'arabic' | 'english'>(
    'arabic'
  );

  // Import Wizard State
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importModule, setImportModule] =
    useState<ImportableModuleKey>('patients');
  const [importDuplicatePolicy, setImportDuplicatePolicy] = useState<
    'SKIP' | 'UPDATE'
  >('SKIP');
  const [importFileName, setImportFileName] = useState('');
  const [importFileText, setImportFileText] = useState('');
  const [importFileFormat, setImportFileFormat] = useState<'csv' | 'json'>(
    'csv'
  );
  const [importPreview, setImportPreview] =
    useState<ImportResultPayload | null>(null);
  const [importRowFilter, setImportRowFilter] = useState<
    'ALL' | 'NEW' | 'DUPLICATE' | 'ERROR'
  >('ALL');

  // Audit Tab Filter
  const [tableSearch, setTableSearch] = useState('');

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
  }, []);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management', { headers });
      const json = await res.json();
      if (res.ok) {
        setData(json);
      }
    } catch {
      // silent refresh fallback
    } finally {
      setRefreshing(false);
    }
  }, []);

  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const unsub = onAnyAuthStateChanged((user) => {
      if (user) {
        refreshDashboard();
      }
    });
    return () => unsub();
  }, [refreshDashboard]);

  const backupStatusInfo = useMemo(() => {
    if (data.policy.frequency === 'MANUAL') {
      return { overdue: false, label: 'يدوي حسب الطلب' };
    }
    if (!data.policy.lastBackupAt) {
      return {
        overdue: true,
        label: 'لم يتم إنشاء نسخة احتياطية بعد — يوصى بأخذ نسخة الآن',
      };
    }
    if (nowMs === null) {
      return { overdue: false, label: 'تم حفظ آخر نسخة احتياطية' };
    }
    const lastMs = new Date(data.policy.lastBackupAt).getTime();
    const daysSince = Math.max(
      0,
      Math.floor((nowMs - lastMs) / (1000 * 60 * 60 * 24))
    );
    if (daysSince >= data.policy.reminderDays) {
      return {
        overdue: true,
        label: `مرّ ${daysSince} يوم على آخر نسخة احتياطية (الحد المحدد: ${data.policy.reminderDays} أيام)`,
      };
    }
    return {
      overdue: false,
      label: `محدّثة (منذ ${daysSince === 0 ? 'أقل من يوم' : `${daysSince} يوم`})`,
    };
  }, [data.policy, nowMs]);

  // --------------------------------------------------------------------------
  // BACKUP DOWNLOAD HANDLERS
  // --------------------------------------------------------------------------
  const handleDownloadBackup = async (selective?: string[]) => {
    const key = selective ? 'backup:selective' : 'backup:full';
    setBusyAction(key);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams({ kind: 'backup' });
      if (selective && selective.length > 0) {
        params.set('tables', selective.join(','));
      } else if (data.policy.includeAuditLogs) {
        params.set('includeAuditLogs', 'true');
      }

      const res = await fetch(
        `/api/settings/data-management/export?${params.toString()}`,
        { headers }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast('error', err?.error || 'تعذر إنشاء النسخة الاحتياطية');
        return;
      }

      const blob = await res.blob();
      const today = new Date().toISOString().slice(0, 10);
      const filename = selective
        ? `medical-erp-selective-backup-${today}.json`
        : `medical-erp-full-backup-${today}.json`;

      triggerBrowserDownload(blob, filename);
      setSelectiveModalOpen(false);
      showToast(
        'success',
        'تم إنشاء وتحميل ملف النسخة الاحتياطية بنجاح (مؤمّن ببصمة SHA-256)'
      );
      await refreshDashboard();
      router.refresh();
    } catch {
      showToast('error', 'حدث خطأ أثناء الاتصال بالخادم لتنزيل النسخة');
    } finally {
      setBusyAction(null);
    }
  };

  const openPolicyModal = () => {
    setPolicyFreq(data.policy.frequency);
    setPolicyReminderDays(String(data.policy.reminderDays));
    setPolicyIncludeAudit(data.policy.includeAuditLogs);
    setPolicyNotes(data.policy.notes);
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          frequency: policyFreq,
          reminderDays: Math.max(1, Math.min(90, Number(policyReminderDays) || 7)),
          includeAuditLogs: policyIncludeAudit,
          notes: policyNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json?.error || 'تعذر حفظ سياسة النسخ الاحتياطي');
        return;
      }
      setData(json);
      setPolicyModalOpen(false);
      showToast('success', 'تم تحديث سياسة وجدولة التذكير بالنسخ الاحتياطي بنجاح');
    } catch {
      showToast('error', 'حدث خطأ أثناء حفظ الإعدادات');
    } finally {
      setSavingPolicy(false);
    }
  };

  // --------------------------------------------------------------------------
  // RESTORE HANDLERS
  // --------------------------------------------------------------------------
  const handleSelectRestoreFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setRestoreValidation(null);
    setParsedBackupDoc(null);
    setRestoreFileName(file.name);
    setRestoreFileSizeKb(Math.max(1, Math.round(file.size / 1024)));
    setAllowUnverifiedChecksum(false);

    if (file.size > 15 * 1024 * 1024) {
      showToast('error', 'حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح (15 ميجابايت)');
      return;
    }

    setBusyAction('restore:validate');
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const parsed = JSON.parse(text);
      setParsedBackupDoc(parsed);

      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'validate',
          backup: parsed,
          fileName: file.name,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json?.error || 'ملف النسخة الاحتياطية غير صالح');
        return;
      }
      const val = json.validation as BackupValidationPayload;
      setRestoreValidation(val);
      setRestoreSelectedTables(val.tables.map((t) => t.key));
      showToast(
        'success',
        val.checksumVerified
          ? 'تم التحقق من سلامة النسخة الاحتياطية بنجاح (بصمة SHA-256 متطابقة)'
          : 'تمت قراءة النسخة الاحتياطية بنجاح — يرجى مراجعة التنبيهات قبل الاستعادة'
      );
    } catch {
      showToast('error', 'تعذر قراءة الملف — تأكد أنه ملف نسخة احتياطية بصيغة JSON');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExecuteRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedBackupDoc || restoreSelectedTables.length === 0) return;
    if (restoreConfirmInput.trim() !== 'استعادة') {
      showToast('error', 'يرجى كتابة كلمة "استعادة" للمتابعة');
      return;
    }

    setBusyAction('restore:run');
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'restore',
          backup: parsedBackupDoc,
          fileName: restoreFileName || undefined,
          mode: restoreMode,
          selectedTables: restoreSelectedTables,
          allowUnverifiedChecksum,
          confirmPhrase: restoreConfirmInput.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json?.error || 'تعذر تنفيذ استعادة النسخة الاحتياطية');
        return;
      }

      if (json.dashboard) setData(json.dashboard);
      setRestoreConfirmOpen(false);
      setRestoreConfirmInput('');
      setRestoreValidation(null);
      setParsedBackupDoc(null);
      setRestoreFileName('');
      if (restoreInputRef.current) restoreInputRef.current.value = '';

      showToast(
        'success',
        `تمت استعادة البيانات بنجاح (${json.summary?.restoredRecords ?? 0} سجل في ${json.summary?.restoredTables ?? 0} جدول)`
      );
      router.refresh();
    } catch {
      showToast('error', 'حدث خطأ أثناء استعادة البيانات');
    } finally {
      setBusyAction(null);
    }
  };

  // --------------------------------------------------------------------------
  // MODULE EXPORT HANDLERS
  // --------------------------------------------------------------------------
  const handleExportModule = async (
    moduleKey: DataModuleKey,
    format: 'csv' | 'json'
  ) => {
    setBusyAction(`export:${moduleKey}:${format}`);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams({
        kind: 'module',
        module: moduleKey,
        format,
        headers: csvHeadersMode,
      });
      if (exportFromDate) params.set('from', exportFromDate);
      if (exportToDate) params.set('to', exportToDate);

      const res = await fetch(
        `/api/settings/data-management/export?${params.toString()}`,
        { headers }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast('error', err?.error || 'تعذر تصدير البيانات');
        return;
      }

      const blob = await res.blob();
      const today = new Date().toISOString().slice(0, 10);
      triggerBrowserDownload(blob, `${moduleKey}-${today}.${format}`);
      showToast(
        'success',
        `تم تصدير الملف (${format.toUpperCase()}) بنجاح`
      );
      await refreshDashboard();
    } catch {
      showToast('error', 'حدث خطأ أثناء التصدير');
    } finally {
      setBusyAction(null);
    }
  };

  // --------------------------------------------------------------------------
  // IMPORT WIZARD HANDLERS
  // --------------------------------------------------------------------------
  const selectedImportDef = useMemo(
    () =>
      IMPORTABLE_MODULES.find((m) => m.key === importModule) ||
      IMPORTABLE_MODULES[0],
    [importModule]
  );

  const handleDownloadTemplate = () => {
    const csv = buildImportTemplateCsv(importModule);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerBrowserDownload(blob, `template-${importModule}.csv`);
    showToast('success', `تم تنزيل نموذج الاستيراد لقسم ${selectedImportDef.label}`);
  };

  const handleSelectImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setImportPreview(null);
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', 'حجم الملف يتجاوز الحد المسموح (10 ميجابايت)');
      return;
    }

    try {
      if (isExcelFileName(file.name)) {
        const { rows, sheetName } = await readSpreadsheetToGrid(file, 5000);
        const csvText = gridToCsvText(rows);
        setImportFileName(file.name);
        setImportFileText(csvText);
        setImportFileFormat('csv');
        const dataRowCount = Math.max(0, rows.length - 1);
        showToast(
          'success',
          `تمت قراءة ملف الإكسيل بنجاح${sheetName ? ` (${sheetName})` : ''}: ${dataRowCount} صف جاهز للفحص والمعاينة`
        );
        return;
      }

      const buf = await file.arrayBuffer();
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('\uFFFD')) {
        try {
          text = new TextDecoder('windows-1256').decode(buf);
        } catch {
          // Keep UTF-8 text if windows-1256 decoder is unavailable
        }
      }
      const isJson = file.name.toLowerCase().endsWith('.json');
      setImportFileName(file.name);
      setImportFileText(text);
      setImportFileFormat(isJson ? 'json' : 'csv');
    } catch (err) {
      setImportFileName('');
      setImportFileText('');
      showToast(
        'error',
        err instanceof Error ? err.message : 'تعذر قراءة الملف المحدد'
      );
    }
  };

  const handleRunImport = async (dryRun: boolean) => {
    if (!importFileText.trim()) {
      showToast('error', 'يرجى اختيار ملف Excel أو CSV أو JSON أولاً');
      return;
    }
    setBusyAction(dryRun ? 'import:preview' : 'import:commit');
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/settings/data-management/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          module: importModule,
          fileText: importFileText,
          fileFormat: importFileFormat,
          duplicatePolicy: importDuplicatePolicy,
          dryRun,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('error', json?.error || 'تعذر معالجة ملف الاستيراد');
        return;
      }

      const result = json.result as ImportResultPayload;
      setImportPreview(result);
      setImportRowFilter('ALL');

      if (dryRun) {
        showToast(
          'success',
          `تم فحص ${result.totalRows} صف: ${result.validNewCount} جديد · ${result.duplicateCount} مكرر · ${result.errorCount} خطأ`
        );
      } else {
        showToast(
          'success',
          `تم الاستيراد بنجاح — أُضيف ${result.insertedCount} · تم تحديث ${result.updatedCount} · تم تخطي ${result.skippedCount}`
        );
        await refreshDashboard();
        router.refresh();
      }
    } catch {
      showToast('error', 'حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setBusyAction(null);
    }
  };

  // Filtered lists
  const filteredExportModules = useMemo(() => {
    const q = exportSearch.trim().toLowerCase();
    return DATA_MODULE_DEFINITIONS.filter((m) => {
      if (exportCategory !== 'ALL' && m.category !== exportCategory) return false;
      if (q) {
        const hay = `${m.label} ${m.description} ${m.categoryLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [exportSearch, exportCategory]);

  const filteredPreviewRows = useMemo(() => {
    if (!importPreview) return [];
    return importPreview.rows.filter((r) => {
      if (importRowFilter === 'NEW') return r.status === 'NEW';
      if (importRowFilter === 'DUPLICATE')
        return r.status === 'DUPLICATE_SKIP' || r.status === 'DUPLICATE_UPDATE';
      if (importRowFilter === 'ERROR') return r.status === 'ERROR';
      return true;
    });
  }, [importPreview, importRowFilter]);

  const filteredTableStats = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return data.tableStats.filter((t) => {
      if (!q) return true;
      return `${t.label} ${t.category} ${t.key}`.toLowerCase().includes(q);
    });
  }, [data.tableStats, tableSearch]);

  return (
    <div className="p-4 sm:p-6 md:p-8 w-full space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Database className="w-6 h-6 text-[#0284c7]" />
            قاعدة البيانات
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            تصدير بيانات الأقسام بصيغة Excel/CSV وJSON، استيراد جماعي بالمعاينة المسبقة، ونسخ احتياطي كامل مؤمّن ببصمة تحقق
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={refreshDashboard}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            تحديث
          </button>

          {data.canBackup && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDownloadBackup()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <HardDriveDownload className="w-4 h-4" />
              {busyAction === 'backup:full'
                ? 'جاري تجهيز النسخة...'
                : 'نسخة احتياطية كاملة'}
            </button>
          )}
        </div>
      </div>

      {/* Overdue Backup Notice */}
      {backupStatusInfo.overdue && data.canBackup && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-semibold">{backupStatusInfo.label}</span>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => handleDownloadBackup()}
            className="text-xs font-bold text-amber-900 underline underline-offset-4 hover:text-amber-700 whitespace-nowrap cursor-pointer"
          >
            إنشاء نسخة الآن
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold text-slate-500">
            إجمالي السجلات بقاعدة البيانات
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
            {data.totalRecords.toLocaleString('en-US')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            موزعة على {data.totalTables} جدولاً تشغيلياً
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold text-slate-500">
            الجداول النشطة حالياً
          </div>
          <div className="text-2xl font-bold text-[#0284c7] font-mono tabular-nums mt-2">
            {data.activeTablesCount}{' '}
            <span className="text-sm font-normal text-slate-400">
              / {data.totalTables}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            تحتوي على بيانات مسجلة فعلياً
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold text-slate-500">
            آخر نسخة احتياطية
          </div>
          <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-2 truncate">
            {formatBackupDateLabel(data.policy.lastBackupAt)}
          </div>
          <div className="text-xs text-slate-500 mt-1 truncate">
            {data.policy.lastBackupBy
              ? `بواسطة ${data.policy.lastBackupBy} · ${data.policy.lastBackupRecords.toLocaleString('en-US')} سجل`
              : 'لم يتم تنزيل نسخة بعد'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-semibold text-slate-500">
            سياسة النسخ والتنبيه
          </div>
          <div className="text-xl font-bold text-slate-900 mt-2">
            {FREQUENCY_LABELS[data.policy.frequency]}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {data.policy.frequency === 'MANUAL'
              ? 'بدون تذكير تلقائي'
              : `تنبيه كل ${data.policy.reminderDays} أيام`}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('BACKUP')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'BACKUP'
              ? 'border-[#0284c7] text-[#0284c7]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          النسخ الاحتياطي والاستعادة
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('EXPORT')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'EXPORT'
              ? 'border-[#0284c7] text-[#0284c7]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Download className="w-4 h-4" />
          تصدير البيانات (Excel / JSON)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('IMPORT')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'IMPORT'
              ? 'border-[#0284c7] text-[#0284c7]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Upload className="w-4 h-4" />
          استيراد البيانات
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DOCTOR_SCHEDULE')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'DOCTOR_SCHEDULE'
              ? 'border-[#0284c7] text-[#0284c7]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          استيراد جدول الأطباء (PDF / صورة / Excel)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('AUDIT')}
          className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'AUDIT'
              ? 'border-[#0284c7] text-[#0284c7]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          سجل العمليات والجداول
        </button>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: BACKUP & RESTORE                                             */}
      {/* =================================================================== */}
      {activeTab === 'BACKUP' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Backup Creation & Policy */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                إنشاء نسخة احتياطية من قاعدة البيانات
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                تحتوي النسخة على جميع جداول المركز بصيغة JSON منظمة ومختومة ببصمة SHA-256 للتحقق من سلامتها، مع استبعاد كلمات المرور تلقائياً.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!data.canBackup || busyAction !== null}
                onClick={() => handleDownloadBackup()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <HardDriveDownload className="w-4 h-4" />
                {busyAction === 'backup:full'
                  ? 'جاري التنزيل...'
                  : 'تحميل نسخة كاملة الآن'}
              </button>

              <button
                type="button"
                disabled={!data.canBackup || busyAction !== null}
                onClick={() => setSelectiveModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                نسخة مخصصة لجداول محددة
              </button>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    سياسة النسخ والتذكير الدوري
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>التكرار: {FREQUENCY_LABELS[data.policy.frequency]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      سجلات التدقيق:{' '}
                      {data.policy.includeAuditLogs ? 'مضمّنة' : 'مستبعدة'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{backupStatusInfo.label}</span>
                  </div>
                </div>

                {data.canBackup && (
                  <button
                    type="button"
                    onClick={openPolicyModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    تعديل السياسة
                  </button>
                )}
              </div>

              {data.policy.notes && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3.5 py-2.5">
                  ملاحظة الحفظ: {data.policy.notes}
                </p>
              )}
            </div>
          </div>

          {/* Restore From Backup */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                استعادة النظام من نسخة احتياطية
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                ارفع ملف النسخة الاحتياطية (JSON) لفحصه والتحقق من بصمة SHA-256 ومقارنة السجلات قبل تنفيذ الاستعادة داخل معاملة قاعدة بيانات آمنة.
              </p>
            </div>

            {!data.canRestore ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
                استعادة النسخ الاحتياطية متاحة لمدير النظام العام (Super Admin) فقط لحماية البيانات التشغيلية والمالية.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleSelectRestoreFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => restoreInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <HardDriveUpload className="w-4 h-4" />
                    {busyAction === 'restore:validate'
                      ? 'جاري الفحص والتحقق...'
                      : 'اختيار ملف نسخة احتياطية (JSON)'}
                  </button>
                  {restoreFileName && (
                    <div className="text-xs text-slate-600 truncate">
                      <span className="font-semibold text-slate-800">
                        {restoreFileName}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-slate-400">
                        ({restoreFileSizeKb} KB)
                      </span>
                    </div>
                  )}
                </div>

                {restoreValidation && (
                  <div className="space-y-4 border-t border-slate-100 pt-4">
                    {/* Verification Summary */}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 text-slate-700">
                        <span
                          className={`font-bold ${
                            restoreValidation.checksumVerified
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {restoreValidation.checksumVerified
                            ? 'بصمة SHA-256 متطابقة وموثّقة'
                            : 'بصمة SHA-256 غير مطابقة'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>المركز: {restoreValidation.centerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {restoreValidation.totalRecords.toLocaleString('en-US')} سجل
                        </span>
                      </div>
                      <div className="text-slate-500">
                        تاريخ النسخة:{' '}
                        <span className="font-mono tabular-nums">
                          {formatBackupDateLabel(restoreValidation.createdAt)}
                        </span>{' '}
                        · أنشأها: {restoreValidation.createdBy}
                      </div>
                    </div>

                    {restoreValidation.warnings.length > 0 && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1.5 text-xs text-amber-900">
                        {restoreValidation.warnings.map((w, idx) => (
                          <div key={idx}>{w}</div>
                        ))}
                        {!restoreValidation.checksumVerified && (
                          <label className="flex items-center gap-2 pt-1 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowUnverifiedChecksum}
                              onChange={(e) =>
                                setAllowUnverifiedChecksum(e.target.checked)
                              }
                              className="w-4 h-4 accent-amber-600"
                            />
                            أتحمل مسؤولية الاستعادة من ملف لم تطابق بصمته الرقمية
                          </label>
                        )}
                      </div>
                    )}

                    {/* Table Selection & Diff */}
                    <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                      <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-600 sticky top-0">
                        <span>الجداول المضمّنة ({restoreSelectedTables.length}/{restoreValidation.tables.length})</span>
                        <button
                          type="button"
                          onClick={() =>
                            setRestoreSelectedTables((prev) =>
                              prev.length === restoreValidation.tables.length
                                ? []
                                : restoreValidation.tables.map((t) => t.key)
                            )
                          }
                          className="text-[#0284c7] hover:underline cursor-pointer"
                        >
                          {restoreSelectedTables.length ===
                          restoreValidation.tables.length
                            ? 'إلغاء تحديد الكل'
                            : 'تحديد الكل'}
                        </button>
                      </div>
                      {restoreValidation.tables.map((t) => {
                        const checked = restoreSelectedTables.includes(t.key);
                        return (
                          <label
                            key={t.key}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setRestoreSelectedTables((prev) =>
                                    prev.includes(t.key)
                                      ? prev.filter((k) => k !== t.key)
                                      : [...prev, t.key]
                                  )
                                }
                                className="w-3.5 h-3.5 accent-[#0284c7]"
                              />
                              <span className="font-semibold text-slate-800">
                                {t.label}
                              </span>
                            </div>
                            <div className="font-mono tabular-nums text-slate-500">
                              النسخة: <strong className="text-slate-900">{t.backupCount}</strong>{' '}
                              · الحالي: {t.currentCount}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {/* Restore Mode */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRestoreMode('MERGE')}
                        className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                          restoreMode === 'MERGE'
                            ? 'border-[#0284c7] bg-sky-50/50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">
                          دمج آمن (موصى به)
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          يضيف السجلات الناقصة ويحدّث المطابقة دون حذف البيانات الأحدث
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setRestoreMode('REPLACE')}
                        className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                          restoreMode === 'REPLACE'
                            ? 'border-rose-500 bg-rose-50/50 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold text-rose-700">
                          استبدال الجداول المحددة
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          يمسح الجداول التشغيلية المختارة ويستعيد النسخة حرفياً (يحفظ حسابك)
                        </div>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={
                        restoreSelectedTables.length === 0 ||
                        (!restoreValidation.checksumVerified &&
                          !allowUnverifiedChecksum)
                      }
                      onClick={() => {
                        setRestoreConfirmInput('');
                        setRestoreConfirmOpen(true);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
                    >
                      متابعة لتأكيد الاستعادة ({restoreSelectedTables.length} جدول)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Google Drive Daily Backup Card */}
          <GoogleDriveBackupCard
            canBackup={data.canBackup}
            onBackupUploaded={refreshDashboard}
          />
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MODULE EXPORT                                                */}
      {/* =================================================================== */}
      {activeTab === 'EXPORT' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={exportSearch}
                  onChange={(e) => setExportSearch(e.target.value)}
                  placeholder="ابحث باسم القسم أو البيانات المطلوب تصديرها..."
                  className="w-full pr-10 pl-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 outline-none focus:border-[#0284c7]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-semibold">من:</span>
                  <input
                    type="date"
                    value={exportFromDate}
                    onChange={(e) => setExportFromDate(e.target.value)}
                    className="border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono text-slate-700 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-semibold">إلى:</span>
                  <input
                    type="date"
                    value={exportToDate}
                    onChange={(e) => setExportToDate(e.target.value)}
                    className="border border-slate-200 rounded-xl px-2.5 py-1.5 font-mono text-slate-700 outline-none focus:border-[#0284c7]"
                  />
                </div>
                <select
                  value={csvHeadersMode}
                  onChange={(e) =>
                    setCsvHeadersMode(e.target.value as 'arabic' | 'english')
                  }
                  className="border border-slate-200 rounded-xl px-3 py-1.5 bg-white text-slate-700 font-semibold outline-none focus:border-[#0284c7]"
                >
                  <option value="arabic">عناوين أعمدة عربية (للعرض والطباعة)</option>
                  <option value="english">عناوين أعمدة تقنية (لإعادة الاستيراد)</option>
                </select>
              </div>
            </div>

            {/* Category Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL', label: 'الكل' },
                { id: 'CLINICAL', label: 'العيادات والمرضى' },
                { id: 'FINANCE', label: 'الحسابات والمالية' },
                { id: 'INVENTORY', label: 'المخزن والتجهيزات' },
                { id: 'HR', label: 'الموارد البشرية' },
                { id: 'SYSTEM', label: 'الإدارة والامتثال' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setExportCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    exportCategory === cat.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="py-3 px-5">القسم والوصف</th>
                  <th className="py-3 px-4">التصنيف</th>
                  <th className="py-3 px-4 text-center">عدد السجلات</th>
                  <th className="py-3 px-5 text-left">تصدير فوري</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExportModules.map((mod) => {
                  const count = data.tableCounts[mod.key] ?? 0;
                  const csvBusy = busyAction === `export:${mod.key}:csv`;
                  const jsonBusy = busyAction === `export:${mod.key}:json`;
                  return (
                    <tr key={mod.key} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-slate-900">{mod.label}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {mod.description}
                          {mod.supportsDateRange ? ' · يدعم التصفية بالتاريخ' : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {mod.categoryLabel}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono tabular-nums font-bold text-slate-800">
                        {count.toLocaleString('en-US')}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleExportModule(mod.key, 'csv')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            {csvBusy ? '...' : 'Excel / CSV'}
                          </button>

                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleExportModule(mod.key, 'json')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <FileJson className="w-3.5 h-3.5" />
                            {jsonBusy ? '...' : 'JSON'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: GUIDED IMPORT WIZARD                                         */}
      {/* =================================================================== */}
      {activeTab === 'IMPORT' && (
        <div className="space-y-6">
          {!data.canImport ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-sm text-slate-600">
              ليس لديك صلاحية استيراد البيانات إلى قاعدة النظام.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    معالج الاستيراد الجماعي (CSV / JSON)
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    اختر القسم وحمّل النموذج الجاهز، ثم ارفع ملفك لمعاينة الصفوف الجديدة والمكررة والأخطاء قبل حفظ أي بيانات.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  تحميل نموذج CSV لقسم {selectedImportDef.label}
                </button>
              </div>

              {/* Step 1 & 2 Controls */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    1. القسم المستهدف
                  </label>
                  <select
                    value={importModule}
                    onChange={(e) => {
                      setImportModule(e.target.value as ImportableModuleKey);
                      setImportPreview(null);
                    }}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  >
                    {IMPORTABLE_MODULES.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    2. التعامل مع السجلات المكررة
                  </label>
                  <select
                    value={importDuplicatePolicy}
                    onChange={(e) => {
                      setImportDuplicatePolicy(
                        e.target.value as 'SKIP' | 'UPDATE'
                      );
                      setImportPreview(null);
                    }}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                  >
                    <option value="SKIP">تخطي السجلات المكررة (آمن)</option>
                    <option value="UPDATE">تحديث بيانات السجلات الموجودة</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    3. ملف البيانات (Excel / CSV / JSON)
                  </label>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/json"
                    onChange={handleSelectImportFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="w-full py-2.5 px-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors truncate cursor-pointer"
                  >
                    <Upload className="w-4 h-4 shrink-0 text-[#0284c7]" />
                    <span className="truncate">
                      {importFileName || 'اختر ملف Excel (.xlsx) أو CSV أو JSON'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Column Requirements Helper */}
              <div className="bg-slate-50 rounded-xl p-4 text-xs text-slate-600 space-y-1.5">
                <div className="font-bold text-slate-800">
                  الأعمدة المدعومة لقسم {selectedImportDef.label} (يقبل العناوين والأرقام بالعربية أو الإنجليزية):
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {selectedImportDef.columns.map((c, idx) => (
                    <span key={c.key}>
                      <span className={c.required ? 'font-bold text-slate-900' : ''}>
                        {c.label}
                        {c.required ? ' *' : ''}
                      </span>
                      {idx < selectedImportDef.columns.length - 1 ? ' ·' : ''}
                    </span>
                  ))}
                </div>
                {selectedImportDef.uniqueHint && (
                  <div className="text-[11px] text-slate-500">
                    {selectedImportDef.uniqueHint}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={!importFileText || busyAction !== null}
                  onClick={() => handleRunImport(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <Search className="w-4 h-4" />
                  {busyAction === 'import:preview'
                    ? 'جاري الفحص...'
                    : 'فحص ومعاينة قبل الاستيراد'}
                </button>

                {importPreview &&
                  importPreview.dryRun &&
                  (importPreview.validNewCount > 0 ||
                    (importDuplicatePolicy === 'UPDATE' &&
                      importPreview.duplicateCount > 0)) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleRunImport(false)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {busyAction === 'import:commit'
                        ? 'جاري التنفيذ...'
                        : 'تأكيد وتنفيذ الاستيراد الفعلي'}
                    </button>
                  )}
              </div>

              {/* Preview / Result Table */}
              {importPreview && (
                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                      <span className="text-slate-700 font-mono tabular-nums">
                        الإجمالي: {importPreview.totalRows}
                      </span>
                      <span className="text-emerald-700 font-mono tabular-nums">
                        جديد: {importPreview.validNewCount}
                      </span>
                      <span className="text-amber-700 font-mono tabular-nums">
                        مكرر: {importPreview.duplicateCount}
                      </span>
                      <span className="text-rose-700 font-mono tabular-nums">
                        أخطاء: {importPreview.errorCount}
                      </span>
                      {!importPreview.dryRun && (
                        <span className="text-[#0284c7] font-mono tabular-nums">
                          تمت إضافته: {importPreview.insertedCount} · تم تحديثه:{' '}
                          {importPreview.updatedCount}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {[
                        { id: 'ALL', label: 'الكل' },
                        { id: 'NEW', label: 'جديد' },
                        { id: 'DUPLICATE', label: 'مكرر' },
                        { id: 'ERROR', label: 'أخطاء' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            setImportRowFilter(
                              f.id as 'ALL' | 'NEW' | 'DUPLICATE' | 'ERROR'
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            importRowFilter === f.id
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-80 overflow-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3 w-16">الصف</th>
                          <th className="py-2.5 px-3">الحالة</th>
                          <th className="py-2.5 px-3">البيانات المقروءة</th>
                          <th className="py-2.5 px-3">التفاصيل</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPreviewRows.map((row) => (
                          <tr key={`${row.rowNumber}-${row.status}`}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                              #{row.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-bold whitespace-nowrap">
                              {row.status === 'NEW' && (
                                <span className="text-emerald-700">جديد</span>
                              )}
                              {row.status === 'DUPLICATE_SKIP' && (
                                <span className="text-amber-700">مكرر (تخطي)</span>
                              )}
                              {row.status === 'DUPLICATE_UPDATE' && (
                                <span className="text-[#0284c7]">مكرر (تحديث)</span>
                              )}
                              {row.status === 'ERROR' && (
                                <span className="text-rose-700">خطأ</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {Object.values(row.preview)
                                .filter(Boolean)
                                .join(' · ')}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {row.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3B: SMART DOCTORS SCHEDULE IMPORTER                             */}
      {/* =================================================================== */}
      {activeTab === 'DOCTOR_SCHEDULE' && (
        <DoctorScheduleImporter
          canImport={data.canImport}
          onImported={() => void refreshDashboard()}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 4: AUDIT LOG & LIVE DATABASE TABLES                             */}
      {/* =================================================================== */}
      {activeTab === 'AUDIT' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Recent Backup/Import/Export History */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                سجل عمليات النسخ والاستيراد والتصدير
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                آخر 25 عملية مسجلة تلقائياً في سجل التدقيق
              </p>
            </div>

            {data.recentLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                لا توجد عمليات نسخ أو استيراد أو تصدير مسجلة حتى الآن.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {data.recentLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0284c7]">
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatBackupDateLabel(log.createdAt)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800">
                      {log.summary}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      المنفّذ: {log.actorName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live PostgreSQL Tables Inventory */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  جرد جداول قاعدة البيانات
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  الأعداد الحية للسجلات داخل PostgreSQL
                </p>
              </div>
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="بحث في الجداول..."
                className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-[#0284c7]"
              />
            </div>

            <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
              {filteredTableStats.map((st) => (
                <div
                  key={st.key}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                >
                  <div>
                    <span className="font-bold text-slate-800">{st.label}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-500">{st.category}</span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {st.count.toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 1: SELECTIVE BACKUP                                           */}
      {/* =================================================================== */}
      {selectiveModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                تخصيص الجداول في النسخة الاحتياطية
              </h3>
              <button
                type="button"
                onClick={() => setSelectiveModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-semibold">
                  المحدد: {selectedBackupTables.length} من {data.tableStats.length} جدول
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBackupTables(data.tableStats.map((t) => t.key))
                    }
                    className="text-[#0284c7] font-semibold hover:underline cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBackupTables([])}
                    className="text-slate-500 font-semibold hover:underline cursor-pointer"
                  >
                    إلغاء الكل
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {data.tableStats.map((t) => {
                  const checked = selectedBackupTables.includes(t.key);
                  return (
                    <label
                      key={t.key}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedBackupTables((prev) =>
                              prev.includes(t.key)
                                ? prev.filter((k) => k !== t.key)
                                : [...prev, t.key]
                            )
                          }
                          className="w-4 h-4 accent-[#0284c7]"
                        />
                        <span className="font-semibold text-slate-800">
                          {t.label}
                        </span>
                        <span className="text-slate-400">· {t.category}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-600">
                        {t.count.toLocaleString('en-US')}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectiveModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={
                    selectedBackupTables.length === 0 || busyAction !== null
                  }
                  onClick={() => handleDownloadBackup(selectedBackupTables)}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'backup:selective'
                    ? 'جاري التنزيل...'
                    : `تنزيل النسخة (${selectedBackupTables.length} جدول)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: BACKUP POLICY SETTINGS                                     */}
      {/* =================================================================== */}
      {policyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                إعدادات سياسة النسخ الاحتياطي
              </h3>
              <button
                type="button"
                onClick={() => setPolicyModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePolicy} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  دورية التذكير بالنسخ الاحتياطي
                </label>
                <select
                  value={policyFreq}
                  onChange={(e) => {
                    const next = e.target
                      .value as BackupPolicyConfig['frequency'];
                    setPolicyFreq(next);
                    if (next === 'DAILY') setPolicyReminderDays('1');
                    if (next === 'WEEKLY') setPolicyReminderDays('7');
                    if (next === 'MONTHLY') setPolicyReminderDays('30');
                  }}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white text-slate-800 outline-none focus:border-[#0284c7]"
                >
                  <option value="DAILY">يومي (كل 24 ساعة)</option>
                  <option value="WEEKLY">أسبوعي (كل 7 أيام)</option>
                  <option value="MONTHLY">شهري (كل 30 يوماً)</option>
                  <option value="MANUAL">يدوي فقط بدون تنبيه</option>
                </select>
              </div>

              {policyFreq !== 'MANUAL' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تنبيه التأخير بعد عدد أيام
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={policyReminderDays}
                    onChange={(e) => setPolicyReminderDays(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono tabular-nums text-slate-800 outline-none focus:border-[#0284c7]"
                  />
                </div>
              )}

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    تضمين سجل التدقيق وسجل الحذف في النسخة الكاملة
                  </div>
                  <div className="text-[11px] text-slate-500">
                    يزيد حجم النسخة قليلاً لكنه يحفظ التاريخ الرقابي كاملاً
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={policyIncludeAudit}
                  onChange={(e) => setPolicyIncludeAudit(e.target.checked)}
                  className="w-4 h-4 accent-[#0284c7]"
                />
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات مكان الحفظ أو المسؤول
                </label>
                <textarea
                  rows={2}
                  value={policyNotes}
                  onChange={(e) => setPolicyNotes(e.target.value)}
                  placeholder="مثال: تُحفظ النسخة الأسبوعية على Google Drive للإدارة..."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0284c7] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPolicyModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingPolicy}
                  className="px-5 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingPolicy ? 'جاري الحفظ...' : 'حفظ السياسة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 3: FINAL RESTORE CONFIRMATION                                 */}
      {/* =================================================================== */}
      {restoreConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                تأكيد استعادة النسخة الاحتياطية
              </h3>
              <button
                type="button"
                onClick={() => setRestoreConfirmOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleExecuteRestore} className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                أنت على وشك تنفيذ استعادة بنمط{' '}
                <strong>
                  {restoreMode === 'REPLACE'
                    ? 'استبدال الجداول المحددة'
                    : 'دمج آمن (Upsert)'}
                </strong>{' '}
                لعدد{' '}
                <strong className="font-mono tabular-nums">
                  {restoreSelectedTables.length}
                </strong>{' '}
                جدول. يوصى بشدة بتنزيل نسخة احتياطية حالية أولاً قبل المتابعة.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  اكتب كلمة <span className="text-rose-700">استعادة</span> للتأكيد:
                </label>
                <input
                  type="text"
                  value={restoreConfirmInput}
                  onChange={(e) => setRestoreConfirmInput(e.target.value)}
                  placeholder="استعادة"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRestoreConfirmOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={
                    restoreConfirmInput.trim() !== 'استعادة' ||
                    busyAction !== null
                  }
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  {busyAction === 'restore:run'
                    ? 'جاري الاستعادة...'
                    : 'تنفيذ الاستعادة الآن'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
