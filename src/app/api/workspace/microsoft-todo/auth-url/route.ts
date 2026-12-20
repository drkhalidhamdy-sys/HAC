import { NextResponse } from 'next/server';
import {
  createMsOAuthState,
  getMsOAuthConfig,
  getMsRedirectUri,
  MS_AUTHORIZE_URL,
  MS_CALLBACK_PATH,
  MS_OAUTH_SCOPES,
  MS_STATE_COOKIE_NAME,
} from '@/lib/microsoft-oauth';

export async function GET() {
  const { clientId, configured } = getMsOAuthConfig();
  if (!configured) {
    return NextResponse.json(
      {
        configured: false,
        error:
          'لم يتم ضبط MICROSOFT_CLIENT_ID و MICROSOFT_CLIENT_SECRET في إعدادات البيئة (Settings > Secrets) بعد.',
      },
      { status: 500 }
    );
  }

  const { state, nonce, codeChallenge } = createMsOAuthState();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getMsRedirectUri(),
    response_type: 'code',
    response_mode: 'query',
    scope: MS_OAUTH_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  const response = NextResponse.json({
    url: `${MS_AUTHORIZE_URL}?${params.toString()}`,
  });

  // Unpartitioned HttpOnly + Secure + SameSite=None so popup & iframe share state cookie
  response.cookies.set(MS_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: MS_CALLBACK_PATH,
    maxAge: 600,
  });

  return response;
}
