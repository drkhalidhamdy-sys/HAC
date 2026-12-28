'use client';

type FaceApiModule = typeof import('@vladmandic/face-api');

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<FaceApiModule> | null = null;

const MODEL_BASE_URL = '/models/face';

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api');
  }
  return faceApiPromise;
}

export async function loadFaceModels(): Promise<FaceApiModule> {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE_URL),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_BASE_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE_URL),
      ]);
      return faceapi;
    })().catch((err) => {
      modelsLoadedPromise = null;
      throw err;
    });
  }
  return modelsLoadedPromise;
}

interface Point2D {
  x: number;
  y: number;
}

function ptDist(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Computes Eye Aspect Ratio (EAR) from 6 eye contour landmarks.
 * Open eyes typically produce ~0.26–0.36; closed/blinking eyes drop below ~0.21.
 */
function computeEyeAspectRatio(eye: Point2D[]): number {
  if (eye.length < 6) return 0.3;
  const vertical1 = ptDist(eye[1], eye[5]);
  const vertical2 = ptDist(eye[2], eye[4]);
  const horizontal = ptDist(eye[0], eye[3]);
  if (horizontal <= 1e-4) return 0.3;
  return (vertical1 + vertical2) / (2 * horizontal);
}

/**
 * Estimates horizontal head turn ratio in [0..1] using jaw endpoints (0, 16) and nose tip (30).
 * Centered face is ~0.50; turning left or right shifts away from 0.50.
 */
function computeYawRatio(positions: Point2D[]): number {
  if (positions.length < 31) return 0.5;
  const leftCheek = positions[0];
  const rightCheek = positions[16];
  const noseTip = positions[30];
  const span = rightCheek.x - leftCheek.x;
  if (Math.abs(span) < 1e-3) return 0.5;
  return Math.max(0, Math.min(1, (noseTip.x - leftCheek.x) / span));
}

export interface DetectedFaceFrame {
  status: 'NO_FACE' | 'MULTIPLE_FACES' | 'TOO_SMALL' | 'OK';
  faceCount: number;
  score: number;
  box: { x: number; y: number; width: number; height: number } | null;
  descriptor: number[] | null;
  ear: number | null;
  yawRatio: number | null;
}

export async function detectFaceWithDescriptor(
  video: HTMLVideoElement
): Promise<DetectedFaceFrame> {
  if (
    !video ||
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return {
      status: 'NO_FACE',
      faceCount: 0,
      score: 0,
      box: null,
      descriptor: null,
      ear: null,
      yawRatio: null,
    };
  }

  const faceapi = await loadFaceModels();
  const options = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.52,
  });

  const detections = await faceapi
    .detectAllFaces(video, options)
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  if (!detections || detections.length === 0) {
    return {
      status: 'NO_FACE',
      faceCount: 0,
      score: 0,
      box: null,
      descriptor: null,
      ear: null,
      yawRatio: null,
    };
  }

  if (detections.length > 1) {
    return {
      status: 'MULTIPLE_FACES',
      faceCount: detections.length,
      score: detections[0].detection.score,
      box: detections[0].detection.box,
      descriptor: null,
      ear: null,
      yawRatio: null,
    };
  }

  const single = detections[0];
  const box = single.detection.box;
  const minWidth = Math.max(70, video.videoWidth * 0.14);

  if (box.width < minWidth) {
    return {
      status: 'TOO_SMALL',
      faceCount: 1,
      score: single.detection.score,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      descriptor: null,
      ear: null,
      yawRatio: null,
    };
  }

  const leftEye = single.landmarks.getLeftEye();
  const rightEye = single.landmarks.getRightEye();
  const ear = (computeEyeAspectRatio(leftEye) + computeEyeAspectRatio(rightEye)) / 2;
  const yawRatio = computeYawRatio(single.landmarks.positions);

  return {
    status: 'OK',
    faceCount: 1,
    score: single.detection.score,
    box: { x: box.x, y: box.y, width: box.width, height: box.height },
    descriptor: Array.from(single.descriptor),
    ear,
    yawRatio,
  };
}

/**
 * Captures a compact mirrored JPEG data URL from the live webcam stream
 * for thumbnail preview / manager verification (typically 12–30 KB).
 */
export function captureCompressedFaceSnapshot(
  video: HTMLVideoElement,
  maxWidth = 320,
  quality = 0.72
): string | null {
  if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(1, Math.round(video.videoWidth * scale));
  const h = Math.max(1, Math.round(video.videoHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Mirror horizontally to match natural webcam preview
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.startsWith('data:image/jpeg;base64,') ? dataUrl : null;
}

export async function listVideoInputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}

export function playConfirmationTone(kind: 'success' | 'info' | 'error' = 'success') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === 'success'
        ? [587.33, 880] // D5 -> A5
        : kind === 'info'
          ? [523.25, 659.25] // C5 -> E5
          : [330, 261.63]; // E4 -> C4

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.18);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore audio playback errors if blocked by browser autoplay policy
  }
}
