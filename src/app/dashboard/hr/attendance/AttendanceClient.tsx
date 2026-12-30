'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { filterAndRankByName } from '@/lib/name-search';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Fingerprint,
  Link2,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  ScanFace,
  Search,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  gridToBiometricLogText,
  isExcelFileName,
  readSpreadsheetToGrid,
} from '@/lib/excel-import';
import FaceAttendanceKiosk from '@/components/hr/FaceAttendanceKiosk';
import FaceEnrollmentModal from '@/components/hr/FaceEnrollmentModal';
import GeoAttendancePanel from '@/components/hr/GeoAttendancePanel';

interface DailyAttendanceRow {
  employeeId: string;
  fullName: string;
  role: string;
  department: string;
  biometricId: string;
  hasFaceTemplate?: boolean;
  faceSampleCount?: number;
  recordId: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
  status: string;
  source: string | null;
  deviceName: string | null;
  notes: string | null;
}

interface RawPunchRow {
  id: string;
  deviceName: string;
  employeeId: string | null;
  employeeName: string | null;
  biometricUserId: string;
  punchedAt: string;
  punchDate: string;
  punchType: string;
  verifyMode: string;
  source: string;
  snapshotDataUrl?: string | null;
  confidenceScore?: number | null;
}

interface UnmatchedPinRow {
  biometricUserId: string;
  count: number;
  lastSeenAt: string;
  deviceName: string;
}

interface BiometricDeviceRow {
  id: string;
  name: string;
  brand: string;
  model: string | null;
  serialNumber: string;
  location: string | null;
  ipAddress: string | null;
  port: number;
  connectionMode: string;
  apiToken: string;
  isActive: boolean;
  lastSyncAt: string | null;
  lastPunchCount: number;
}

interface ImportPreview {
  fileName: string;
  totalParsed: number;
  skippedLines: number;
  matchedCount: number;
  unmatchedPins: string[];
  sampleRows: {
    biometricUserId: string;
    employeeName: string | null;
    punchedAt: string;
    punchDate: string;
    punchType: string;
    verifyMode: string;
  }[];
}

const BRAND_LABELS: Record<string, string> = {
  ZKTECO: 'ZKTeco',
  HIKVISION: 'Hikvision',
  ANVIZ: 'Anviz',
  GENERIC: 'جهاز عام / آخر',
};

const MODE_LABELS: Record<string, string> = {
  CLOUD_PUSH: 'ربط سحابي تلقائي (ADMS / Push)',
  USB_IMPORT: 'استيراد ملفات USB',
  LOCAL_AGENT: 'مزامنة شبكة محلية (LAN Agent)',
};

const VERIFY_LABELS: Record<string, string> = {
  FINGERPRINT: 'بصمة إصبع',
  FACE: 'بصمة وجه',
  GPS: 'الموقع الجغرافي (GPS)',
  CARD: 'كارت RFID',
  PASSWORD: 'رقم سري',
  MANUAL: 'يدوي',
};

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'لم يتزامن بعد';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMinutesHm(min: number): string {
  if (!min || min <= 0) return '—';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} د`;
  return m > 0 ? `${h} س ${m} د` : `${h} س`;
}

export default function AttendanceClient() {
  const [activeTab, setActiveTab] = useState<'DAILY' | 'GEO' | 'FACE' | 'DEVICES' | 'IMPORT' | 'LOGS'>('DAILY');
  const [workDate, setWorkDate] = useState<string>('');
  const [origin, setOrigin] = useState<string>('');

  const [attendance, setAttendance] = useState<DailyAttendanceRow[]>([]);
  const [recentPunches, setRecentPunches] = useState<RawPunchRow[]>([]);
  const [unmatchedPins, setUnmatchedPins] = useState<UnmatchedPinRow[]>([]);
  const [devices, setDevices] = useState<BiometricDeviceRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Face enrollment modal & verification snapshot lightbox
  const [faceEnrollTarget, setFaceEnrollTarget] = useState<DailyAttendanceRow | null>(null);
  const [snapshotPreview, setSnapshotPreview] = useState<{
    url: string;
    name: string;
    time: string;
    confidence: number | null;
  } | null>(null);

  // Inline biometric PIN editing
  const [editingPinFor, setEditingPinFor] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState('');

  // Quick unmatched PIN mapper
  const [pinAssignTarget, setPinAssignTarget] = useState<Record<string, string>>({});

  // Devices UI states
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [deleteDeviceTarget, setDeleteDeviceTarget] = useState<BiometricDeviceRow | null>(null);
  const [revealedTokens, setRevealedTokens] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testPinByDevice, setTestPinByDevice] = useState<Record<string, string>>({});
  const [deviceForm, setDeviceForm] = useState({
    name: '',
    brand: 'ZKTECO',
    model: '',
    serialNumber: '',
    location: 'الاستقبال الرئيسي',
    ipAddress: '192.168.1.201',
    port: '4370',
    connectionMode: 'CLOUD_PUSH',
  });

  // USB/File Import states
  const [importDeviceId, setImportDeviceId] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importContent, setImportContent] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);

  useEffect(() => {
    setWorkDate(getTodayIso());
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadAll = useCallback(async (targetDate?: string) => {
    const dt = targetDate || workDate || getTodayIso();
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const [attRes, devRes] = await Promise.all([
        fetch(`/api/hr/attendance?date=${encodeURIComponent(dt)}`, { headers }),
        fetch('/api/hr/biometric/devices', { headers }),
      ]);
      const [attData, devData] = await Promise.all([attRes.json(), devRes.json()]);
      if (!attRes.ok) throw new Error(attData.error || 'تعذر تحميل سجل الحضور');
      if (!devRes.ok) throw new Error(devData.error || 'تعذر تحميل أجهزة البصمة');

      setAttendance(Array.isArray(attData.dailyAttendance) ? attData.dailyAttendance : []);
      setRecentPunches(Array.isArray(attData.recentPunches) ? attData.recentPunches : []);
      setUnmatchedPins(Array.isArray(attData.unmatchedPins) ? attData.unmatchedPins : []);
      setDevices(Array.isArray(devData.devices) ? devData.devices : []);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل بيانات الحضور والبصمة',
      });
    } finally {
      setLoading(false);
    }
  }, [workDate]);

  useEffect(() => {
    if (workDate) {
      loadAll(workDate);
    }
  }, [workDate, loadAll]);

  const stats = useMemo(() => {
    const present = attendance.filter((r) => Boolean(r.checkInAt)).length;
    const late = attendance.filter((r) => r.lateMinutes > 0).length;
    const absent = attendance.filter((r) => !r.checkInAt).length;
    const activeDevices = devices.filter((d) => d.isActive).length;
    return { present, late, absent, activeDevices };
  }, [attendance, devices]);

  const filteredAttendance = useMemo(() => {
    return filterAndRankByName(
      attendance,
      search,
      (r) => [r.fullName],
      (r) => [r.department, r.role, r.biometricId]
    );
  }, [attendance, search]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleSaveBiometricPin = async (employeeId: string, pinValue: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/attendance', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ employeeId, biometricId: pinValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ رقم البصمة');
      setEditingPinFor(null);
      setFeedback({
        type: 'success',
        text:
          data.linkedPunches > 0
            ? `تم حفظ رقم البصمة وربط ${data.linkedPunches} حركة سابقة تلقائياً`
            : 'تم تحديث رقم البصمة للموظف بنجاح',
      });
      await loadAll(workDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث رقم البصمة',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/biometric/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...deviceForm,
          port: Number(deviceForm.port) || 4370,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إضافة جهاز البصمة');
      setDeviceModalOpen(false);
      setDeviceForm({
        name: '',
        brand: 'ZKTECO',
        model: '',
        serialNumber: '',
        location: 'الاستقبال الرئيسي',
        ipAddress: '192.168.1.201',
        port: '4370',
        connectionMode: 'CLOUD_PUSH',
      });
      setFeedback({
        type: 'success',
        text: 'تم تسجيل جهاز البصمة وتوليد مفتاح الربط السري بنجاح',
      });
      await loadAll(workDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تسجيل الجهاز',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDevicePatch = async (payload: Record<string, unknown>, successMsg: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/biometric/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ العملية');
      setFeedback({ type: 'success', text: successMsg });
      await loadAll(workDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحديث الجهاز',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDevice = async () => {
    if (!deleteDeviceTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/biometric/devices?id=${encodeURIComponent(deleteDeviceTarget.id)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حذف الجهاز');
      setDeleteDeviceTarget(null);
      setFeedback({ type: 'success', text: 'تم حذف جهاز البصمة بنجاح' });
      await loadAll(workDate);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حذف الجهاز',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAgent = async (device: BiometricDeviceRow) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/biometric/agent?deviceId=${encodeURIComponent(device.id)}`,
        { headers }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'تعذر تحميل أداة المزامنة');
      }
      const scriptText = await res.text();
      const blob = new Blob([scriptText], { type: 'application/javascript;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `biometric-sync-${device.serialNumber.toLowerCase()}.mjs`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
      setFeedback({
        type: 'success',
        text: `تم تحميل أداة المزامنة المحلية للجهاز (${device.name}) بنجاح`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تحميل أداة المزامنة',
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setImportPreview(null);

    try {
      if (isExcelFileName(file.name)) {
        const { rows, sheetName } = await readSpreadsheetToGrid(file, 10000);
        const logText = gridToBiometricLogText(rows);
        if (!logText.trim()) {
          throw new Error('لم يتم العثور على حركات حضور صالحة داخل ملف الإكسيل');
        }
        setImportFileName(file.name);
        setImportContent(logText);
        setFeedback({
          type: 'success',
          text: `تمت قراءة ملف الإكسيل${sheetName ? ` (${sheetName})` : ''} وتحويل الأرقام العربية تلقائياً — اضغط "معاينة ومطابقة الموظفين" للمراجعة`,
        });
        return;
      }

      setImportFileName(file.name);
      const text = await file.text();
      setImportContent(text);
    } catch (err) {
      setImportFileName('');
      setImportContent('');
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر قراءة ملف البصمة',
      });
    }
  };

  const handleLoadSampleLog = () => {
    const dt = workDate || getTodayIso();
    const firstPin = attendance.find((a) => a.biometricId)?.biometricId || '101';
    const secondPin =
      attendance.find((a) => a.biometricId && a.biometricId !== firstPin)?.biometricId || '102';
    const sample = [
      `${firstPin}\t${dt} 08:54:12\t0\t1`,
      `${firstPin}\t${dt} 17:06:40\t1\t1`,
      `${secondPin}\t${dt} 09:22:05\t0\t15`,
    ].join('\n');
    setImportFileName('sample_attlog.dat');
    setImportContent(sample);
    setImportPreview(null);
  };

  const handleRunImport = async (previewOnly: boolean) => {
    if (!importContent.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/biometric/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          content: importContent,
          fileName: importFileName || 'attlog.dat',
          deviceId: importDeviceId || null,
          previewOnly,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر معالجة ملف البصمة');

      if (previewOnly) {
        setImportPreview(data as ImportPreview);
      } else {
        setImportPreview(null);
        setImportContent('');
        setImportFileName('');
        const s = data.summary;
        setFeedback({
          type: 'success',
          text: `تم استيراد ${s.insertedCount} حركة جديدة (تجاهل ${s.duplicateCount} مكررة) وتحديث حضور ${s.affectedAttendanceDays} يوم عمل`,
        });
        await loadAll(workDate);
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر استيراد ملف البصمة',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Fingerprint className="w-6 h-6 text-teal-600" />
            الحضور والانصراف وربط جهاز البصمة
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            متابعة الحضور اليومي تلقائياً عبر أجهزة البصمة (ZKTeco / Hikvision / USB) وحساب التأخيرات وساعات العمل
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Calendar className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
            <input
              type="date"
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className="pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold text-slate-800 outline-none focus:border-teal-600"
            />
          </div>
          <button
            type="button"
            onClick={() => loadAll(workDate)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('GEO')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <MapPin className="w-4 h-4" />
            الحضور بالموقع الجغرافي
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('FACE')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <ScanFace className="w-4 h-4" />
            بصمة الوجه (الكاميرا)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('DEVICES');
              setDeviceModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 text-teal-600" />
            ربط جهاز بصمة
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">الحاضرون في هذا اليوم</div>
          <div className="text-2xl font-bold text-emerald-600 font-mono tabular-nums mt-1">
            {stats.present}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">حالات التأخير</div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {stats.late}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">لم يسجلوا حضور بعد</div>
          <div className="text-2xl font-bold text-slate-700 font-mono tabular-nums mt-1">
            {stats.absent}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">أجهزة البصمة المفعّلة</div>
          <div className="text-2xl font-bold text-teal-600 font-mono tabular-nums mt-1">
            {stats.activeDevices}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl w-fit text-xs">
        {(
          [
            { id: 'DAILY', label: 'سجل الحضور اليومي', icon: Clock },
            { id: 'GEO', label: 'الموقع الجغرافي (GPS)', icon: MapPin },
            { id: 'FACE', label: 'بصمة الوجه (كاميرا الويب)', icon: ScanFace },
            { id: 'DEVICES', label: `أجهزة البصمة (${devices.length})`, icon: Cpu },
            { id: 'IMPORT', label: 'استيراد ملف البصمة (USB)', icon: FileUp },
            {
              id: 'LOGS',
              label:
                unmatchedPins.length > 0
                  ? `سجل البصمات (${unmatchedPins.length} غير مطابق)`
                  : `سجل البصمات الخام (${recentPunches.length})`,
              icon: Fingerprint,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: GEOLOCATION GPS ATTENDANCE & GEOFENCE SETUP */}
      {activeTab === 'GEO' && (
        <GeoAttendancePanel onPunchRecorded={() => loadAll(workDate)} />
      )}

      {/* TAB: WEBCAM FACE ATTENDANCE KIOSK */}
      {activeTab === 'FACE' && (
        <FaceAttendanceKiosk onPunchRecorded={() => loadAll(workDate)} />
      )}

      {/* TAB 1: DAILY ATTENDANCE */}
      {activeTab === 'DAILY' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم الموظف أو القسم أو رقم البصمة..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-teal-600"
              />
            </div>
            <div className="text-xs text-slate-500">
              اضغط على خانة <strong className="text-slate-700">رقم البصمة</strong> لربط الموظف برقمه على الجهاز
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3.5 font-bold">الموظف</th>
                  <th className="p-3.5 font-bold">رقم البصمة (PIN)</th>
                  <th className="p-3.5 font-bold">وقت الحضور</th>
                  <th className="p-3.5 font-bold">وقت الانصراف</th>
                  <th className="p-3.5 font-bold">ساعات العمل</th>
                  <th className="p-3.5 font-bold">التأخير</th>
                  <th className="p-3.5 font-bold">المصدر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-slate-400">
                      جاري تحميل سجل الحضور والانصراف...
                    </td>
                  </tr>
                ) : filteredAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-slate-400">
                      لا يوجد موظفون مطابقون للبحث.
                    </td>
                  </tr>
                ) : (
                  filteredAttendance.map((row) => {
                    const isEditingPin = editingPinFor === row.employeeId;
                    return (
                      <tr key={row.employeeId} className="hover:bg-slate-50/70">
                        <td className="p-3.5">
                          <div className="font-bold text-slate-900">{row.fullName}</div>
                          <div className="text-[11px] text-slate-400">
                            {row.department} · {row.role}
                          </div>
                        </td>
                        <td className="p-3.5">
                          {isEditingPin ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                dir="ltr"
                                value={pinDraft}
                                onChange={(e) => setPinDraft(e.target.value)}
                                placeholder="101"
                                className="w-20 px-2 py-1 rounded-lg border border-teal-500 font-mono text-xs outline-none"
                              />
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleSaveBiometricPin(row.employeeId, pinDraft)}
                                className="p-1 rounded-lg bg-teal-600 text-white cursor-pointer"
                                title="حفظ"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPinFor(null)}
                                className="p-1 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
                                title="إلغاء"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPinFor(row.employeeId);
                                  setPinDraft(row.biometricId || '');
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono cursor-pointer ${
                                  row.biometricId
                                    ? 'bg-teal-50 border-teal-200 text-teal-800 font-bold'
                                    : 'bg-slate-50 border-dashed border-slate-300 text-slate-400 hover:text-slate-700'
                                }`}
                              >
                                <Fingerprint className="w-3.5 h-3.5" />
                                {row.biometricId || 'تعيين رقم'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setFaceEnrollTarget(row)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap transition ${
                                  row.hasFaceTemplate
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-white border-slate-200 text-slate-500 hover:border-teal-400 hover:text-teal-700'
                                }`}
                                title={
                                  row.hasFaceTemplate
                                    ? 'بصمة الوجه مسجلة — اضغط للتحديث'
                                    : 'تسجيل بصمة الوجه بالكاميرا'
                                }
                              >
                                <ScanFace className="w-3.5 h-3.5" />
                                {row.hasFaceTemplate ? 'وجه مسجل' : 'تسجيل وجه'}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 font-mono font-bold text-emerald-700 tabular-nums">
                          {row.checkInAt ? formatTimeShort(row.checkInAt) : '—'}
                        </td>
                        <td className="p-3.5 font-mono font-bold text-amber-700 tabular-nums">
                          {row.checkOutAt ? formatTimeShort(row.checkOutAt) : '—'}
                        </td>
                        <td className="p-3.5 font-mono text-slate-700 tabular-nums">
                          {formatMinutesHm(row.workedMinutes)}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums">
                          {row.lateMinutes > 0 ? (
                            <span className="text-rose-600 font-bold">
                              {row.lateMinutes} دقيقة
                            </span>
                          ) : row.checkInAt ? (
                            <span className="text-emerald-600">منضبط</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3.5">
                          {row.source === 'GPS' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                              <MapPin className="w-3 h-3" />
                              {row.deviceName || 'الموقع الجغرافي (GPS)'}
                            </span>
                          ) : row.source === 'BIOMETRIC' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 font-semibold">
                              <Fingerprint className="w-3 h-3" />
                              {row.deviceName || 'جهاز البصمة'}
                            </span>
                          ) : row.source === 'MANUAL' ? (
                            <span className="inline-flex px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                              تسجيل يدوي
                            </span>
                          ) : (
                            <span className="text-slate-400">لم يحضر</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: BIOMETRIC DEVICES & CLOUD PUSH */}
      {activeTab === 'DEVICES' && (
        <div className="space-y-4">
          {devices.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <Fingerprint className="w-10 h-10 text-teal-600 mx-auto" />
              <h2 className="text-base font-bold text-slate-900">لا توجد أجهزة بصمة مربوطة بعد</h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                أضف أول جهاز بصمة (ZKTeco أو Hikvision أو Anviz) للحصول على رابط الربط السحابي ومفتاح API أو أداة المزامنة المحلية.
              </p>
              <button
                type="button"
                onClick={() => setDeviceModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                إضافة جهاز بصمة جديد
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {devices.map((dev) => {
                const pushUrl = `${origin || ''}/api/hr/biometric/push?SN=${encodeURIComponent(
                  dev.serialNumber
                )}&token=${encodeURIComponent(dev.apiToken)}`;
                const isRevealed = Boolean(revealedTokens[dev.id]);
                const defaultTestPin =
                  testPinByDevice[dev.id] ??
                  attendance.find((a) => a.biometricId)?.biometricId ??
                  '101';

                return (
                  <div
                    key={dev.id}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Wifi
                              className={`w-4 h-4 ${
                                dev.isActive ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                            />
                            {dev.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                            {BRAND_LABELS[dev.brand] || dev.brand}
                            {dev.model ? ` · ${dev.model}` : ''}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-semibold">
                            {MODE_LABELS[dev.connectionMode] || dev.connectionMode}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-mono">
                          <span>SN: {dev.serialNumber}</span>
                          {dev.ipAddress && (
                            <span>
                              IP: {dev.ipAddress}:{dev.port}
                            </span>
                          )}
                          {dev.location && <span className="font-sans">الموقع: {dev.location}</span>}
                          <span className="font-sans">
                            آخر مزامنة: {formatDateTimeShort(dev.lastSyncAt)}
                          </span>
                          <span className="font-sans">
                            إجمالي البصمات: <strong>{dev.lastPunchCount}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadAgent(dev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-teal-600" />
                          تحميل أداة المزامنة المحلية
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDevicePatch(
                              { id: dev.id, isActive: !dev.isActive },
                              dev.isActive ? 'تم إيقاف استقبال البصمات من الجهاز' : 'تم تفعيل الجهاز'
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                            dev.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                        >
                          {dev.isActive ? 'مفعّل' : 'متوقف'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteDeviceTarget(dev)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="حذف الجهاز"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Cloud Push & Credentials Box */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-700 flex items-center justify-between">
                          <span>رابط الربط السحابي (Cloud Push / ADMS URL)</span>
                          <button
                            type="button"
                            onClick={() => copyText(pushUrl, `url-${dev.id}`)}
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                          >
                            {copiedId === `url-${dev.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5" /> تم النسخ
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> نسخ الرابط
                              </>
                            )}
                          </button>
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 truncate select-all"
                        >
                          {isRevealed
                            ? pushUrl
                            : `${origin || ''}/api/hr/biometric/push?SN=${dev.serialNumber}&token=••••••••••••`}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-700 flex items-center justify-between">
                          <span>مفتاح الربط السري (API Token)</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedTokens((prev) => ({
                                  ...prev,
                                  [dev.id]: !prev[dev.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                              {isRevealed ? 'إخفاء' : 'إظهار'}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(dev.apiToken, `tok-${dev.id}`)}
                              className="inline-flex items-center gap-1 text-teal-700 hover:underline cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              {copiedId === `tok-${dev.id}` ? 'تم' : 'نسخ'}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                handleDevicePatch(
                                  { id: dev.id, regenerateToken: true },
                                  'تم تجديد مفتاح الربط السري بنجاح'
                                )
                              }
                              className="inline-flex items-center gap-1 text-amber-700 hover:underline cursor-pointer"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                              تجديد
                            </button>
                          </div>
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-700 truncate"
                        >
                          {isRevealed ? dev.apiToken : '••••••••••••••••••••••••••••••••••••••••••••••••'}
                        </div>
                      </div>
                    </div>

                    {/* Live Test Punch Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                      <span className="text-slate-500">
                        اختبار الربط المباشر: أرسل بصمة تجريبية لرقم موظف للتحقق من تسجيلها فوراً في جدول الحضور.
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={defaultTestPin}
                          onChange={(e) =>
                            setTestPinByDevice((prev) => ({ ...prev, [dev.id]: e.target.value }))
                          }
                          placeholder="رقم البصمة (101)"
                          className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs outline-none focus:border-teal-600"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            handleDevicePatch(
                              {
                                id: dev.id,
                                action: 'TEST_PUNCH',
                                biometricUserId: defaultTestPin,
                              },
                              `تم إرسال وتسجيل بصمة تجريبية للرقم (${defaultTestPin}) بنجاح`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 font-bold cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          إرسال بصمة تجريبية
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: USB / FILE IMPORT */}
      {activeTab === 'IMPORT' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                استيراد ملف البصمة من فلاشة USB أو برنامج الجهاز
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                يدعم ملفات <span className="font-mono font-bold">attlog.dat</span> لأجهزة ZKTeco، وملفات{' '}
                <span className="font-mono font-bold">CSV / TXT</span> من Hikvision وAnviz (مع منع تكرار البصمات تلقائياً).
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadSampleLog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              تعبئة بيانات تجريبية للاختبار
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition bg-slate-50/50">
              <Upload className="w-8 h-8 text-teal-600" />
              <div className="font-bold text-slate-800">
                {importFileName || 'اختر ملف البصمة (.xlsx / .xls / .dat / .txt / .csv)'}
              </div>
              <div className="text-[11px] text-slate-500">
                يدعم ملفات Excel والأرقام العربية تلقائياً — يمكنك إعادة رفع نفس الملف بأمان بدون تكرار
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.dat,.txt,.csv,.log,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ربط الاستيراد بجهاز معين (اختياري)
                </label>
                <select
                  value={importDeviceId}
                  onChange={(e) => setImportDeviceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-teal-600"
                >
                  <option value="">-- استيراد عام بدون تحديد جهاز --</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.serialNumber})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  أو الصق سطور ملف البصمة مباشرة
                </label>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={importContent}
                  onChange={(e) => {
                    setImportContent(e.target.value);
                    setImportPreview(null);
                  }}
                  placeholder={'101\t2026-12-08 08:55:00\t0\t1\n101\t2026-12-08 17:04:00\t1\t1'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-[11px] outline-none focus:border-teal-600"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving || !importContent.trim()}
              onClick={() => handleRunImport(true)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              معاينة ومطابقة الموظفين
            </button>
            <button
              type="button"
              disabled={saving || !importContent.trim()}
              onClick={() => handleRunImport(false)}
              className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'جاري الاستيراد...' : 'اعتماد واستيراد الحركات'}
            </button>
          </div>

          {importPreview && (
            <div className="border border-slate-200 rounded-xl overflow-hidden space-y-3 p-4 bg-slate-50/50">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-bold text-slate-800">
                  إجمالي السطور المقروءة: <span className="font-mono">{importPreview.totalParsed}</span>
                </span>
                <span className="font-bold text-emerald-700">
                  مطابقة لموظفين: <span className="font-mono">{importPreview.matchedCount}</span>
                </span>
                {importPreview.unmatchedPins.length > 0 && (
                  <span className="font-bold text-amber-700">
                    أرقام غير مربوطة بعد: {importPreview.unmatchedPins.join('، ')}
                  </span>
                )}
              </div>

              <div className="max-h-60 overflow-auto bg-white border border-slate-200 rounded-lg">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b text-slate-600">
                    <tr>
                      <th className="p-2.5">رقم البصمة</th>
                      <th className="p-2.5">الموظف المطابق</th>
                      <th className="p-2.5">التاريخ والوقت</th>
                      <th className="p-2.5">طريقة التحقق</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importPreview.sampleRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-mono font-bold">{row.biometricUserId}</td>
                        <td className="p-2.5">
                          {row.employeeName ? (
                            <span className="text-emerald-700 font-semibold">{row.employeeName}</span>
                          ) : (
                            <span className="text-amber-600">غير مربوط بعد (يُحفظ للربط لاحقاً)</span>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-slate-600">
                          {formatDateTimeShort(row.punchedAt)}
                        </td>
                        <td className="p-2.5 text-slate-600">
                          {VERIFY_LABELS[row.verifyMode] || row.verifyMode}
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

      {/* TAB 4: RAW PUNCHES & UNMATCHED PINS */}
      {activeTab === 'LOGS' && (
        <div className="space-y-4">
          {unmatchedPins.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                يوجد {unmatchedPins.length} رقم بصمة وصل من الأجهزة ولم يُربط بموظف بعد — اربطه هنا لتُحسب حركاته السابقة تلقائياً:
              </div>
              <div className="space-y-2">
                {unmatchedPins.map((u) => (
                  <div
                    key={u.biometricUserId}
                    className="bg-white border border-amber-200/80 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-amber-900 bg-amber-100 px-2.5 py-1 rounded-lg">
                        PIN: {u.biometricUserId}
                      </span>
                      <span className="text-slate-600">
                        {u.count} بصمة · آخر ظهور: {formatDateTimeShort(u.lastSeenAt)} ({u.deviceName})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={pinAssignTarget[u.biometricUserId] || ''}
                        onChange={(e) =>
                          setPinAssignTarget((prev) => ({
                            ...prev,
                            [u.biometricUserId]: e.target.value,
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs outline-none"
                      >
                        <option value="">اختر الموظف...</option>
                        {attendance.map((emp) => (
                          <option key={emp.employeeId} value={emp.employeeId}>
                            {emp.fullName}
                            {emp.biometricId ? ` (مربوط بـ ${emp.biometricId})` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={saving || !pinAssignTarget[u.biometricUserId]}
                        onClick={() =>
                          handleSaveBiometricPin(
                            pinAssignTarget[u.biometricUserId],
                            u.biometricUserId
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        ربط فوري
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3.5 font-bold">التاريخ والوقت</th>
                    <th className="p-3.5 font-bold">رقم البصمة</th>
                    <th className="p-3.5 font-bold">الموظف</th>
                    <th className="p-3.5 font-bold">الجهاز</th>
                    <th className="p-3.5 font-bold">طريقة التحقق</th>
                    <th className="p-3.5 font-bold">المصدر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentPunches.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-10 text-center text-slate-400">
                        لم تصل أي بصمات بعد. اربط جهازاً أو استورد ملف attlog.dat لعرض السجل الخام هنا.
                      </td>
                    </tr>
                  ) : (
                    recentPunches.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="p-3.5 font-mono text-slate-700">
                          {formatDateTimeShort(p.punchedAt)}
                        </td>
                        <td className="p-3.5 font-mono font-bold text-slate-900">
                          {p.biometricUserId}
                        </td>
                        <td className="p-3.5">
                          {p.employeeName ? (
                            <span className="font-bold text-slate-800">{p.employeeName}</span>
                          ) : (
                            <span className="text-amber-600 font-semibold">غير مربوط بموظف</span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-600">{p.deviceName}</td>
                        <td className="p-3.5 text-slate-600">
                          <div className="flex items-center gap-2">
                            <span>{VERIFY_LABELS[p.verifyMode] || p.verifyMode}</span>
                            {p.confidenceScore ? (
                              <span className="font-mono text-[11px] text-emerald-700 font-bold tabular-nums">
                                ({Math.round(p.confidenceScore)}%)
                              </span>
                            ) : null}
                            {p.snapshotDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSnapshotPreview({
                                    url: p.snapshotDataUrl!,
                                    name: p.employeeName || p.biometricUserId,
                                    time: formatDateTimeShort(p.punchedAt),
                                    confidence: p.confidenceScore ?? null,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:border-teal-500 text-teal-700 text-[11px] font-bold cursor-pointer"
                                title="عرض لقطة الكاميرا"
                              >
                                <Camera className="w-3 h-3" />
                                اللقطة
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-slate-500">
                          {p.source === 'WEBCAM_KIOSK' ? 'كاميرا الويب' : p.source}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Biometric Device Modal */}
      {deviceModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setDeviceModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Fingerprint className="w-5 h-5 text-teal-600" />
                إضافة وربط جهاز بصمة جديد
              </h2>
              <button
                type="button"
                onClick={() => setDeviceModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDevice} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم الجهاز *</label>
                <input
                  required
                  type="text"
                  value={deviceForm.name}
                  onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
                  placeholder="مثال: جهاز بصمة الاستقبال الرئيسي"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الماركة</label>
                  <select
                    value={deviceForm.brand}
                    onChange={(e) => setDeviceForm({ ...deviceForm, brand: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-teal-600"
                  >
                    <option value="ZKTECO">ZKTeco</option>
                    <option value="HIKVISION">Hikvision</option>
                    <option value="ANVIZ">Anviz</option>
                    <option value="GENERIC">أخرى / عام</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الموديل (اختياري)</label>
                  <input
                    type="text"
                    value={deviceForm.model}
                    onChange={(e) => setDeviceForm({ ...deviceForm, model: e.target.value })}
                    placeholder="K40 / iClock680 / DS-K1T"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    الرقم التسلسلي (Serial Number) *
                  </label>
                  <input
                    required
                    type="text"
                    dir="ltr"
                    value={deviceForm.serialNumber}
                    onChange={(e) => setDeviceForm({ ...deviceForm, serialNumber: e.target.value })}
                    placeholder="ZK2026001"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة الربط</label>
                  <select
                    value={deviceForm.connectionMode}
                    onChange={(e) =>
                      setDeviceForm({ ...deviceForm, connectionMode: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none focus:border-teal-600"
                  >
                    <option value="CLOUD_PUSH">ربط سحابي تلقائي (ADMS / Push)</option>
                    <option value="LOCAL_AGENT">شبكة محلية (LAN Sync Agent)</option>
                    <option value="USB_IMPORT">استيراد ملفات USB فقط</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    عنوان IP المحلي (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={deviceForm.ipAddress}
                    onChange={(e) => setDeviceForm({ ...deviceForm, ipAddress: e.target.value })}
                    placeholder="192.168.1.201"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المنفذ (Port)</label>
                  <input
                    type="number"
                    dir="ltr"
                    value={deviceForm.port}
                    onChange={(e) => setDeviceForm({ ...deviceForm, port: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">الموقع بالمركز</label>
                <input
                  type="text"
                  value={deviceForm.location}
                  onChange={(e) => setDeviceForm({ ...deviceForm, location: e.target.value })}
                  placeholder="الاستقبال / الدور الثاني"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeviceModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'جاري التسجيل...' : 'حفظ وتوليد مفتاح الربط'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Device Confirmation Modal */}
      {deleteDeviceTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">تأكيد حذف جهاز البصمة</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل تريد حذف الجهاز{' '}
              <strong className="text-slate-900">{deleteDeviceTarget.name}</strong>؟ سيتم إيقاف
              مفتاح الربط الخاص به مع الاحتفاظ بسجلات الحضور التاريخية.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDeviceTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteDevice}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'جاري الحذف...' : 'حذف الجهاز'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Face Enrollment Modal from Daily Attendance Table */}
      {faceEnrollTarget && (
        <FaceEnrollmentModal
          isOpen={Boolean(faceEnrollTarget)}
          employeeId={faceEnrollTarget.employeeId}
          employeeName={faceEnrollTarget.fullName}
          alreadyEnrolled={Boolean(faceEnrollTarget.hasFaceTemplate)}
          onClose={() => setFaceEnrollTarget(null)}
          onSaved={() => {
            setFeedback({
              type: 'success',
              text: `تم حفظ بصمة الوجه للموظف (${faceEnrollTarget.fullName}) بنجاح`,
            });
            loadAll(workDate);
          }}
          onDeleted={() => {
            setFeedback({
              type: 'success',
              text: `تم حذف بصمة الوجه للموظف (${faceEnrollTarget.fullName})`,
            });
            loadAll(workDate);
          }}
        />
      )}

      {/* Verification Snapshot Lightbox */}
      {snapshotPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setSnapshotPreview(null)}
        >
          <div
            className="bg-white rounded-2xl p-4 max-w-md w-full space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">{snapshotPreview.name}</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {snapshotPreview.time}
                  {snapshotPreview.confidence
                    ? ` · نسبة التطابق ${Math.round(snapshotPreview.confidence)}%`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotPreview(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={snapshotPreview.url}
              alt={snapshotPreview.name}
              className="w-full rounded-xl border border-slate-200 object-cover"
            />
          </div>
        </div>
      )}
    </div>
  );
}
