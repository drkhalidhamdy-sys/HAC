export const FACE_DESCRIPTOR_LENGTH = 128;
export const FACE_MATCH_THRESHOLD = 0.50;
export const FACE_AMBIGUITY_MARGIN = 0.04;
export const MAX_FACE_SAMPLES = 5;
export const MAX_FACE_IMAGE_DATA_URL_LENGTH = 95_000;

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeFaceImageDataUrl(
  input: unknown,
  maxLength = MAX_FACE_IMAGE_DATA_URL_LENGTH
): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  if (!SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return null;
  return trimmed;
}

export function validateDescriptor(input: unknown): number[] | null {
  if (!Array.isArray(input) || input.length !== FACE_DESCRIPTOR_LENGTH) {
    return null;
  }
  const out: number[] = new Array(FACE_DESCRIPTOR_LENGTH);
  for (let i = 0; i < FACE_DESCRIPTOR_LENGTH; i++) {
    const v = Number(input[i]);
    if (!Number.isFinite(v) || Math.abs(v) > 10) {
      return null;
    }
    // Round to 6 decimals to keep JSONB compact without losing matching precision
    out[i] = Math.round(v * 1e6) / 1e6;
  }
  return out;
}

export function validateDescriptorList(input: unknown): number[][] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_FACE_SAMPLES) {
    return null;
  }
  const valid: number[][] = [];
  for (const item of input) {
    const parsed = validateDescriptor(item);
    if (!parsed) return null;
    valid.push(parsed);
  }
  return valid;
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function distanceToConfidencePercent(distance: number): number {
  if (!Number.isFinite(distance) || distance < 0) return 0;
  const score = (1 - distance / 0.85) * 100;
  return Math.round(Math.max(0, Math.min(100, score)));
}

export interface FaceTemplateCandidate {
  employeeId: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  role: string | null;
  biometricId: string | null;
  descriptors: number[][];
}

export interface FaceMatchResult {
  matched: boolean;
  ambiguous: boolean;
  best: {
    candidate: FaceTemplateCandidate;
    distance: number;
    confidence: number;
  } | null;
  runnerUpDistance: number | null;
}

export function matchDescriptorAgainstTemplates(
  probe: number[],
  candidates: FaceTemplateCandidate[],
  threshold = FACE_MATCH_THRESHOLD
): FaceMatchResult {
  let best: FaceMatchResult['best'] = null;
  let runnerUpDistance: number | null = null;

  for (const candidate of candidates) {
    if (!Array.isArray(candidate.descriptors) || candidate.descriptors.length === 0) {
      continue;
    }

    let minDist = Infinity;
    for (const stored of candidate.descriptors) {
      if (!Array.isArray(stored) || stored.length !== FACE_DESCRIPTOR_LENGTH) continue;
      const dist = euclideanDistance(probe, stored);
      if (dist < minDist) {
        minDist = dist;
      }
    }

    if (!Number.isFinite(minDist)) continue;

    if (!best || minDist < best.distance) {
      if (best) {
        runnerUpDistance = best.distance;
      }
      best = {
        candidate,
        distance: Math.round(minDist * 10000) / 10000,
        confidence: distanceToConfidencePercent(minDist),
      };
    } else if (runnerUpDistance === null || minDist < runnerUpDistance) {
      runnerUpDistance = Math.round(minDist * 10000) / 10000;
    }
  }

  if (!best || best.distance > threshold) {
    return { matched: false, ambiguous: false, best, runnerUpDistance };
  }

  const ambiguous =
    runnerUpDistance !== null &&
    runnerUpDistance <= threshold + 0.05 &&
    runnerUpDistance - best.distance < FACE_AMBIGUITY_MARGIN;

  return {
    matched: !ambiguous,
    ambiguous,
    best,
    runnerUpDistance,
  };
}
