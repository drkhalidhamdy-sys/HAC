import { NextRequest, NextResponse } from 'next/server';
import {
  getMsOAuthConfig,
  getMsRedirectUri,
  getValidMsAccessToken,
  MS_SESSION_COOKIE_NAME,
} from '@/lib/microsoft-oauth';

export async function GET(request: NextRequest) {
  const { configured } = getMsOAuthConfig();
  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  const valid = await getValidMsAccessToken(sessionId);

  return NextResponse.json({
    configured,
    connected: Boolean(valid),
    redirectUri: getMsRedirectUri(),
    account: valid
      ? {
          name: valid.session.userName,
          email: valid.session.userEmail,
        }
      : null,
  });
}
