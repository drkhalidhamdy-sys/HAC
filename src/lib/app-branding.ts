import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { centerSettings } from '@/db/schema.ts';
import {
  DEFAULT_CENTER_PROFILE,
  extractUnifiedSettings,
  isSafeLogoUrl,
} from '@/lib/center-settings';

export interface ServerAppBranding {
  centerName: string;
  logoUrl: string;
  appIcon192: string;
  appIcon512: string;
  hasCustomLogo: boolean;
  iconVersion: string;
  icon192Path: string;
  icon512Path: string;
  appleTouchIconPath: string;
  faviconPath: string;
}

const DEFAULT_APP_LOGO_PATH = '/app-logo.png';
const STATIC_ICON_VERSION = '3';

export async function getServerAppBranding(): Promise<ServerAppBranding> {
  try {
    const [row] = await db
      .select({
        centerName: centerSettings.centerName,
        logoUrl: centerSettings.logoUrl,
        printTemplates: centerSettings.printTemplates,
        updatedAt: centerSettings.updatedAt,
      })
      .from(centerSettings)
      .where(eq(centerSettings.id, 'default'))
      .limit(1);

    const unified = extractUnifiedSettings(row);
    const centerName =
      unified.profile.centerName.trim() || DEFAULT_CENTER_PROFILE.centerName;

    const rawAppLogo = unified.profile.appLogoUrl.trim();
    const rawCenterLogo = unified.profile.logoUrl.trim();
    const customLogo =
      (rawAppLogo && isSafeLogoUrl(rawAppLogo) ? rawAppLogo : '') ||
      (rawCenterLogo && isSafeLogoUrl(rawCenterLogo) ? rawCenterLogo : '');

    const appIcon192 =
      unified.profile.appIcon192 && isSafeLogoUrl(unified.profile.appIcon192)
        ? unified.profile.appIcon192
        : '';
    const appIcon512 =
      unified.profile.appIcon512 && isSafeLogoUrl(unified.profile.appIcon512)
        ? unified.profile.appIcon512
        : '';

    const isUploadedOverride = Boolean(
      appIcon192 ||
        appIcon512 ||
        (customLogo && customLogo !== DEFAULT_APP_LOGO_PATH)
    );
    const effectiveLogo = customLogo || DEFAULT_APP_LOGO_PATH;
    const ts = row?.updatedAt ? new Date(row.updatedAt).getTime() : 1;
    const iconVersion = Number.isFinite(ts) ? String(ts) : STATIC_ICON_VERSION;

    return {
      centerName,
      logoUrl: effectiveLogo,
      appIcon192,
      appIcon512,
      hasCustomLogo: isUploadedOverride,
      iconVersion,
      icon192Path: isUploadedOverride
        ? `/api/app-icon?size=192&v=${iconVersion}`
        : `/pwa-192x192.png?v=${STATIC_ICON_VERSION}`,
      icon512Path: isUploadedOverride
        ? `/api/app-icon?size=512&v=${iconVersion}`
        : `/pwa-512x512.png?v=${STATIC_ICON_VERSION}`,
      appleTouchIconPath: isUploadedOverride
        ? `/api/app-icon?size=180&v=${iconVersion}`
        : `/apple-touch-icon.png?v=${STATIC_ICON_VERSION}`,
      faviconPath: isUploadedOverride
        ? `/api/app-icon?size=192&v=${iconVersion}`
        : `/pwa-192x192.png?v=${STATIC_ICON_VERSION}`,
    };
  } catch {
    return {
      centerName: DEFAULT_CENTER_PROFILE.centerName,
      logoUrl: DEFAULT_APP_LOGO_PATH,
      appIcon192: '',
      appIcon512: '',
      hasCustomLogo: false,
      iconVersion: STATIC_ICON_VERSION,
      icon192Path: `/pwa-192x192.png?v=${STATIC_ICON_VERSION}`,
      icon512Path: `/pwa-512x512.png?v=${STATIC_ICON_VERSION}`,
      appleTouchIconPath: `/apple-touch-icon.png?v=${STATIC_ICON_VERSION}`,
      faviconPath: `/pwa-192x192.png?v=${STATIC_ICON_VERSION}`,
    };
  }
}
