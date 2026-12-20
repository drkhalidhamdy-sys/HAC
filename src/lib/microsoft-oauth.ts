import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const MS_STATE_COOKIE_NAME = 'ms_oauth_state_nonce';
export const MS_SESSION_COOKIE_NAME = 'ms_todo_session';
export const MS_CALLBACK_PATH = '/auth/microsoft/callback';

export const MS_AUTHORIZE_URL =
  'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
export const MS_TOKEN_URL =
  'https://login.microsoftonline.com/common/oauth2/v2.0/token';
export const MS_GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
export const MS_OAUTH_SCOPES =
  'openid profile email offline_access User.Read Tasks.ReadWrite';

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface MsSessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  userEmail: string;
  userName: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __msOAuthPendingStates?: Map<string, PendingStateEntry>;
  __msOAuthSessions?: Map<string, MsSessionEntry>;
};

const pendingStates = (globalStore.__msOAuthPendingStates ??= new Map());
const sessions = (globalStore.__msOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | null | undefined
): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getMsRedirectUri(): string {
  return `${getAppUrl()}${MS_CALLBACK_PATH}`;
}

export function getMsOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const clientId = (process.env['MICROSOFT_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['MICROSOFT_CLIENT_SECRET'] || '').trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64UrlSha256(value: string): string {
  return crypto
    .createHash('sha256')
    .update(value, 'ascii')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function createMsOAuthState(): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = base64UrlSha256(codeVerifier);

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeMsOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; codeVerifier?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const matches =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!matches) return { valid: false };
  return { valid: true, codeVerifier: entry.codeVerifier };
}

export function saveMsSession(
  sessionId: string,
  entry: Omit<MsSessionEntry, 'expiresAt'>
): void {
  const now = Date.now();
  for (const [key, item] of sessions.entries()) {
    if (item.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    ...entry,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getMsSession(
  sessionId: string | undefined
): MsSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteMsSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export async function getValidMsAccessToken(
  sessionId: string | undefined
): Promise<{ token: string; session: MsSessionEntry } | null> {
  if (!sessionId) return null;
  const session = getMsSession(sessionId);
  if (!session) return null;

  // Still valid with 60s safety margin
  if (session.tokenExpiresAt - 60_000 > Date.now()) {
    return { token: session.accessToken, session };
  }

  // Attempt refresh if we have a refresh_token
  if (!session.refreshToken) {
    deleteMsSession(sessionId);
    return null;
  }

  const { clientId, clientSecret, configured } = getMsOAuthConfig();
  if (!configured) {
    deleteMsSession(sessionId);
    return null;
  }

  try {
    const refreshResp = await fetch(MS_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: session.refreshToken,
        scope: MS_OAUTH_SCOPES,
      }),
    });

    const data = (await refreshResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!refreshResp.ok || !data.access_token) {
      deleteMsSession(sessionId);
      return null;
    }

    const updated: MsSessionEntry = {
      ...session,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      tokenExpiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    saveMsSession(sessionId, {
      accessToken: updated.accessToken,
      refreshToken: updated.refreshToken,
      tokenExpiresAt: updated.tokenExpiresAt,
      userEmail: updated.userEmail,
      userName: updated.userName,
    });

    return { token: updated.accessToken, session: updated };
  } catch {
    deleteMsSession(sessionId);
    return null;
  }
}

export function renderMsOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'MS_OAUTH_AUTH_SUCCESS' }
    : {
        type: 'MS_OAUTH_AUTH_ERROR',
        error: errorMessage || 'تعذر إتمام الربط مع حساب Microsoft',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'تم الربط مع Microsoft To Do بنجاح. ستُغلق هذه النافذة تلقائياً.'
    : 'تعذر إتمام الربط مع Microsoft. يمكنك إغلاق هذه النافذة والمحاولة مجدداً.';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head><meta charset="utf-8" /><title>Microsoft To Do OAuth</title></head>
  <body style="font-family: system-ui, sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; background:#f8fafc; color:#0f172a;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/dashboard/workspace/microsoft-todo';
        }
      })();
    </script>
    <p style="font-size:14px; font-weight:600; text-align:center; padding:16px;">${statusText}</p>
  </body>
</html>`;
}
