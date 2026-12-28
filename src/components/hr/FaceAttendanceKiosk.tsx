'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '@/lib/firebase';
import {
  captureCompressedFaceSnapshot,
  detectFaceWithDescriptor,
  listVideoInputDevices,
  loadFaceModels,
  playConfirmationTone,
} from '@/lib/face-engine-client';
import {
  FACE_MATCH_THRESHOLD,
  matchDescriptorAgainstTemplates,
  type FaceTemplateCandidate,
} from '@/lib/face-recognition-server';
import FaceEnrollmentModal from './FaceEnrollmentModal';

export interface FaceEmployeeStatusRow {
  employeeId: string;
  fullName: string;
  department: string;
  jobTitle: string;
  biometricId: string;
  enrolled: boolean;
  sampleCount: number;
  thumbnailDataUrl: string | null;
  enrolledAt: string | null;
  descriptors?: number[][];
}

interface RecentFacePunchItem {
  id: string;
  employeeName: string;
  department: string;
  punchType: 'CHECK_IN' | 'CHECK_OUT';
  punchedAt: string;
  confidence: number;
  lateMinutes: number;
  snapshotDataUrl: string | null;
}

interface KioskConfirmationBanner {
  kind: 'RECORDED' | 'COOLDOWN' | 'ERROR';
  title: string;
  subtitle: string;
  detail?: string;
  timeLabel?: string;
  confidence?: number;
}

interface FaceAttendanceKioskProps {
  onPunchRecorded?: () => void;
}

interface LivenessTracker {
  employeeId: string;
  stableFrames: number;
  minEar: number;
  maxEar: number;
  minYaw: number;
  maxYaw: number;
  passed: boolean;
}

function formatClock(dt: Date): string {
  return dt.toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

export default function FaceAttendanceKiosk({
  onPunchRecorded,
}: FaceAttendanceKioskProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopBusyRef = useRef(false);
  const submittingRef = useRef(false);
  const livenessRef = useRef<LivenessTracker | null>(null);
  const recentClientCooldownRef = useRef<Map<string, number>>(new Map());

  const [employees, setEmployees] = useState<FaceEmployeeStatusRow[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [searchStaff, setSearchStaff] = useState('');

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const [punchMode, setPunchMode] = useState<'AUTO' | 'CHECK_IN' | 'CHECK_OUT'>('AUTO');
  const [requireLiveness, setRequireLiveness] = useState(true);
  const [kioskLabel, setKioskLabel] = useState('كاميرا الاستقبال (بصمة الوجه)');

  const [clockText, setClockText] = useState('');
  const [scanPhase, setScanPhase] = useState<
    'IDLE' | 'NO_FACE' | 'MULTIPLE' | 'TOO_SMALL' | 'UNKNOWN' | 'LIVENESS' | 'VERIFYING'
  >('IDLE');
  const [candidateName, setCandidateName] = useState<string>('');
  const [confirmation, setConfirmation] = useState<KioskConfirmationBanner | null>(null);
  const [sessionPunches, setSessionPunches] = useState<RecentFacePunchItem[]>([]);
  const [previewSnapshot, setPreviewSnapshot] = useState<string | null>(null);

  // Enrollment modal target
  const [enrollTarget, setEnrollTarget] = useState<FaceEmployeeStatusRow | null>(null);

  // Live digital clock
  useEffect(() => {
    setClockText(formatClock(new Date()));
    const t = window.setInterval(() => setClockText(formatClock(new Date())), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/biometric/face/templates?includeDescriptors=1', {
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل بصمات الوجوه');
      setEmployees(Array.isArray(data.employees) ? data.employees : []);
    } catch (err: unknown) {
      setCameraError(err instanceof Error ? err.message : 'تعذر تحميل بصمات الوجوه');
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const candidates = useMemo<FaceTemplateCandidate[]>(() => {
    return employees
      .filter((e) => e.enrolled && Array.isArray(e.descriptors) && e.descriptors.length > 0)
      .map((e) => ({
        employeeId: e.employeeId,
        fullName: e.fullName,
        department: e.department,
        jobTitle: e.jobTitle,
        role: null,
        biometricId: e.biometricId,
        descriptors: e.descriptors!,
      }));
  }, [employees]);

  const enrolledCount = useMemo(
    () => employees.filter((e) => e.enrolled).length,
    [employees]
  );

  const filteredStaff = useMemo(() => {
    const q = searchStaff.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.jobTitle.toLowerCase().includes(q)
    );
  }, [employees, searchStaff]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    livenessRef.current = null;
    setCameraActive(false);
    setScanPhase('IDLE');
    setCandidateName('');
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      setCameraError('');
      setStartingCamera(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'المتصفح لا يدعم تشغيل الكاميرا — تأكد من فتح الموقع عبر HTTPS'
          );
        }
        await loadFaceModels();
        setModelsReady(true);

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 960 }, height: { ideal: 540 } }
            : { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } },
        });
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setScanPhase('NO_FACE');

        const available = await listVideoInputDevices();
        setCameras(available);
        if (!deviceId && available.length > 0) {
          const activeDeviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
          if (activeDeviceId) setSelectedCameraId(activeDeviceId);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'تم رفض إذن الكاميرا — يرجى السماح للكاميرا من إعدادات المتصفح'
            : err instanceof Error && err.name === 'NotFoundError'
              ? 'لا توجد كاميرا ويب متصلة بهذا الجهاز'
              : err instanceof Error
                ? err.message
                : 'تعذر تشغيل كاميرا الويب';
        setCameraError(msg);
      } finally {
        setStartingCamera(false);
      }
    },
    [stopCamera]
  );

  // Stop webcam cleanly on unmount
  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection on unsupported mobile browsers
    }
  };

  const submitVerifiedPunch = useCallback(
    async (descriptor: number[], livenessPassed: boolean) => {
      if (submittingRef.current || !videoRef.current) return;
      submittingRef.current = true;
      setScanPhase('VERIFYING');

      try {
        const snapshotDataUrl = captureCompressedFaceSnapshot(
          videoRef.current,
          320,
          0.72
        );
        const headers = await getAuthHeaders();
        const res = await fetch('/api/hr/biometric/face/punch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            descriptor,
            livenessPassed,
            punchType: punchMode,
            kioskName: kioskLabel,
            snapshotDataUrl,
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          playConfirmationTone('error');
          setConfirmation({
            kind: 'ERROR',
            title: 'تعذر تأكيد البصمة',
            subtitle: data.error || 'لم يتم التعرّف على الموظف بدقة كافية',
          });
          setTimeout(() => setConfirmation(null), 3200);
          return;
        }

        if (data.status === 'COOLDOWN') {
          playConfirmationTone('info');
          if (data.employee?.id) {
            recentClientCooldownRef.current.set(data.employee.id, Date.now());
          }
          setConfirmation({
            kind: 'COOLDOWN',
            title: data.employee?.fullName || 'الموظف',
            subtitle: data.message || 'تم تسجيل بصمتك بالفعل قبل قليل',
            timeLabel: data.lastPunchedAt ? formatShortTime(data.lastPunchedAt) : undefined,
            confidence: data.confidence,
          });
          setTimeout(() => setConfirmation(null), 3200);
          return;
        }

        // Recorded successfully!
        playConfirmationTone('success');
        if (data.employee?.id) {
          recentClientCooldownRef.current.set(data.employee.id, Date.now());
        }

        const isOut = data.punchType === 'CHECK_OUT';
        const lateMinutes = Number(data.attendance?.lateMinutes || 0);
        const punchTime = data.punchedAt ? formatShortTime(data.punchedAt) : formatShortTime(new Date().toISOString());

        setConfirmation({
          kind: 'RECORDED',
          title: `${isOut ? 'تم تسجيل الانصراف' : 'تم تسجيل الحضور'} — ${data.employee?.fullName}`,
          subtitle: data.employee?.department || 'المركز الطبي',
          detail: isOut
            ? 'نتمنى لك يوماً سعيداً'
            : lateMinutes > 0
              ? `ملاحظة: تأخير ${lateMinutes} دقيقة عن موعد الوردية`
              : 'حضور منضبط في الموعد',
          timeLabel: punchTime,
          confidence: data.confidence,
        });

        setSessionPunches((prev) => [
          {
            id: `${Date.now()}-${data.employee?.id || ''}`,
            employeeName: data.employee?.fullName || 'موظف',
            department: data.employee?.department || 'عام',
            punchType: isOut ? 'CHECK_OUT' : 'CHECK_IN',
            punchedAt: data.punchedAt || new Date().toISOString(),
            confidence: Number(data.confidence || 0),
            lateMinutes,
            snapshotDataUrl,
          },
          ...prev.slice(0, 14),
        ]);

        onPunchRecorded?.();
        setTimeout(() => setConfirmation(null), 3800);
      } catch {
        playConfirmationTone('error');
        setConfirmation({
          kind: 'ERROR',
          title: 'خطأ في الاتصال بالخادم',
          subtitle: 'يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى',
        });
        setTimeout(() => setConfirmation(null), 3000);
      } finally {
        livenessRef.current = null;
        submittingRef.current = false;
      }
    },
    [kioskLabel, onPunchRecorded, punchMode]
  );

  // Live recognition + liveness detection loop
  useEffect(() => {
    if (!cameraActive || !modelsReady || enrollTarget) return;

    const timer = window.setInterval(async () => {
      if (loopBusyRef.current || submittingRef.current || !videoRef.current) return;
      if (candidates.length === 0) {
        setScanPhase('NO_FACE');
        return;
      }

      loopBusyRef.current = true;
      try {
        const frame = await detectFaceWithDescriptor(videoRef.current);

        if (frame.status === 'NO_FACE') {
          livenessRef.current = null;
          setScanPhase('NO_FACE');
          setCandidateName('');
          return;
        }
        if (frame.status === 'MULTIPLE_FACES') {
          livenessRef.current = null;
          setScanPhase('MULTIPLE');
          setCandidateName('');
          return;
        }
        if (frame.status === 'TOO_SMALL' || !frame.descriptor) {
          livenessRef.current = null;
          setScanPhase('TOO_SMALL');
          setCandidateName('');
          return;
        }

        // Local fast pre-match against enrolled staff (final match is always verified server-side)
        const previewMatch = matchDescriptorAgainstTemplates(
          frame.descriptor,
          candidates,
          FACE_MATCH_THRESHOLD + 0.02
        );

        if (!previewMatch.matched || !previewMatch.best) {
          livenessRef.current = null;
          setScanPhase('UNKNOWN');
          setCandidateName('');
          return;
        }

        const emp = previewMatch.best.candidate;
        setCandidateName(emp.fullName);

        // Respect short client-side cooldown right after a successful punch (20s UI pause)
        const lastLocal = recentClientCooldownRef.current.get(emp.employeeId);
        if (lastLocal && Date.now() - lastLocal < 20_000) {
          return;
        }

        const ear = frame.ear ?? 0.3;
        const yaw = frame.yawRatio ?? 0.5;

        if (!livenessRef.current || livenessRef.current.employeeId !== emp.employeeId) {
          livenessRef.current = {
            employeeId: emp.employeeId,
            stableFrames: 1,
            minEar: ear,
            maxEar: ear,
            minYaw: yaw,
            maxYaw: yaw,
            passed: false,
          };
        } else {
          const tracker = livenessRef.current;
          tracker.stableFrames += 1;
          tracker.minEar = Math.min(tracker.minEar, ear);
          tracker.maxEar = Math.max(tracker.maxEar, ear);
          tracker.minYaw = Math.min(tracker.minYaw, yaw);
          tracker.maxYaw = Math.max(tracker.maxYaw, yaw);

          const blinked = tracker.minEar < 0.235 && tracker.maxEar - tracker.minEar >= 0.04;
          const headMoved = tracker.maxYaw - tracker.minYaw >= 0.085;
          if (blinked || headMoved) {
            tracker.passed = true;
          }
        }

        const tracker = livenessRef.current;
        if (!requireLiveness) {
          if (tracker.stableFrames >= 2) {
            await submitVerifiedPunch(frame.descriptor, false);
          } else {
            setScanPhase('LIVENESS');
          }
        } else if (tracker.passed) {
          await submitVerifiedPunch(frame.descriptor, true);
        } else {
          setScanPhase('LIVENESS');
        }
      } catch {
        // Ignore single-frame hiccups
      } finally {
        loopBusyRef.current = false;
      }
    }, 340);

    return () => window.clearInterval(timer);
  }, [cameraActive, modelsReady, candidates, requireLiveness, enrollTarget, submitVerifiedPunch]);

  const ringTone =
    confirmation?.kind === 'RECORDED'
      ? 'border-emerald-400'
      : confirmation?.kind === 'ERROR'
        ? 'border-rose-400'
        : scanPhase === 'VERIFYING'
          ? 'border-sky-400'
          : scanPhase === 'LIVENESS'
            ? 'border-amber-400'
            : scanPhase === 'MULTIPLE' || scanPhase === 'TOO_SMALL' || scanPhase === 'UNKNOWN'
              ? 'border-amber-300'
              : 'border-white/50';

  const statusPrompt =
    !cameraActive
      ? 'اضغط «تشغيل كاميرا البصمة» لبدء تسجيل حضور وانصراف الموظفين'
      : candidates.length === 0
        ? 'لا توجد وجوه مسجلة بعد — سجّل بصمة وجه موظف من القائمة الجانبية أولاً'
        : scanPhase === 'VERIFYING'
          ? 'جاري تأكيد الهوية وتسجيل الحضور...'
          : scanPhase === 'LIVENESS'
            ? requireLiveness
              ? `مرحباً ${candidateName} — ارمش بعينيك أو حرّك رأسك قليلاً للتأكيد`
              : `جاري التأكيد: ${candidateName}...`
            : scanPhase === 'MULTIPLE'
              ? 'يُرجى وقوف موظف واحد فقط أمام الكاميرا'
              : scanPhase === 'TOO_SMALL'
                ? 'اقترب قليلاً من الكاميرا ليظهر الوجه بوضوح'
                : scanPhase === 'UNKNOWN'
                  ? 'وجه غير مسجل — تأكد من تسجيل بصمة وجه الموظف أو وضوح الإضاءة'
                  : 'جاهز للمسح — قف أمام الكاميرا وانظر للأمام';

  return (
    <div ref={containerRef} className={isFullscreen ? 'bg-slate-950 p-6 min-h-screen overflow-y-auto' : 'space-y-5'}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* PRIMARY ZONE: Live Webcam Face Attendance Kiosk */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {/* Kiosk Toolbar */}
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2">
              <ScanFace className="w-4 h-4 text-teal-600 shrink-0" />
              <span className="font-black text-slate-900">محطة بصمة الوجه (كاميرا الويب)</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-mono font-bold text-slate-700 tabular-nums">{clockText}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Mode Segmented Control */}
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'AUTO', label: 'تلقائي' },
                    { id: 'CHECK_IN', label: 'حضور' },
                    { id: 'CHECK_OUT', label: 'انصراف' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPunchMode(m.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                      punchMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setRequireLiveness((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap transition ${
                  requireLiveness
                    ? 'bg-teal-50 border-teal-200 text-teal-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
                title="منع التلاعب باستخدام الصور أو شاشة الهاتف"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {requireLiveness ? 'فحص الحيوية: مفعّل' : 'الوضع السريع'}
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                title={isFullscreen ? 'إنهاء ملء الشاشة' : 'عرض بملء الشاشة للاستقبال'}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Camera Feed Canvas */}
          <div className="relative bg-slate-950 aspect-[16/10] w-full overflow-hidden">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover scale-x-[-1] transition-opacity duration-200 ${
                cameraActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Idle / Off State */}
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center">
                  <Camera className="w-8 h-8 text-teal-400" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <h3 className="text-base font-black text-white">
                    تشغيل كاميرا بصمة الوجه للاستقبال
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    يتعرّف النظام على الموظف محلياً داخل المتصفح، يتحقق من الحيوية لمنع الغش بالصور، ويسجل الحضور والانصراف مباشرةً.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={startingCamera}
                  onClick={() => startCamera(selectedCameraId || undefined)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {startingCamera ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  {startingCamera ? 'جاري تشغيل الكاميرا...' : 'تشغيل كاميرا البصمة'}
                </button>
              </div>
            )}

            {/* Alignment Ring when Active */}
            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`w-48 h-60 sm:w-56 sm:h-72 rounded-[50%] border-2 border-dashed transition-colors duration-200 ${ringTone}`}
                  style={{ boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.28)' }}
                />
              </div>
            )}

            {/* Verification Confirmation Overlay */}
            {confirmation && (
              <div className="absolute inset-x-4 top-4 z-20">
                <div
                  className={`rounded-2xl border px-4 py-3.5 shadow-xl backdrop-blur-md flex items-center justify-between gap-3 ${
                    confirmation.kind === 'RECORDED'
                      ? 'bg-emerald-950/90 border-emerald-500/60 text-white'
                      : confirmation.kind === 'COOLDOWN'
                        ? 'bg-sky-950/90 border-sky-400/60 text-white'
                        : 'bg-rose-950/90 border-rose-500/60 text-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {confirmation.kind === 'RECORDED' ? (
                      <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
                    ) : confirmation.kind === 'COOLDOWN' ? (
                      <UserCheck className="w-7 h-7 text-sky-300 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-7 h-7 text-rose-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-black truncate">{confirmation.title}</div>
                      <div className="text-xs text-slate-200 mt-0.5">
                        {confirmation.subtitle}
                        {confirmation.detail ? ` · ${confirmation.detail}` : ''}
                      </div>
                    </div>
                  </div>
                  {(confirmation.timeLabel || confirmation.confidence) && (
                    <div className="text-left shrink-0 font-mono tabular-nums">
                      {confirmation.timeLabel && (
                        <div className="text-sm font-black">{confirmation.timeLabel}</div>
                      )}
                      {confirmation.confidence ? (
                        <div className="text-[11px] text-emerald-300">
                          تطابق {confirmation.confidence}%
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bottom Prompt Bar with Scrim */}
            {cameraActive && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent px-4 pt-8 pb-3.5 text-white flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold flex items-center gap-2">
                  {scanPhase === 'VERIFYING' && (
                    <Loader2 className="w-4 h-4 animate-spin text-sky-400 shrink-0" />
                  )}
                  <span>{statusPrompt}</span>
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  إيقاف الكاميرا
                </button>
              </div>
            )}
          </div>

          {/* Kiosk Footer Settings Bar */}
          <div className="px-4 py-3 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={kioskLabel}
                onChange={(e) => setKioskLabel(e.target.value)}
                placeholder="اسم نقطة الكاميرا"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 font-semibold outline-none focus:border-teal-600 w-52"
              />
              {cameras.length > 1 && (
                <select
                  value={selectedCameraId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCameraId(id);
                    if (cameraActive) startCamera(id);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-teal-600"
                >
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                      {cam.label || `كاميرا ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="text-[11px] text-slate-500">
              المسجلون بالوجه:{' '}
              <strong className="font-mono text-slate-800 tabular-nums">
                {enrolledCount} / {employees.length}
              </strong>
            </div>
          </div>

          {cameraError && (
            <div className="px-4 py-3 bg-rose-50 border-t border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {cameraError}
              </span>
              <button type="button" onClick={() => setCameraError('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* SECONDARY ZONE: Live Session Log + Quick Employee Face Enrollment */}
        <div className="lg:col-span-5 space-y-5">
          {/* Session Verified Face Punches */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-900">
                آخر حركات بصمة الوجه في هذه الجلسة ({sessionPunches.length})
              </h3>
              <span className="text-[11px] text-slate-400">مع لقطة تحقق</span>
            </div>
            {sessionPunches.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                ستظهر هنا حركات الحضور والانصراف المسجّلة عبر الكاميرا فور حدوثها.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {sessionPunches.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.snapshotDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewSnapshot(item.snapshotDataUrl)}
                          className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 shrink-0 cursor-pointer hover:opacity-90"
                          title="عرض لقطة التحقق"
                        >
                          <img
                            src={item.snapshotDataUrl}
                            alt={item.employeeName}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                          <ScanFace className="w-4 h-4 text-slate-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {item.employeeName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.punchType === 'CHECK_OUT' ? 'انصراف' : 'حضور'} · تطابق{' '}
                          <span className="font-mono tabular-nums">{item.confidence}%</span>
                        </div>
                      </div>
                    </div>
                    <div className="font-mono font-bold text-slate-700 tabular-nums shrink-0">
                      {formatShortTime(item.punchedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Employee Face Enrollment Manager */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-xs font-black text-slate-900">
                إدارة بصمات وجوه الموظفين
              </h3>
              <button
                type="button"
                onClick={loadTemplates}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingTemplates ? 'animate-spin' : ''}`} />
                تحديث
              </button>
            </div>

            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchStaff}
                  onChange={(e) => setSearchStaff(e.target.value)}
                  placeholder="بحث باسم الموظف لتسجيل وجهه..."
                  className="w-full pr-8 pl-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {loadingTemplates ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  جاري تحميل قائمة الموظفين...
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  لا يوجد موظفون مطابقون للبحث.
                </div>
              ) : (
                filteredStaff.map((emp) => (
                  <div
                    key={emp.employeeId}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {emp.thumbnailDataUrl ? (
                          <img
                            src={emp.thumbnailDataUrl}
                            alt={emp.fullName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ScanFace className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {emp.department} ·{' '}
                          <span
                            className={
                              emp.enrolled
                                ? 'text-emerald-700 font-semibold'
                                : 'text-slate-400'
                            }
                          >
                            {emp.enrolled
                              ? `مسجل (${emp.sampleCount} زوايا)`
                              : 'غير مسجل'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        setEnrollTarget(emp);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 border transition ${
                        emp.enrolled
                          ? 'bg-white border-slate-200 text-slate-700 hover:border-teal-500 hover:text-teal-700'
                          : 'bg-teal-600 border-teal-600 text-white hover:bg-teal-700'
                      }`}
                    >
                      {emp.enrolled ? (
                        <>
                          <RefreshCw className="w-3 h-3" />
                          تحديث
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3 h-3" />
                          تسجيل الوجه
                        </>
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Enrollment Modal */}
      {enrollTarget && (
        <FaceEnrollmentModal
          isOpen={Boolean(enrollTarget)}
          employeeId={enrollTarget.employeeId}
          employeeName={enrollTarget.fullName}
          alreadyEnrolled={enrollTarget.enrolled}
          onClose={() => setEnrollTarget(null)}
          onSaved={() => {
            loadTemplates();
            onPunchRecorded?.();
          }}
          onDeleted={() => {
            loadTemplates();
            onPunchRecorded?.();
          }}
        />
      )}

      {/* Snapshot Lightbox */}
      {previewSnapshot && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setPreviewSnapshot(null)}
        >
          <div
            className="bg-white rounded-2xl p-3 max-w-md w-full space-y-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-teal-600" />
                لقطة التحقق لبصمة الوجه
              </span>
              <button
                type="button"
                onClick={() => setPreviewSnapshot(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewSnapshot}
              alt="لقطة التحقق"
              className="w-full rounded-xl border border-slate-200 object-cover"
            />
          </div>
        </div>
      )}
    </div>
  );
}
