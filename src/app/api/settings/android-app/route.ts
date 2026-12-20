import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { canAccessModule } from '@/lib/permissions';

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

export async function GET(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'settings')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية الوصول لإعدادات تطبيق الأندرويد' },
      { status: 403 }
    );
  }

  try {
    const [row] = await db
      .select({
        centerName: centerSettings.centerName,
        printTemplates: centerSettings.printTemplates,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const templates =
      row?.printTemplates &&
      typeof row.printTemplates === 'object' &&
      !Array.isArray(row.printTemplates)
        ? (row.printTemplates as Record<string, unknown>)
        : {};

    const cfg =
      templates.androidPlayStore &&
      typeof templates.androidPlayStore === 'object' &&
      !Array.isArray(templates.androidPlayStore)
        ? (templates.androidPlayStore as Record<string, unknown>)
        : {};

    const packageName =
      typeof cfg.packageName === 'string' && cfg.packageName.trim()
        ? cfg.packageName.trim()
        : (process.env.ANDROID_PACKAGE_NAME || '').trim();

    const sha256CertFingerprints = parseFingerprints(
      cfg.sha256CertFingerprints ?? process.env.ANDROID_SHA256_CERT_FINGERPRINTS
    );

    return NextResponse.json({
      centerName: row?.centerName || 'المركز الطبي المتكامل ERP',
      packageName,
      sha256CertFingerprints,
      isVerifiedConfigured:
        PACKAGE_RE.test(packageName) && sha256CertFingerprints.length > 0,
    });
  } catch (error) {
    console.error('GET /api/settings/android-app error:', error);
    return NextResponse.json(
      { error: 'تعذر تحميل إعدادات تطبيق الأندرويد' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const auth = await requireApiAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  if (!canAccessModule(auth.dbUser.role, auth.dbUser.permissions, 'settings')) {
    return NextResponse.json(
      { error: 'ليس لديك صلاحية تعديل إعدادات تطبيق الأندرويد' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const packageName = String(body?.packageName || '').trim();
    const rawFingerprints = body?.sha256CertFingerprints ?? '';

    if (packageName && !PACKAGE_RE.test(packageName)) {
      return NextResponse.json(
        {
          error:
            'صيغة معرف الحزمة (Package Name) غير صحيحة. مثال صحيح: com.clinic.medicalerp',
        },
        { status: 400 }
      );
    }

    const rawLines = Array.isArray(rawFingerprints)
      ? rawFingerprints
      : String(rawFingerprints)
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);

    for (const line of rawLines) {
      if (!SHA256_RE.test(String(line).trim())) {
        return NextResponse.json(
          {
            error:
              'بصمة الشهادة (SHA-256) غير صالحة. يجب أن تكون 32 ثنائي hex مفصولة بـ (:) مثل AA:BB:CC:...',
          },
          { status: 400 }
        );
      }
    }

    const sha256CertFingerprints = parseFingerprints(rawLines);

    const [existing] = await db
      .select()
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const prevTemplates =
      existing?.printTemplates &&
      typeof existing.printTemplates === 'object' &&
      !Array.isArray(existing.printTemplates)
        ? (existing.printTemplates as Record<string, unknown>)
        : {};

    const nextTemplates = {
      ...prevTemplates,
      androidPlayStore: {
        packageName,
        sha256CertFingerprints,
        updatedAt: new Date().toISOString(),
      },
    };

    if (existing) {
      await db
        .update(centerSettings)
        .set({
          printTemplates: nextTemplates,
          updatedAt: new Date(),
        })
        .where(eq(centerSettings.id, 'default'));
    } else {
      await db.insert(centerSettings).values({
        id: 'default',
        centerName: 'المركز الطبي المتكامل ERP',
        printTemplates: nextTemplates,
      });
    }

    return NextResponse.json({
      success: true,
      packageName,
      sha256CertFingerprints,
      isVerifiedConfigured:
        PACKAGE_RE.test(packageName) && sha256CertFingerprints.length > 0,
    });
  } catch (error) {
    console.error('PUT /api/settings/android-app error:', error);
    return NextResponse.json(
      { error: 'تعذر حفظ إعدادات تطبيق الأندرويد' },
      { status: 500 }
    );
  }
}
