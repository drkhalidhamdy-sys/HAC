import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { asRecord, DEFAULT_CENTER_PROFILE } from '@/lib/center-settings';
import {
  sanitizeGeoAttendanceConfig,
  type GeoAttendanceConfig,
} from '@/lib/geofence-attendance';

export function getGoogleMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    ''
  );
}

export async function getGeoAttendanceConfig(): Promise<GeoAttendanceConfig> {
  try {
    const [row] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const bag = asRecord(row?.printTemplates);
    return sanitizeGeoAttendanceConfig(bag.geoAttendanceConfig);
  } catch {
    return sanitizeGeoAttendanceConfig(null);
  }
}

export async function saveGeoAttendanceConfig(
  input: GeoAttendanceConfig
): Promise<GeoAttendanceConfig> {
  const sanitized = sanitizeGeoAttendanceConfig({
    ...input,
    updatedAt: new Date().toISOString(),
  });

  const [existing] = await db
    .select({
      id: centerSettings.id,
      printTemplates: centerSettings.printTemplates,
    })
    .from(centerSettings)
    .where(eq(centerSettings.id, 'default'))
    .limit(1);

  const currentBag = asRecord(existing?.printTemplates);
  const nextBag = {
    ...currentBag,
    geoAttendanceConfig: sanitized,
  };

  if (existing) {
    await db
      .update(centerSettings)
      .set({
        printTemplates: nextBag,
        updatedAt: new Date(),
      })
      .where(eq(centerSettings.id, 'default'));
  } else {
    await db.insert(centerSettings).values({
      id: 'default',
      centerName: DEFAULT_CENTER_PROFILE.centerName,
      printTemplates: nextBag,
      updatedAt: new Date(),
    });
  }

  return sanitized;
}
