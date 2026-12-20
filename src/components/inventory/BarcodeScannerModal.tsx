'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Keyboard,
  ScanBarcode,
  X,
  CheckCircle2,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';

/**
 * Generates a valid 13-digit EAN-13 barcode (prefix 200 for internal medical clinic items)
 * scannable by all USB, Bluetooth, and camera barcode readers.
 */
export function generateInternalBarcode(): string {
  const randomDigits = String(Date.now()).slice(-6) + String(Math.floor(100 + Math.random() * 900));
  const base12 = `200${randomDigits}`.slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(base12[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

/**
 * Plays a short crisp confirmation beep via Web Audio API (no external audio files required).
 */
export function playScanBeep(success = true) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 1180 : 320, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.09 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.1 : 0.2));
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

/**
 * Global USB / Bluetooth HID barcode gun listener.
 * Detects rapid scanner keystroke bursts (ending in Enter) even when no input is focused.
 */
export function useUsbBarcodeListener(
  enabled: boolean,
  onScan: (code: string) => void
) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      const now = Date.now();
      if (now - lastTimeRef.current > 80) {
        bufferRef.current = '';
      }
      lastTimeRef.current = now;

      if (e.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= 4) {
          e.preventDefault();
          onScanRef.current(scanned);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => { ok?: boolean; message?: string } | void;
  title?: string;
  subtitle?: string;
  continuous?: boolean;
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  title = 'قارئ الباركود للمخزن',
  subtitle = 'استخدم جهاز قارئ الباركود (USB / بلوتوث) مباشرة أو امسح عبر الكاميرا',
  continuous = false,
}: BarcodeScannerModalProps) {
  const [mode, setMode] = useState<'usb' | 'camera'>('usb');
  const [manualCode, setManualCode] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraError, setCameraError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [lastResult, setLastResult] = useState<{
    code: string;
    ok: boolean;
    message?: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<any>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const regionId = 'inventory-camera-barcode-region';

  const handleDetected = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      const now = Date.now();
      if (
        lastDecodedRef.current.code === code &&
        now - lastDecodedRef.current.at < 1200
      ) {
        return;
      }
      lastDecodedRef.current = { code, at: now };

      const res = onScan(code);
      const ok = res?.ok !== false;
      if (soundEnabled) playScanBeep(ok);

      setLastResult({
        code,
        ok,
        message: res?.message || (ok ? `تمت قراءة الباركود: ${code}` : `لم يتم العثور على الصنف: ${code}`),
      });

      if (!continuous && ok) {
        setTimeout(() => {
          onClose();
        }, 280);
      }
    },
    [onScan, soundEnabled, continuous, onClose]
  );

  // Auto-focus USB scanner input when modal opens in USB mode
  useEffect(() => {
    if (!open) {
      setManualCode('');
      setLastResult(null);
      setCameraError('');
      return;
    }
    if (mode === 'usb') {
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [open, mode]);

  // Manage camera lifecycle with html5-qrcode
  useEffect(() => {
    if (!open || mode !== 'camera') {
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      setCameraError('');
      setCameraActive(false);
      try {
        const mod = await import('html5-qrcode');
        if (cancelled) return;
        const Html5Qrcode = mod.Html5Qrcode;
        const instance = new Html5Qrcode(regionId);
        scannerRef.current = instance;

        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 140 },
          },
          (decodedText: string) => {
            handleDetected(decodedText);
          },
          () => {
            // ignore frame-level misses
          }
        );
        if (!cancelled) setCameraActive(true);
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          setCameraError(
            msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')
              ? 'تم رفض إذن الكاميرا. يمكنك السماح للكاميرا من إعدادات المتصفح أو استخدام قارئ USB.'
              : 'تعذر تشغيل الكاميرا على هذا الجهاز. يمكنك استخدام قارئ الباركود USB/بلوتوث أو الإدخال المباشر.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (inst) {
        Promise.resolve()
          .then(() => inst.stop())
          .catch(() => {})
          .finally(() => {
            try {
              inst.clear();
            } catch {
              // ignore
            }
          });
      }
    };
  }, [open, mode, handleDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleDetected(manualCode);
    setManualCode('');
    inputRef.current?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ScanBarcode className="w-5 h-5 text-emerald-600" />
              {title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              title={soundEnabled ? 'كتم صوت المسح' : 'تفعيل صوت المسح'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
          <button
            type="button"
            onClick={() => setMode('usb')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'usb'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            قارئ USB / بلوتوث
          </button>
          <button
            type="button"
            onClick={() => setMode('camera')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'camera'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Camera className="w-4 h-4" />
            كاميرا الجهاز
          </button>
        </div>

        {mode === 'usb' ? (
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-5 text-center space-y-3">
              <ScanBarcode className="w-10 h-10 text-emerald-600 mx-auto" />
              <div className="text-xs font-semibold text-slate-700">
                وجّه قارئ الباركود نحو الملصق واضغط زر المسح — أو اكتب الكود واضغط Enter
              </div>
              <input
                ref={inputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="جاهز لاستقبال الباركود..."
                dir="ltr"
                autoComplete="off"
                className="w-full text-center font-mono text-sm font-bold px-4 py-2.5 rounded-xl border border-slate-300 bg-white outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                تأكيد القراءة
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[250px] flex items-center justify-center">
              <div id={regionId} className="w-full" />
              {!cameraActive && !cameraError && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">
                  جاري تشغيل الكاميرا...
                </div>
              )}
            </div>

            {cameraError && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 px-3.5 py-2.5 rounded-xl text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cameraError}</span>
              </div>
            )}

            <div className="flex justify-between items-center text-[11px] text-slate-500">
              <span>يدعم Code128 و EAN-13 و UPC و QR</span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

        {lastResult && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              lastResult.ok
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {lastResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{lastResult.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
