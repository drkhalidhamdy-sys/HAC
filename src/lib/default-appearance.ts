import { and, eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings, users } from '@/db/schema.ts';
import { DEFAULT_CENTER_PROFILE } from '@/lib/center-settings';
import {
  type AppearancePreferences,
  DEFAULT_APPEARANCE,
  resolveBackgroundPreset,
  resolveColorTokens,
  sanitizeAppearance,
} from '@/lib/appearance';

export interface CenterDefaultAppearanceState {
  appearance: AppearancePreferences;
  isCustomized: boolean;
  updatedAt: string | null;
}

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

async function readSettingsBag(): Promise<{
  exists: boolean;
  bag: Record<string, unknown>;
}> {
  const [row] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  return {
    exists: Boolean(row),
    bag: asRecord(row?.printTemplates),
  };
}

async function writeSettingsBag(
  exists: boolean,
  nextBag: Record<string, unknown>
): Promise<void> {
  const now = new Date();
  if (exists) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextBag,
        updatedAt: now,
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: DEFAULT_CENTER_PROFILE.centerName,
      printTemplates: nextBag,
      updatedAt: now,
    });
  }
}

export async function getCenterDefaultAppearanceState(): Promise<CenterDefaultAppearanceState> {
  const { bag } = await readSettingsBag();
  const stored = bag.defaultAppearance;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return {
      appearance: { ...DEFAULT_APPEARANCE },
      isCustomized: false,
      updatedAt: null,
    };
  }

  const obj = stored as Record<string, unknown>;
  const rawAppearance =
    obj.appearance && typeof obj.appearance === 'object' ? obj.appearance : obj;
  const sanitized = sanitizeAppearance(rawAppearance);
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim() : null;

  return {
    appearance: sanitized,
    isCustomized: JSON.stringify(sanitized) !== JSON.stringify(DEFAULT_APPEARANCE),
    updatedAt,
  };
}

export async function saveCenterDefaultAppearance(
  rawAppearance: unknown
): Promise<CenterDefaultAppearanceState> {
  const sanitized = sanitizeAppearance(rawAppearance);
  const updatedAt = new Date().toISOString();
  const { exists, bag } = await readSettingsBag();

  const nextBag: Record<string, unknown> = {
    ...bag,
    defaultAppearance: {
      appearance: sanitized,
      updatedAt,
    },
  };

  await writeSettingsBag(exists, nextBag);
  return {
    appearance: sanitized,
    isCustomized: JSON.stringify(sanitized) !== JSON.stringify(DEFAULT_APPEARANCE),
    updatedAt,
  };
}

export async function resetCenterDefaultAppearance(): Promise<CenterDefaultAppearanceState> {
  const { exists, bag } = await readSettingsBag();
  const nextBag: Record<string, unknown> = { ...bag };
  delete nextBag.defaultAppearance;
  await writeSettingsBag(exists, nextBag);

  return {
    appearance: { ...DEFAULT_APPEARANCE },
    isCustomized: false,
    updatedAt: null,
  };
}

export async function resolveServerThemeColors(): Promise<{
  themeColor: string;
  backgroundColor: string;
}> {
  try {
    const centerState = await getCenterDefaultAppearanceState();
    let effectiveAppearance = centerState.appearance;

    // If center-wide default was not explicitly customized, inherit active SUPER_ADMIN theme if set
    if (!centerState.isCustomized) {
      const [adminRow] = await db
        .select({ dashboardWidgets: users.dashboardWidgets })
        .from(users)
        .where(and(eq(users.role, 'SUPER_ADMIN'), eq(users.isActive, true)))
        .limit(1);

      const widgets = asRecord(adminRow?.dashboardWidgets);
      if (
        widgets.appearance &&
        typeof widgets.appearance === 'object' &&
        !Array.isArray(widgets.appearance)
      ) {
        effectiveAppearance = sanitizeAppearance(widgets.appearance);
      }
    }

    const colors = resolveColorTokens(effectiveAppearance);
    const bgPreset = resolveBackgroundPreset(effectiveAppearance);
    return {
      themeColor: colors.primary,
      backgroundColor: bgPreset.bg,
    };
  } catch {
    const colors = resolveColorTokens(DEFAULT_APPEARANCE);
    const bgPreset = resolveBackgroundPreset(DEFAULT_APPEARANCE);
    return {
      themeColor: colors.primary,
      backgroundColor: bgPreset.bg,
    };
  }
}
