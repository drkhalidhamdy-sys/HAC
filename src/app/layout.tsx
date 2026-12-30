import type { Metadata, Viewport } from "next";
import {
  Inter,
  Noto_Sans_Arabic,
  Noto_Sans,
  Cairo,
  Tajawal,
  Almarai,
  IBM_Plex_Sans_Arabic,
  Readex_Pro,
  Montserrat,
  JetBrains_Mono,
} from "next/font/google";
import AppearanceProvider from "@/components/AppearanceProvider";
import PWABootstrap from "@/components/PWABootstrap";
import GoogleMapsQuotaGuard from "@/components/GoogleMapsQuotaGuard";
import { resolveServerThemeColors } from "@/lib/default-appearance";
import { getServerAppBranding } from "@/lib/app-branding";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-noto-arabic",
  display: "swap",
});

const notoSans = Noto_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-noto-sans",
  display: "swap",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-cairo",
  display: "swap",
  preload: false,
});

const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700", "800"],
  variable: "--font-tajawal",
  display: "swap",
  preload: false,
});

const almarai = Almarai({
  subsets: ["arabic"],
  weight: ["400", "700", "800"],
  variable: "--font-almarai",
  display: "swap",
  preload: false,
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-arabic",
  display: "swap",
  preload: false,
});

const readexPro = Readex_Pro({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-readex",
  display: "swap",
  preload: false,
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: false,
});

export async function generateViewport(): Promise<Viewport> {
  const { themeColor } = await resolveServerThemeColors();
  return {
    themeColor,
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getServerAppBranding();

  return {
    title: `${branding.centerName} — ERP`,
    description: "نظام متكامل لإدارة العيادات والمراكز الطبية",
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: branding.centerName.slice(0, 24),
    },
    formatDetection: {
      telephone: false,
    },
    icons: {
      icon: [
        { url: branding.icon192Path, sizes: "192x192", type: "image/png" },
        { url: branding.icon512Path, sizes: "512x512", type: "image/png" },
        ...(branding.hasCustomLogo
          ? []
          : [{ url: "/favicon.ico?v=3", sizes: "any" }]),
      ],
      apple: [
        {
          url: branding.appleTouchIconPath,
          sizes: "180x180",
          type: "image/png",
        },
      ],
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${inter.variable} ${notoSansArabic.variable} ${notoSans.variable} ${cairo.variable} ${tajawal.variable} ${almarai.variable} ${ibmPlexArabic.variable} ${readexPro.variable} ${montserrat.variable} ${jetbrainsMono.variable}`}
    >
      <body suppressHydrationWarning className="bg-slate-50 text-slate-900 antialiased">
        <GoogleMapsQuotaGuard />
        {children}
        <AppearanceProvider />
        <PWABootstrap />
      </body>
    </html>
  );
}

