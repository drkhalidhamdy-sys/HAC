import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'المركز الطبي المتكامل ERP',
    short_name: 'المركز الطبي',
    description: 'النظام المتكامل لإدارة المركز الطبي — المواعيد، المرضى، الفواتير، الموظفين، والحسابات',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait-primary',
    dir: 'rtl',
    lang: 'ar',
    theme_color: '#0284c7',
    background_color: '#f8fafc',
    categories: ['medical', 'business', 'productivity'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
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
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'سجل المرضى',
        short_name: 'المرضى',
        url: '/dashboard/patients/list',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'الفواتير والحسابات',
        short_name: 'الحسابات',
        url: '/dashboard/invoices/list',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
