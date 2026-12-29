import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getServerAppBranding } from '@/lib/app-branding';
import { isSafeLogoUrl } from '@/lib/center-settings';

export const dynamic = 'force-dynamic';

const ALLOWED_DATA_IMAGE_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i;

function decodeDataUrlImage(dataUrl: string): {
  bytes: Buffer;
  contentType: string;
} | null {
  const match = ALLOWED_DATA_IMAGE_RE.exec(dataUrl.trim());
  if (!match) return null;
  let contentType = match[1].toLowerCase();
  if (contentType === 'image/jpg') contentType = 'image/jpeg';
  try {
    const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024) return null;
    return { bytes, contentType };
  } catch {
    return null;
  }
}

async function serveFallbackPublicIcon(size: string) {
  const filename =
    size === '512'
      ? 'pwa-512x512.png'
      : size === '180'
        ? 'apple-touch-icon.png'
        : 'pwa-192x192.png';
  const filePath = path.join(process.cwd(), 'public', filename);
  const bytes = await readFile(filePath);
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=300, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const size = (url.searchParams.get('size') || '192').trim();
    const branding = await getServerAppBranding();

    // Prefer generated square PNG icons for PWA/favicon compatibility, then fall back to raw logoUrl
    const candidates: string[] = [];
    if (size === '512') {
      if (branding.appIcon512) candidates.push(branding.appIcon512);
      if (branding.appIcon192) candidates.push(branding.appIcon192);
      if (branding.logoUrl) candidates.push(branding.logoUrl);
    } else {
      if (branding.appIcon192) candidates.push(branding.appIcon192);
      if (branding.appIcon512) candidates.push(branding.appIcon512);
      if (branding.logoUrl) candidates.push(branding.logoUrl);
    }

    for (const candidate of candidates) {
      if (candidate.startsWith('data:image/')) {
        const decoded = decodeDataUrlImage(candidate);
        if (decoded) {
          const headers: Record<string, string> = {
            'Content-Type': decoded.contentType,
            'Cache-Control': 'public, max-age=300, must-revalidate',
            'X-Content-Type-Options': 'nosniff',
          };
          if (decoded.contentType === 'image/svg+xml') {
            headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
          }
          return new NextResponse(new Uint8Array(decoded.bytes), {
            status: 200,
            headers,
          });
        }
      } else if (
        (candidate.startsWith('https://') || candidate.startsWith('http://')) &&
        isSafeLogoUrl(candidate)
      ) {
        return NextResponse.redirect(candidate, { status: 302 });
      }
    }

    return await serveFallbackPublicIcon(size);
  } catch (error) {
    console.error('GET /api/app-icon error:', error);
    try {
      return await serveFallbackPublicIcon('192');
    } catch {
      return NextResponse.json({ error: 'Icon unavailable' }, { status: 404 });
    }
  }
}
