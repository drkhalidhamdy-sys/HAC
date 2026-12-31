'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  isExcelFileName,
  readSpreadsheetToGrid,
} from '@/lib/excel-import';
import {
  buildDoctorScheduleTemplateCsv,
  formatScheduleTime12Ar,
  parseCsvToMatrix,
  SCHEDULE_DAY_LABELS,
  type DbDoctorOption,
  type DbSpecialtyOption,
  type ExtractedDoctorScheduleRow,
} from '@/lib/schedule-import';

interface DoctorScheduleImporterProps {
  canImport: boolean;
  onImported?: () => void;
}

interface CommitSummary {
  updatedDoctorsCount: number;
  createdDoctorsCount: number;
  createdSpecialtiesCount: number;
  skippedCount: number;
  totalShiftsSaved: number;
}

export default function DoctorScheduleImporter({
  canImport,
  onImported,
}: DoctorScheduleImporterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dbDoctors, setDbDoctors] = useState<DbDoctorOption[]>([]);
  const [dbSpecialties, setDbSpecialties] = useState<DbSpecialtyOption[]>([]);
  const [aiPdfSupported, setAiPdfSupported] = useState<boolean>(true);
  const [loadingContext, setLoadingContext] = useState(true);

  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [rows, setRows] = useState<ExtractedDoctorScheduleRow[]>([]);
  const [scheduleMode, setScheduleMode] = useState<'REPLACE' | 'MERGE'>(
    'REPLACE'
  );
  const [applyLeaveStatus, setApplyLeaveStatus] = useState(true);
  const [filterMode, setFilterMode] = useState<
    'ALL' | 'MATCHED' | 'NEW' | 'SKIP'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [commitSummary, setCommitSummary] = useState<CommitSummary | null>(
    null
  );

  const loadContext = useCallback(async () => {
    setLoadingContext(true);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch(
        '/api/settings/data-management/doctor-schedule-import',
        { headers }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.doctors)) setDbDoctors(data.doctors);
      if (Array.isArray(data?.specialties)) setDbSpecialties(data.specialties);
      if (typeof data?.aiPdfSupported === 'boolean') {
        setAiPdfSupported(data.aiPdfSupported);
      }
    } catch {
      // silent fallback
    } finally {
      setLoadingContext(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const handleFileSelect = async (file: File | null) => {
    if (!file) return;
    setFeedback(null);
    setCommitSummary(null);
    setSelectedFileName(file.name);
    setParsing(true);

    try {
      const headers = await getAuthHeaders();
      const lower = file.name.toLowerCase();
      let res: Response;

      if (isExcelFileName(file.name) || lower.endsWith('.csv')) {
        let grid: string[][] = [];
        if (isExcelFileName(file.name)) {
          const { rows: sheetRows } = await readSpreadsheetToGrid(file);
          grid = sheetRows;
        } else {
          const csvText = await file.text();
          grid = parseCsvToMatrix(csvText);
        }
        res = await fetch(
          '/api/settings/data-management/doctor-schedule-import',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...headers,
            },
            body: JSON.stringify({
              mode: 'parse_grid',
              grid,
            }),
          }
        );
      } else if (lower.endsWith('.json')) {
        const rawJson = JSON.parse(await file.text());
        const doctorsPayload = Array.isArray(rawJson)
          ? rawJson
          : Array.isArray(rawJson?.doctors)
            ? rawJson.doctors
            : [];
        res = await fetch(
          '/api/settings/data-management/doctor-schedule-import',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...headers,
            },
            body: JSON.stringify({
              mode: 'parse_json',
              doctors: doctorsPayload,
            }),
          }
        );
      } else {
        const fd = new FormData();
        fd.append('file', file);
        res = await fetch(
          '/api/settings/data-management/doctor-schedule-import',
          {
            method: 'POST',
            headers,
            body: fd,
          }
        );
      }

      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر قراءة جدول الأطباء من الملف المرفوع',
        });
        setRows([]);
        return;
      }

      if (Array.isArray(data?.doctors)) setDbDoctors(data.doctors);
      if (Array.isArray(data?.specialties)) setDbSpecialties(data.specialties);
      const extracted: ExtractedDoctorScheduleRow[] = Array.isArray(data?.rows)
        ? data.rows
        : [];
      setRows(extracted);
      setFilterMode('ALL');
      setSearchQuery('');
      setFeedback({
        type: 'success',
        text: `تم استخراج ${extracted.length} طبيب بنجاح — راجع المطابقة مع قاعدة البيانات قبل الحفظ.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'حدث خطأ أثناء قراءة الملف المرفوع',
      });
      setRows([]);
    } finally {
      setParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const updateRow = (
    tempId: string,
    patch: Partial<ExtractedDoctorScheduleRow>
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row))
    );
  };

  const handleLinkExistingDoctor = (tempId: string, doctorId: string) => {
    if (!doctorId) {
      updateRow(tempId, {
        matchedDoctorId: null,
        matchedDoctorName: null,
        matchConfidence: 'none',
        existingShiftsCount: 0,
        action: 'create',
      });
      return;
    }
    const found = dbDoctors.find((d) => d.id === doctorId);
    if (!found) return;
    updateRow(tempId, {
      matchedDoctorId: found.id,
      matchedDoctorName: found.fullName,
      matchConfidence: 'exact',
      matchedSpecialtyId: found.specialtyId,
      matchedSpecialtyName: found.specialtyName,
      existingShiftsCount: found.existingShiftsCount,
      action: 'update',
    });
  };

  const handleRemoveShift = (tempId: string, shiftIndex: number) => {
    setRows((prev) =>
      prev.map((row) =>
        row.tempId === tempId
          ? {
              ...row,
              shifts: row.shifts.filter((_, i) => i !== shiftIndex),
            }
          : row
      )
    );
  };

  const applyOnlyMatchedBulk = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        action: row.matchedDoctorId ? 'update' : 'skip',
      }))
    );
  };

  const applyAllBulk = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        action: row.matchedDoctorId ? 'update' : 'create',
      }))
    );
  };

  const handleCommit = async () => {
    if (rows.length === 0) return;
    setCommitting(true);
    setFeedback(null);
    setCommitSummary(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        '/api/settings/data-management/doctor-schedule-import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
          body: JSON.stringify({
            mode: 'commit',
            scheduleMode,
            applyLeaveStatus,
            items: rows.map((r) => ({
              action: r.action,
              matchedDoctorId: r.matchedDoctorId,
              doctorName: r.doctorName,
              matchedSpecialtyId: r.matchedSpecialtyId,
              specialtyName: r.specialtyName,
              status: r.status,
              shifts: r.shifts,
            })),
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: data?.error || 'تعذر حفظ جدول الأطباء في قاعدة البيانات',
        });
        return;
      }

      if (Array.isArray(data?.doctors)) setDbDoctors(data.doctors);
      if (Array.isArray(data?.specialties)) setDbSpecialties(data.specialties);
      if (data?.summary) {
        setCommitSummary(data.summary);
      }
      setRows([]);
      setSelectedFileName('');
      setFeedback({
        type: 'success',
        text: 'تم اعتماد وحفظ جدول مواعيد الأطباء في قاعدة البيانات بنجاح.',
      });
      onImported?.();
    } catch {
      setFeedback({
        type: 'error',
        text: 'حدث خطأ أثناء حفظ الجدول في قاعدة البيانات',
      });
    } finally {
      setCommitting(false);
    }
  };

  const stats = useMemo(() => {
    let matched = 0;
    let willUpdate = 0;
    let willCreate = 0;
    let willSkip = 0;
    let totalShifts = 0;

    for (const r of rows) {
      if (r.matchedDoctorId) matched++;
      if (r.action === 'update') {
        willUpdate++;
        totalShifts += r.shifts.length;
      } else if (r.action === 'create') {
        willCreate++;
        totalShifts += r.shifts.length;
      } else {
        willSkip++;
      }
    }

    return {
      total: rows.length,
      matched,
      unmatched: rows.length - matched,
      willUpdate,
      willCreate,
      willSkip,
      totalShifts,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterMode === 'MATCHED' && !r.matchedDoctorId) return false;
      if (filterMode === 'NEW' && (r.matchedDoctorId || r.action === 'skip'))
        return false;
      if (filterMode === 'SKIP' && r.action !== 'skip') return false;
      if (!q) return true;
      return (
        r.doctorName.toLowerCase().includes(q) ||
        r.specialtyName.toLowerCase().includes(q) ||
        (r.matchedDoctorName || '').toLowerCase().includes(q)
      );
    });
  }, [rows, filterMode, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Intro & Upload Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-[#0284c7]" />
              <h2 className="text-lg font-black text-slate-900">
                أداة قراءة واستيراد جدول مواعيد الأطباء الذكية
              </h2>
            </div>
            <p className="text-sm text-slate-500 leading-relaxed">
              ارفع ملف جدول العيادات بصيغة <strong>PDF</strong> أو{' '}
              <strong>صورة</strong> أو <strong>Excel / CSV</strong>. تقوم
              الأداة بقراءة الجدول تلقائياً ومطابقة أسماء الأطباء مع الأطباء
              المسجلين حالياً في قاعدة البيانات لتحديث مواعيدهم دون أي تكرار أو
              تعارض.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold tabular-nums">
              الأطباء بقاعدة البيانات:{' '}
              <span className="text-[#0284c7] font-black">
                {loadingContext ? '...' : dbDoctors.length}
              </span>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold tabular-nums">
              التخصصات:{' '}
              <span className="text-[#0284c7] font-black">
                {loadingContext ? '...' : dbSpecialties.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void loadContext()}
              disabled={loadingContext}
              className="p-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-500 cursor-pointer"
              title="تحديث بيانات قاعدة البيانات"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingContext ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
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

        {/* Commit Summary Card */}
        {commitSummary && (
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-emerald-900">
              <span>
                أطباء تم تحديث مواعيدهم:{' '}
                <strong className="font-mono text-sm">
                  {commitSummary.updatedDoctorsCount}
                </strong>
              </span>
              <span>·</span>
              <span>
                أطباء جدد:{' '}
                <strong className="font-mono text-sm">
                  {commitSummary.createdDoctorsCount}
                </strong>
              </span>
              <span>·</span>
              <span>
                تخصصات جديدة:{' '}
                <strong className="font-mono text-sm">
                  {commitSummary.createdSpecialtiesCount}
                </strong>
              </span>
              <span>·</span>
              <span>
                فترات محفوظة:{' '}
                <strong className="font-mono text-sm">
                  {commitSummary.totalShiftsSaved}
                </strong>
              </span>
            </div>
            <Link
              href="/dashboard/doctors/schedule"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition"
            >
              فتح جدول مواعيد الأطباء
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Upload Dropzone */}
        {!canImport ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs font-bold text-amber-800">
            ليس لديك صلاحية استيراد البيانات في قاعدة البيانات حالياً.
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#0284c7] bg-slate-50/60 p-6 text-center transition-colors space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.json,.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/json"
              className="hidden"
              onChange={(e) =>
                void handleFileSelect(e.target.files?.[0] || null)
              }
            />

            {!loadingContext && !aiPdfSupported && (
              <div className="max-w-2xl mx-auto rounded-xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-xs font-bold text-sky-900 text-right">
                يعمل استيراد ملفات <strong>Excel (.xlsx)</strong> و{' '}
                <strong>CSV</strong> و <strong>JSON</strong> مباشرة على هذا
                الخادم بدون الحاجة لمفتاح ذكاء اصطناعي. (لقراءة ملفات{' '}
                <strong>PDF والصور</strong> تلقائياً، أضف{' '}
                <span className="font-mono">GEMINI_API_KEY</span> في ملف{' '}
                <span className="font-mono">.env</span> على الخادم).
              </div>
            )}

            {parsing ? (
              <div className="py-4 flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 animate-spin text-[#0284c7]" />
                <div className="text-sm font-black text-slate-800">
                  جاري قراءة الجدول ومطابقة أسماء الأطباء مع قاعدة البيانات...
                </div>
                <div className="text-xs text-slate-500">
                  {selectedFileName} — قد يستغرق التحليل بضع ثوانٍ
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-center gap-2 text-slate-400">
                  <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
                  <FileText className="w-6 h-6 text-rose-500" />
                  <ImageIcon className="w-6 h-6 text-sky-500" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-black text-slate-900">
                    اختر ملف جدول الأطباء (Excel / CSV / PDF / صورة / JSON)
                  </div>
                  <p className="text-xs text-slate-500">
                    لن يتم تعديل قاعدة البيانات إلا بعد مراجعة جدول المطابقة
                    والضغط على «اعتماد وحفظ الجدول»
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    رفع ملف الجدول للتحليل والمطابقة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = buildDoctorScheduleTemplateCsv();
                      const blob = new Blob([csv], {
                        type: 'text/csv;charset=utf-8',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'doctors-schedule-template.csv';
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      setTimeout(() => URL.revokeObjectURL(url), 1500);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-600" />
                    تحميل نموذج جدول Excel / CSV
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Review & Conflict-Resolution Table */}
      {rows.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden space-y-0">
          {/* Summary KPI Bar */}
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                <div className="text-[11px] font-bold text-slate-500">
                  إجمالي الأطباء بالملف
                </div>
                <div className="text-xl font-black text-slate-900 font-mono mt-1">
                  {stats.total}
                </div>
              </div>
              <div className="bg-emerald-50/60 rounded-xl border border-emerald-200 p-3.5">
                <div className="text-[11px] font-bold text-emerald-800">
                  متطابقون (تحديث بدون تكرار)
                </div>
                <div className="text-xl font-black text-emerald-700 font-mono mt-1">
                  {stats.matched}
                </div>
              </div>
              <div className="bg-amber-50/60 rounded-xl border border-amber-200 p-3.5">
                <div className="text-[11px] font-bold text-amber-800">
                  غير مسجلين مسبقاً (جدد)
                </div>
                <div className="text-xl font-black text-amber-700 font-mono mt-1">
                  {stats.unmatched}
                </div>
              </div>
              <div className="bg-sky-50/60 rounded-xl border border-sky-200 p-3.5">
                <div className="text-[11px] font-bold text-sky-800">
                  الفترات المحددة للحفظ
                </div>
                <div className="text-xl font-black text-[#0284c7] font-mono mt-1">
                  {stats.totalShifts}
                </div>
              </div>
            </div>

            {/* Policy & Bulk Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={scheduleMode}
                  onChange={(e) =>
                    setScheduleMode(e.target.value as 'REPLACE' | 'MERGE')
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-[#0284c7]"
                >
                  <option value="REPLACE">
                    للأطباء المتطابقين: استبدال الجدول القديم بالجديد
                  </option>
                  <option value="MERGE">
                    للأطباء المتطابقين: دمج الفترات الجديدة مع المواعيد الحالية
                  </option>
                </select>

                <button
                  type="button"
                  onClick={applyOnlyMatchedBulk}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs font-bold text-slate-700 hover:text-emerald-800 transition cursor-pointer"
                >
                  تحديث المتطابقين فقط (تخطي الجدد)
                </button>

                <button
                  type="button"
                  onClick={applyAllBulk}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-xs font-bold text-slate-700 hover:text-[#0284c7] transition cursor-pointer"
                >
                  تحديد الكل (تحديث + إضافة الجدد)
                </button>

                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyLeaveStatus}
                    onChange={(e) => setApplyLeaveStatus(e.target.checked)}
                    className="accent-[#0284c7]"
                  />
                  <span>تعطيل الأطباء في «إجازة» مؤقتاً</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث باسم الطبيب أو التخصص..."
                    className="w-full pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-[#0284c7]"
                  />
                </div>
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-[11px] font-bold">
                  {(
                    [
                      { id: 'ALL', label: `الكل (${rows.length})` },
                      { id: 'MATCHED', label: `متطابق (${stats.matched})` },
                      { id: 'NEW', label: `جديد (${stats.unmatched})` },
                      { id: 'SKIP', label: `متخطّى (${stats.willSkip})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterMode(f.id)}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        filterMode === f.id
                          ? 'bg-[#0284c7] text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Review Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600">
                  <th className="py-3 px-4">الطبيب والتخصص بالملف</th>
                  <th className="py-3 px-4">المطابقة في قاعدة البيانات</th>
                  <th className="py-3 px-4">الفترات الأسبوعية المستخرجة</th>
                  <th className="py-3 px-4 w-44">الإجراء عند الحفظ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRows.map((row) => {
                  const isSkipped = row.action === 'skip';
                  return (
                    <tr
                      key={row.tempId}
                      className={`align-top transition-colors ${
                        isSkipped
                          ? 'bg-slate-50/70 opacity-60'
                          : 'hover:bg-slate-50/40'
                      }`}
                    >
                      {/* File doctor + specialty */}
                      <td className="py-3.5 px-4 min-w-[190px]">
                        <div className="font-extrabold text-slate-900">
                          {row.doctorName}
                        </div>
                        <div className="text-[11px] text-[#0284c7] font-bold mt-0.5">
                          {row.specialtyName}
                        </div>
                        {row.status === 'on_call' && (
                          <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-[10px] font-bold">
                            تحت الطلب (On Call)
                          </span>
                        )}
                        {row.status === 'leave' && (
                          <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            إجازة
                          </span>
                        )}
                      </td>

                      {/* DB Match & Manual Override */}
                      <td className="py-3.5 px-4 min-w-[230px] space-y-2">
                        <div className="flex items-center gap-1.5">
                          {row.matchedDoctorId ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                row.matchConfidence === 'exact'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              <UserCheck className="w-3 h-3" />
                              {row.matchConfidence === 'exact'
                                ? 'موجود بقاعدة البيانات'
                                : 'تشابه اسم — يرجى التحقق'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200">
                              <UserPlus className="w-3 h-3" />
                              غير موجود (طبيب جديد)
                            </span>
                          )}
                        </div>

                        {/* Link/Change DB doctor dropdown */}
                        <div className="flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <select
                            value={row.matchedDoctorId || ''}
                            onChange={(e) =>
                              handleLinkExistingDoctor(
                                row.tempId,
                                e.target.value
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 outline-none focus:border-[#0284c7]"
                          >
                            <option value="">
                              — إنشاء طبيب جديد (عدم الربط بطبيب حالي) —
                            </option>
                            {dbDoctors.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {doc.fullName} ({doc.specialtyName})
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* If creating new doctor, allow picking existing specialty */}
                        {!row.matchedDoctorId && row.action === 'create' && (
                          <select
                            value={row.matchedSpecialtyId || ''}
                            onChange={(e) => {
                              const spId = e.target.value || null;
                              const sp = dbSpecialties.find(
                                (s) => s.id === spId
                              );
                              updateRow(row.tempId, {
                                matchedSpecialtyId: spId,
                                matchedSpecialtyName: sp?.name || null,
                              });
                            }}
                            className="w-full px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 outline-none focus:border-[#0284c7]"
                          >
                            <option value="">
                              تخصص جديد: {row.specialtyName}
                            </option>
                            {dbSpecialties.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                ربط بتخصص حالي: {sp.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      {/* Extracted shifts */}
                      <td className="py-3.5 px-4 min-w-[260px]">
                        {row.shifts.length === 0 ? (
                          <span className="text-[11px] text-slate-400 font-semibold">
                            {row.status === 'on_call'
                              ? 'تحت الطلب — بدون ساعات ثابتة'
                              : row.status === 'leave'
                                ? 'إجازة — بدون فترات'
                                : 'لا توجد فترات عمل'}
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {row.shifts.map((s, sIdx) => (
                              <span
                                key={`${s.dayOfWeek}-${s.startTime}-${s.endTime}-${sIdx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50/80 border border-sky-200/80 text-slate-800 text-[11px] font-bold"
                              >
                                <span className="text-[#0284c7]">
                                  {SCHEDULE_DAY_LABELS[s.dayOfWeek] || 'يوم'}
                                </span>
                                <span className="tabular-nums font-semibold">
                                  {formatScheduleTime12Ar(s.startTime)} –{' '}
                                  {formatScheduleTime12Ar(s.endTime)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveShift(row.tempId, sIdx)
                                  }
                                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="حذف هذه الفترة قبل الحفظ"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Row action */}
                      <td className="py-3.5 px-4">
                        <select
                          value={row.action}
                          onChange={(e) =>
                            updateRow(row.tempId, {
                              action: e.target.value as
                                | 'update'
                                | 'create'
                                | 'skip',
                            })
                          }
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-extrabold outline-none cursor-pointer ${
                            row.action === 'update'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : row.action === 'create'
                                ? 'bg-sky-50 border-sky-300 text-[#0284c7]'
                                : 'bg-slate-100 border-slate-300 text-slate-500'
                          }`}
                        >
                          {row.matchedDoctorId && (
                            <option value="update">تحديث مواعيد الطبيب</option>
                          )}
                          {!row.matchedDoctorId && (
                            <option value="create">إضافة كطبيب جديد</option>
                          )}
                          <option value="skip">تخطي (عدم الحفظ)</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer Commit Bar */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-slate-700 flex flex-wrap items-center gap-3">
              <span>
                سيتم تحديث:{' '}
                <strong className="text-emerald-700 font-mono">
                  {stats.willUpdate}
                </strong>{' '}
                طبيب
              </span>
              <span>·</span>
              <span>
                إضافة جدد:{' '}
                <strong className="text-[#0284c7] font-mono">
                  {stats.willCreate}
                </strong>{' '}
                طبيب
              </span>
              <span>·</span>
              <span>
                تخطي:{' '}
                <strong className="text-slate-500 font-mono">
                  {stats.willSkip}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={committing}
                onClick={() => {
                  setRows([]);
                  setSelectedFileName('');
                  setFeedback(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={
                  committing ||
                  (stats.willUpdate === 0 && stats.willCreate === 0)
                }
                onClick={() => void handleCommit()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {committing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    جاري الحفظ في قاعدة البيانات...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    اعتماد وحفظ الجدول في قاعدة البيانات
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
