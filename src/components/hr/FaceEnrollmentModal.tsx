'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanFace,
  Trash2,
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

interface FaceEnrollmentModalProps {
  isOpen: boolean;
  employeeId: string;
  employeeName: string;
  alreadyEnrolled?: boolean;
  onClose: () => void;
  onSaved: (info: { sampleCount: number; thumbnailDataUrl: string | null }) => void;
  onDeleted?: () => void;
}

interface CapturedSample {
  stepIndex: number;
  label: string;
  descriptor: number[];
  previewUrl: string;
}

const CAPTURE_STEPS = [
  {
    key: 'front',
    title: 'اللقطة 1: النظر مباشرة للكاميرا',
    hint: 'انظر للأمام مباشرةً مع إضاءة واضحة على الوجه',
  },
  {
    key: 'right',
    title: 'اللقطة 2: التفاتة خفيفة لليمين',
    hint: 'أدِر وجهك قليلاً نحو اليمين مع بقاء العينين واضحتين',
  },
  {
    key: 'left',
    title: 'اللقطة 3: التفاتة خفيفة لليسار',
    hint: 'أدِر وجهك قليلاً نحو اليسار لتقوية دقة التعرّف',
  },
] as const;

export default function FaceEnrollmentModal({
  isOpen,
  employeeId,
  employeeName,
  alreadyEnrolled = false,
  onClose,
  onSaved,
  onDeleted,
}: FaceEnrollmentModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [error, setError] = useState<string>('');

  const [liveStatus, setLiveStatus] = useState<
    'LOADING' | 'NO_FACE' | 'MULTIPLE_FACES' | 'TOO_SMALL' | 'READY'
  >('LOADING');
  const [liveDescriptor, setLiveDescriptor] = useState<number[] | null>(null);

  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const currentStepIdx = Math.min(samples.length, CAPTURE_STEPS.length - 1);
  const isAllCaptured = samples.length >= CAPTURE_STEPS.length;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      setError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'المتصفح لا يدعم فتح الكاميرا — تأكد من فتح النظام عبر HTTPS ومنح إذن الكاميرا'
          );
        }
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
            : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraReady(true);

        const available = await listVideoInputDevices();
        setCameras(available);
        if (!deviceId && available.length > 0) {
          const activeTrack = stream.getVideoTracks()[0];
          const activeDeviceId = activeTrack?.getSettings?.().deviceId;
          if (activeDeviceId) setSelectedCameraId(activeDeviceId);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'تم رفض إذن الوصول للكاميرا — يرجى السماح للكاميرا من شريط عنوان المتصفح ثم إعادة المحاولة'
            : err instanceof Error && err.name === 'NotFoundError'
              ? 'لم يتم العثور على كاميرا ويب متصلة بهذا الجهاز'
              : err instanceof Error
                ? err.message
                : 'تعذر تشغيل كاميرا الويب';
        setError(msg);
      }
    },
    [stopCamera]
  );

  // Initialize models & webcam when modal opens
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setSamples([]);
    setError('');
    setLiveStatus('LOADING');
    setLiveDescriptor(null);

    (async () => {
      try {
        await Promise.all([loadFaceModels(), startCamera(selectedCameraId || undefined)]);
        if (!cancelled) {
          setModelsReady(true);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'تعذر تحميل محرك التعرف على الوجه'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Continuous live detection loop while capturing
  useEffect(() => {
    if (!isOpen || !modelsReady || !cameraReady || isAllCaptured) return;

    const timer = window.setInterval(async () => {
      if (busyRef.current || !videoRef.current) return;
      busyRef.current = true;
      try {
        const result = await detectFaceWithDescriptor(videoRef.current);
        if (result.status === 'OK' && result.descriptor) {
          setLiveStatus('READY');
          setLiveDescriptor(result.descriptor);
        } else {
          setLiveStatus(
            result.status === 'MULTIPLE_FACES'
              ? 'MULTIPLE_FACES'
              : result.status === 'TOO_SMALL'
                ? 'TOO_SMALL'
                : 'NO_FACE'
          );
          setLiveDescriptor(null);
        }
      } catch {
        // Skip single-frame errors gracefully
      } finally {
        busyRef.current = false;
      }
    }, 320);

    return () => window.clearInterval(timer);
  }, [isOpen, modelsReady, cameraReady, isAllCaptured]);

  const handleCaptureAngle = async () => {
    if (!videoRef.current || isAllCaptured) return;
    setError('');

    let descriptor = liveDescriptor;
    if (!descriptor) {
      const fresh = await detectFaceWithDescriptor(videoRef.current);
      if (fresh.status !== 'OK' || !fresh.descriptor) {
        setError(
          fresh.status === 'MULTIPLE_FACES'
            ? 'يوجد أكثر من وجه أمام الكاميرا — يرجى وقوف الموظف بمفرده'
            : fresh.status === 'TOO_SMALL'
              ? 'الوجه بعيد عن الكاميرا — يرجى الاقتراب قليلاً'
              : 'لم يتم اكتشاف وجه واضح — يرجى النظر للكاميرا في إضاءة جيدة'
        );
        return;
      }
      descriptor = fresh.descriptor;
    }

    const previewUrl = captureCompressedFaceSnapshot(videoRef.current, 280, 0.72) || '';
    const step = CAPTURE_STEPS[samples.length];
    playConfirmationTone('info');
    setSamples((prev) => [
      ...prev,
      {
        stepIndex: prev.length,
        label: step.title,
        descriptor: descriptor!,
        previewUrl,
      },
    ]);
  };

  const handleResetSamples = () => {
    setSamples([]);
    setError('');
  };

  const handleSaveTemplate = async () => {
    if (samples.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/hr/biometric/face/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId,
          descriptors: samples.map((s) => s.descriptor),
          thumbnailDataUrl: samples[0]?.previewUrl || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ بصمة الوجه');
      }
      playConfirmationTone('success');
      stopCamera();
      onSaved({
        sampleCount: samples.length,
        thumbnailDataUrl: samples[0]?.previewUrl || null,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بصمة الوجه');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = async () => {
    setDeleting(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/hr/biometric/face/templates?employeeId=${encodeURIComponent(employeeId)}`,
        { method: 'DELETE', headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'تعذر حذف بصمة الوجه');
      stopCamera();
      onDeleted?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر حذف بصمة الوجه');
    } finally {
      setDeleting(false);
    }
  };

  if (!isOpen) return null;

  const statusText =
    !modelsReady || !cameraReady
      ? 'جاري تجهيز الكاميرا ومحرك التعرف على الوجه...'
      : isAllCaptured
        ? 'تم التقاط جميع الزوايا بنجاح — اضغط «حفظ بصمة الوجه»'
        : liveStatus === 'READY'
          ? 'الوجه واضح ومثالي — اضغط «التقاط اللقطة»'
          : liveStatus === 'MULTIPLE_FACES'
            ? 'يرجى وجود شخص واحد فقط أمام الكاميرا'
            : liveStatus === 'TOO_SMALL'
              ? 'اقترب قليلاً من الكاميرا ليكون الوجه داخل الإطار'
              : 'ضع وجه الموظف داخل الإطار البيضاوي';

  const frameBorderColor = isAllCaptured
    ? 'border-emerald-400'
    : liveStatus === 'READY'
      ? 'border-emerald-400'
      : liveStatus === 'MULTIPLE_FACES' || liveStatus === 'TOO_SMALL'
        ? 'border-amber-400'
        : 'border-white/60';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl overflow-hidden shadow-2xl max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 border border-teal-100 flex items-center justify-center shrink-0">
              <ScanFace className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-900 truncate">
                {alreadyEnrolled ? 'تحديث بصمة الوجه' : 'تسجيل بصمة الوجه'} — {employeeName}
              </h2>
              <p className="text-xs text-slate-500">
                التقط 3 زوايا واضحة للوجه لتفعيل الحضور والانصراف عبر كاميرا الويب
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Camera selector if multiple webcams exist */}
          {cameras.length > 1 && (
            <div className="flex items-center justify-between gap-3 text-xs">
              <label className="font-bold text-slate-700">الكاميرا المستخدمة</label>
              <select
                value={selectedCameraId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedCameraId(id);
                  startCamera(id);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold outline-none focus:border-teal-600"
              >
                {cameras.map((cam, idx) => (
                  <option key={cam.deviceId || idx} value={cam.deviceId}>
                    {cam.label || `كاميرا ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Live Camera Viewport */}
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[16/10] border border-slate-200">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />

            {/* Face Alignment Oval Guide */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`w-44 h-56 sm:w-52 sm:h-64 rounded-[50%] border-2 border-dashed transition-colors duration-200 ${frameBorderColor}`}
                style={{
                  boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.34)',
                }}
              />
            </div>

            {/* Loading Overlay */}
            {(!modelsReady || !cameraReady) && !error && (
              <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2.5 text-white text-xs font-semibold">
                <Loader2 className="w-6 h-6 animate-spin text-teal-400" />
                <span>جاري تشغيل الكاميرا وتجهيز نموذج الوجه...</span>
              </div>
            )}

            {/* Bottom Measured Contrast Scrim for Guided Prompt */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent px-4 pt-8 pb-3.5 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black">
                    {isAllCaptured
                      ? 'اكتملت اللقطات الثلاث (3 / 3)'
                      : CAPTURE_STEPS[currentStepIdx].title}
                  </div>
                  <div className="text-[11px] text-slate-200 mt-0.5">
                    {isAllCaptured ? statusText : CAPTURE_STEPS[currentStepIdx].hint}
                  </div>
                </div>
                <div className="text-[11px] font-bold text-teal-200">
                  {statusText}
                </div>
              </div>
            </div>
          </div>

          {/* 3-Angle Capture Slots */}
          <div className="grid grid-cols-3 gap-3">
            {CAPTURE_STEPS.map((step, idx) => {
              const captured = samples[idx];
              const isCurrent = idx === samples.length && !isAllCaptured;
              return (
                <div
                  key={step.key}
                  className={`rounded-xl border p-2.5 flex items-center gap-2.5 transition ${
                    captured
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : isCurrent
                        ? 'border-teal-300 bg-teal-50/40'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="w-11 h-11 rounded-lg bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {captured?.previewUrl ? (
                      <img
                        src={captured.previewUrl}
                        alt={step.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera
                        className={`w-4 h-4 ${
                          isCurrent ? 'text-teal-600' : 'text-slate-400'
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">
                      زاوية {idx + 1}
                    </div>
                    <div
                      className={`text-[11px] font-semibold mt-0.5 ${
                        captured
                          ? 'text-emerald-700'
                          : isCurrent
                            ? 'text-teal-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {captured ? 'تم الالتقاط' : isCurrent ? 'الخطوة الحالية' : 'بانتظار'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {alreadyEnrolled && (
              <button
                type="button"
                disabled={deleting || saving}
                onClick={handleDeleteTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'جاري الحذف...' : 'حذف البصمة المسجلة'}
              </button>
            )}
            {samples.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={handleResetSamples}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                إعادة الالتقاط
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              إلغاء
            </button>

            {!isAllCaptured ? (
              <button
                type="button"
                disabled={!modelsReady || !cameraReady || liveStatus !== 'READY'}
                onClick={handleCaptureAngle}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black shadow-xs disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                التقاط اللقطة ({samples.length + 1} / {CAPTURE_STEPS.length})
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveTemplate}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {saving ? 'جاري الحفظ...' : 'حفظ بصمة الوجه'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
