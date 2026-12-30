export interface GeoAttendanceZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  isActive: boolean;
}

export interface GeoAttendanceConfig {
  enabled: boolean;
  requireHighAccuracy: boolean;
  maxAccuracyMeters: number;
  allowOutsideWithWarning: boolean;
  zones: GeoAttendanceZone[];
  updatedAt: string | null;
}

export const DEFAULT_GEO_ATTENDANCE_CONFIG: GeoAttendanceConfig = {
  enabled: true,
  requireHighAccuracy: true,
  maxAccuracyMeters: 250,
  allowOutsideWithWarning: false,
  zones: [],
  updatedAt: null,
};

export interface GeoEvaluationResult {
  allowed: boolean;
  withinZone: boolean;
  accuracyRejected: boolean;
  nearestZone: GeoAttendanceZone | null;
  distanceMeters: number | null;
  reason: string;
}

export function isValidLatitude(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= -90 && val <= 90;
}

export function isValidLongitude(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= -180 && val <= 180;
}

export function clampRadiusMeters(val: unknown, fallback = 150): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(20, Math.min(5000, n));
}

export function clampMaxAccuracyMeters(val: unknown, fallback = 250): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(30, Math.min(2000, n));
}

/**
 * Computes exact surface distance between two WGS84 coordinates in meters using the Haversine formula.
 */
export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(R * c);
}

export function sanitizeGeoAttendanceConfig(raw: unknown): GeoAttendanceConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_GEO_ATTENDANCE_CONFIG, zones: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawZones = Array.isArray(obj.zones) ? obj.zones : [];
  const zones: GeoAttendanceZone[] = [];

  for (let i = 0; i < Math.min(rawZones.length, 10); i += 1) {
    const z = rawZones[i];
    if (!z || typeof z !== 'object' || Array.isArray(z)) continue;
    const rec = z as Record<string, unknown>;
    const lat = Number(rec.lat);
    const lng = Number(rec.lng);
    if (!isValidLatitude(lat) || !isValidLongitude(lng)) continue;
    const name =
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim().slice(0, 80)
        : `موقع العمل ${i + 1}`;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 64)
        : `zone-${i + 1}`;
    zones.push({
      id,
      name,
      lat: Number(lat.toFixed(7)),
      lng: Number(lng.toFixed(7)),
      radiusMeters: clampRadiusMeters(rec.radiusMeters, 150),
      isActive: typeof rec.isActive === 'boolean' ? rec.isActive : true,
    });
  }

  return {
    enabled:
      typeof obj.enabled === 'boolean'
        ? obj.enabled
        : DEFAULT_GEO_ATTENDANCE_CONFIG.enabled,
    requireHighAccuracy:
      typeof obj.requireHighAccuracy === 'boolean'
        ? obj.requireHighAccuracy
        : DEFAULT_GEO_ATTENDANCE_CONFIG.requireHighAccuracy,
    maxAccuracyMeters: clampMaxAccuracyMeters(
      obj.maxAccuracyMeters,
      DEFAULT_GEO_ATTENDANCE_CONFIG.maxAccuracyMeters
    ),
    allowOutsideWithWarning:
      typeof obj.allowOutsideWithWarning === 'boolean'
        ? obj.allowOutsideWithWarning
        : DEFAULT_GEO_ATTENDANCE_CONFIG.allowOutsideWithWarning,
    zones,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
  };
}

export function evaluateLocationAgainstZones(
  lat: number,
  lng: number,
  accuracyMeters: number | null,
  config: GeoAttendanceConfig
): GeoEvaluationResult {
  if (!config.enabled) {
    return {
      allowed: false,
      withinZone: false,
      accuracyRejected: false,
      nearestZone: null,
      distanceMeters: null,
      reason: 'تسجيل الحضور بالموقع الجغرافي معطّل حالياً من إعدادات الموارد البشرية',
    };
  }

  const activeZones = config.zones.filter((z) => z.isActive);
  if (activeZones.length === 0) {
    return {
      allowed: false,
      withinZone: false,
      accuracyRejected: false,
      nearestZone: null,
      distanceMeters: null,
      reason:
        'لم يتم تحديد موقع المركز الطبي بعد — يرجى من الإدارة تحديد إحداثيات المركز ونطاق الحضور أولاً',
    };
  }

  if (
    config.requireHighAccuracy &&
    typeof accuracyMeters === 'number' &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters > config.maxAccuracyMeters
  ) {
    return {
      allowed: false,
      withinZone: false,
      accuracyRejected: true,
      nearestZone: null,
      distanceMeters: null,
      reason: `دقة تحديد الموقع ضعيفة حالياً (±${Math.round(accuracyMeters)} متر، الحد الأقصى المسموح ${config.maxAccuracyMeters} متر). يرجى تفعيل GPS عالي الدقة والمحاولة مجدداً.`,
    };
  }

  let nearestZone: GeoAttendanceZone | null = null;
  let minDistance = Infinity;
  let matchedZone: GeoAttendanceZone | null = null;
  let matchedDistance = Infinity;

  for (const zone of activeZones) {
    const dist = haversineDistanceMeters({ lat, lng }, { lat: zone.lat, lng: zone.lng });
    if (dist < minDistance) {
      minDistance = dist;
      nearestZone = zone;
    }
    if (dist <= zone.radiusMeters && dist < matchedDistance) {
      matchedDistance = dist;
      matchedZone = zone;
    }
  }

  if (matchedZone) {
    return {
      allowed: true,
      withinZone: true,
      accuracyRejected: false,
      nearestZone: matchedZone,
      distanceMeters: matchedDistance,
      reason: `أنت داخل نطاق "${matchedZone.name}" (على بُعد ${matchedDistance} متر من المركز)`,
    };
  }

  const refZone = nearestZone!;
  const outsideMsg = `أنت خارج النطاق المسموح لموقع "${refZone.name}" — المسافة الحالية ${minDistance} متر (النطاق المسموح ${refZone.radiusMeters} متر)`;

  if (config.allowOutsideWithWarning) {
    return {
      allowed: true,
      withinZone: false,
      accuracyRejected: false,
      nearestZone: refZone,
      distanceMeters: minDistance,
      reason: `${outsideMsg} (سيتم التسجيل مع تنبيه خارج النطاق)`,
    };
  }

  return {
    allowed: false,
    withinZone: false,
    accuracyRejected: false,
    nearestZone: refZone,
    distanceMeters: minDistance,
    reason: outsideMsg,
  };
}
