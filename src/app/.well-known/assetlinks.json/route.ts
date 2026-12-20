import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';

export const dynamic = 'force-dynamic';

const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const SHA256_RE = /^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$/;

function parseFingerprints(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\n,;]+/)
      : [];
  const clean: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const norm = item.trim().toUpperCase();
    if (SHA256_RE.test(norm) && !clean.includes(norm)) {
      clean.push(norm);
    }
  }
  return clean;
}

export async function GET() {
  let packageName = (process.env.ANDROID_PACKAGE_NAME || '').trim();
  let fingerprints = parseFingerprints(
    process.env.ANDROID_SHA256_CERT_FINGERPRINTS || ''
  );

  try {
    const [row] = await db
      .select({ printTemplates: centerSettings.printTemplates })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === 'object' &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    const androidCfg =
      templates.androidPlayStore &&
      typeof templates.androidPlayStore === 'object' &&
      !Array.isArray(templates.androidPlayStore)
        ? (templates.androidPlayStore as Record<string, unknown>)
        : null;

    if (androidCfg) {
      const dbPkg =
        typeof androidCfg.packageName === 'string'
          ? androidCfg.packageName.trim()
          : '';
      const dbFps = parseFingerprints(androidCfg.sha256CertFingerprints);
      if (PACKAGE_RE.test(dbPkg)) packageName = dbPkg;
      if (dbFps.length > 0) fingerprints = dbFps;
    }
  } catch (error) {
    console.error('GET /.well-known/assetlinks.json error:', error);
  }

  const statements =
    PACKAGE_RE.test(packageName) && fingerprints.length > 0
      ? [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: packageName,
              sha256_cert_fingerprints: fingerprints,
            },
          },
        ]
      : [];

  return NextResponse.json(statements, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
