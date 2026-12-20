import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export const LOCAL_SESSION_COOKIE = 'erp_local_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

declare global {
  var _ephemeralLocalAuthSecret: string | undefined;
}

function getSessionSecret(): string {
  const configured = process.env.LOCAL_AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }

  // Derive a stable installation-bound secret from server DB credentials when LOCAL_AUTH_SECRET is unset
  const dbMaterial = [
    process.env.SQL_HOST || '',
    process.env.SQL_DB_NAME || '',
    process.env.SQL_USER || '',
    process.env.SQL_PASSWORD || '',
    process.env.DATABASE_URL || '',
  ].join('|');

  if (dbMaterial.replace(/\|/g, '').length > 0) {
    return crypto
      .createHash('sha256')
      .update(dbMaterial)
      .update(':erp-local-session-v1')
      .digest('hex');
  }

  if (!global._ephemeralLocalAuthSecret) {
    global._ephemeralLocalAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._ephemeralLocalAuthSecret;
}

export interface LocalSessionPayload {
  sub: string; // users.id
  iat: number;
  exp: number;
}

export function signLocalSessionToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: LocalSessionPayload = {
    sub: userId,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyLocalSessionToken(token: string | null | undefined): LocalSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as LocalSessionPayload;

    if (!decoded || typeof decoded.sub !== 'string' || !decoded.sub) return null;
    const now = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || decoded.exp <= now) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function extractCookieValue(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === cookieName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function getLocalSessionFromRequest(req: Request): LocalSessionPayload | null {
  const cookieHeader = req.headers.get('cookie');
  const token = extractCookieValue(cookieHeader, LOCAL_SESSION_COOKIE);
  return verifyLocalSessionToken(token);
}

export function shouldUseSecureCookie(req: Request): boolean {
  const envFlag = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (envFlag === 'true' || envFlag === '1') return true;
  if (envFlag === 'false' || envFlag === '0') return false;

  const proto = req.headers.get('x-forwarded-proto') || '';
  if (proto.toLowerCase().startsWith('https')) return true;
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildLocalSessionCookieHeader(token: string, secure: boolean): string {
  const parts = [
    `${LOCAL_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearLocalSessionCookieHeader(secure: boolean): string {
  const parts = [
    `${LOCAL_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export async function hashLocalPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, 12);
}

export async function verifyLocalPassword(
  plainPassword: string,
  passwordHash: string | null | undefined
): Promise<boolean> {
  if (!plainPassword || !passwordHash || !passwordHash.startsWith('$2')) {
    return false;
  }
  return bcrypt.compare(plainPassword, passwordHash);
}
