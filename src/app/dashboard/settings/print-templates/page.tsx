import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { extractUnifiedSettings } from '@/lib/center-settings';
import PrintTemplatesClient from './PrintTemplatesClient';

export const dynamic = 'force-dynamic';

export default async function PrintTemplatesPage() {
  let row = null;
  try {
    const rows = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    row = rows[0] ?? null;
  } catch (error) {
    console.error('PrintTemplatesPage load error:', error);
  }

  const unified = extractUnifiedSettings(row);
  return (
    <PrintTemplatesClient
      initialTemplates={unified.printTemplates}
      profile={unified.profile}
      numbering={unified.numbering}
      updatedAt={unified.updatedAt}
    />
  );
}
