import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { extractUnifiedSettings } from '@/lib/center-settings';
import NumberingTaxClient from './NumberingTaxClient';

export const dynamic = 'force-dynamic';

export default async function NumberingTaxPage() {
  let row = null;
  try {
    const rows = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);
    row = rows[0] ?? null;
  } catch (error) {
    console.error('NumberingTaxPage load error:', error);
  }

  const unified = extractUnifiedSettings(row);
  return (
    <NumberingTaxClient
      initialNumbering={unified.numbering}
      updatedAt={unified.updatedAt}
    />
  );
}
