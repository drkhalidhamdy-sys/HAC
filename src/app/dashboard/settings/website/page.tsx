import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { extractUnifiedSettings } from '@/lib/center-settings';
import WebsiteSettingsClient from './WebsiteSettingsClient';

export const dynamic = 'force-dynamic';

export default async function WebsiteSettingsPage() {
  let row = null;
  try {
    const rows = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    row = rows[0] ?? null;
  } catch (error) {
    console.error('WebsiteSettingsPage load error:', error);
  }

  const unified = extractUnifiedSettings(row);
  return (
    <WebsiteSettingsClient
      initialWebsite={unified.website}
      profile={unified.profile}
      updatedAt={unified.updatedAt}
    />
  );
}
