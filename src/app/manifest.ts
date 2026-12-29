import type { MetadataRoute } from 'next';
import { resolveServerThemeColors } from '@/lib/default-appearance';
import { getServerAppBranding } from '@/lib/app-branding';

export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [{ themeColor, backgroundColor }, branding] = await Promise.all([
    resolveServerThemeColors(),
    getServerAppBranding(),
  ]);

  const icon192 = branding.icon192Path;
  const icon512 = branding.icon512Path;
  const maskable512 = branding.hasCustomLogo
    ? branding.icon512Path
    : '/pwa-maskable-512x512.png?v=3';

  return {
    id: '/',
    name: branding.centerName,
    short_name: branding.centerName.slice(0, 24),
    description: 'النظام المتكامل لإدارة المركز الطبي — المواعيد، المرضى، الفواتير، الموظفين، والحسابات',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    dir: 'rtl',
    lang: 'ar',
    theme_color: themeColor,
    background_color: backgroundColor,
    categories: ['medical', 'business', 'productivity'],
    icons: [
      {
        src: icon192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: icon512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: maskable512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'حجز المواعيد',
        short_name: 'المواعيد',
        url: '/dashboard/appointments/booking',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'سجل المرضى',
        short_name: 'المرضى',
        url: '/dashboard/patients/list',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'الفواتير والحسابات',
        short_name: 'الحسابات',
        url: '/dashboard/invoices/list',
        icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
