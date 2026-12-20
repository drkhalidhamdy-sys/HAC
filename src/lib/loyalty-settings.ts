export interface LoyaltySettings {
  enabled: boolean;
  egpPerPoint: number;
  pointValueEgp: number;
  minRedeemPoints: number;
  maxDiscountPercent: number;
  welcomeBonusPoints: number;
  referralBonusPoints: number;
  expiryDays: number;
  goldThreshold: number;
  platinumThreshold: number;
  updatedAt?: string;
}

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  enabled: true,
  egpPerPoint: 10,
  pointValueEgp: 1,
  minRedeemPoints: 50,
  maxDiscountPercent: 50,
  welcomeBonusPoints: 0,
  referralBonusPoints: 50,
  expiryDays: 365,
  goldThreshold: 200,
  platinumThreshold: 500,
};

function toPositiveNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function toInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeLoyaltySettings(raw: unknown): LoyaltySettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_LOYALTY_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;

  const goldThreshold = toInt(
    obj.goldThreshold,
    DEFAULT_LOYALTY_SETTINGS.goldThreshold,
    10,
    100000
  );
  const rawPlatinum = toInt(
    obj.platinumThreshold,
    DEFAULT_LOYALTY_SETTINGS.platinumThreshold,
    20,
    500000
  );
  const platinumThreshold =
    rawPlatinum > goldThreshold ? rawPlatinum : goldThreshold + 100;

  return {
    enabled:
      typeof obj.enabled === 'boolean'
        ? obj.enabled
        : DEFAULT_LOYALTY_SETTINGS.enabled,
    egpPerPoint: Number(
      toPositiveNumber(
        obj.egpPerPoint,
        DEFAULT_LOYALTY_SETTINGS.egpPerPoint,
        1,
        10000
      ).toFixed(2)
    ),
    pointValueEgp: Number(
      toPositiveNumber(
        obj.pointValueEgp,
        DEFAULT_LOYALTY_SETTINGS.pointValueEgp,
        0.05,
        1000
      ).toFixed(2)
    ),
    minRedeemPoints: toInt(
      obj.minRedeemPoints,
      DEFAULT_LOYALTY_SETTINGS.minRedeemPoints,
      1,
      100000
    ),
    maxDiscountPercent: toInt(
      obj.maxDiscountPercent,
      DEFAULT_LOYALTY_SETTINGS.maxDiscountPercent,
      1,
      100
    ),
    welcomeBonusPoints: toInt(
      obj.welcomeBonusPoints,
      DEFAULT_LOYALTY_SETTINGS.welcomeBonusPoints,
      0,
      50000
    ),
    referralBonusPoints: toInt(
      obj.referralBonusPoints,
      DEFAULT_LOYALTY_SETTINGS.referralBonusPoints,
      0,
      50000
    ),
    expiryDays: toInt(
      obj.expiryDays,
      DEFAULT_LOYALTY_SETTINGS.expiryDays,
      0,
      3650
    ),
    goldThreshold,
    platinumThreshold,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function extractLoyaltySettingsFromTemplates(
  printTemplates: unknown
): LoyaltySettings {
  if (
    !printTemplates ||
    typeof printTemplates !== 'object' ||
    Array.isArray(printTemplates)
  ) {
    return { ...DEFAULT_LOYALTY_SETTINGS };
  }
  const templates = printTemplates as Record<string, unknown>;
  return sanitizeLoyaltySettings(templates.loyaltySettings);
}

export function computeAutoPoints(
  paidSum: number,
  settings: LoyaltySettings
): number {
  if (!settings.enabled || !Number.isFinite(paidSum) || paidSum <= 0) {
    return 0;
  }
  const rate = settings.egpPerPoint > 0 ? settings.egpPerPoint : 10;
  return Math.floor(paidSum / rate);
}

export function computeLoyaltyTier(
  netPoints: number,
  settings: LoyaltySettings
): 'PLATINUM' | 'GOLD' | 'SILVER' {
  if (netPoints >= settings.platinumThreshold) return 'PLATINUM';
  if (netPoints >= settings.goldThreshold) return 'GOLD';
  return 'SILVER';
}

export function calculateRedeemValueEgp(
  points: number,
  settings: LoyaltySettings
): number {
  if (!Number.isFinite(points) || points <= 0) return 0;
  return Number((points * settings.pointValueEgp).toFixed(2));
}
