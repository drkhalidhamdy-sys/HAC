import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  consumeMsOAuthState,
  getMsOAuthConfig,
  getMsRedirectUri,
  MS_CALLBACK_PATH,
  MS_GRAPH_BASE_URL,
  MS_OAUTH_SCOPES,
  MS_SESSION_COOKIE_NAME,
  MS_STATE_COOKIE_NAME,
  MS_TOKEN_URL,
  renderMsOAuthCallbackHtml,
  saveMsSession,
} from '@/lib/microsoft-oauth';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const error = request.nextUrl.searchParams.get('error') ?? undefined;
  const errorDescription =
    request.nextUrl.searchParams.get('error_description') ?? undefined;
  const stateNonce = request.cookies.get(MS_STATE_COOKIE_NAME)?.value;

  const clearStateCookie = (resp: NextResponse) => {
    resp.cookies.set(MS_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: MS_CALLBACK_PATH,
      maxAge: 0,
    });
    return resp;
  };

  if (error) {
    return clearStateCookie(
      new NextResponse(
        renderMsOAuthCallbackHtml(
          false,
          errorDescription || error || 'تم إلغاء الربط من طرف Microsoft'
        ),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  const stateCheck = consumeMsOAuthState(state, stateNonce);
  if (!code || !stateCheck.valid || !stateCheck.codeVerifier) {
    return clearStateCookie(
      new NextResponse(
        renderMsOAuthCallbackHtml(
          false,
          'انتهت صلاحية جلسة التحقق أو أن المتصفح يمنع ملفات تعريف الارتباط للطرف الثالث. يرجى المحاولة مجدداً.'
        ),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  const { clientId, clientSecret, configured } = getMsOAuthConfig();
  if (!configured) {
    return clearStateCookie(
      new NextResponse(
        renderMsOAuthCallbackHtml(
          false,
          'إعدادات MICROSOFT_CLIENT_ID أو MICROSOFT_CLIENT_SECRET غير مكتملة على الخادم.'
        ),
        {
          status: 500,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  try {
    const tokenResp = await fetch(MS_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: getMsRedirectUri(),
        code_verifier: stateCheck.codeVerifier,
        scope: MS_OAUTH_SCOPES,
      }),
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description ||
          tokenData.error ||
          'فشل تبديل رمز المصادقة مع Microsoft'
      );
    }

    // Fetch basic profile from Microsoft Graph /me
    let userName = '';
    let userEmail = '';
    try {
      const meResp = await fetch(`${MS_GRAPH_BASE_URL}/me`, {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json',
        },
      });
      if (meResp.ok) {
        const me = (await meResp.json().catch(() => ({}))) as {
          displayName?: string;
          mail?: string;
          userPrincipalName?: string;
        };
        userName = String(me.displayName || '').trim();
        userEmail = String(me.mail || me.userPrincipalName || '').trim();
      }
    } catch {
      // Non-fatal; proceed with connected token
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveMsSession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      tokenExpiresAt: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
      userEmail,
      userName,
    });

    const response = new NextResponse(renderMsOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });

    response.cookies.set(MS_SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return clearStateCookie(response);
  } catch (err) {
    console.error('Microsoft OAuth callback error:', err);
    // Avoid 502/503/504 (intercepted by Nginx warmup.html)
    return clearStateCookie(
      new NextResponse(
        renderMsOAuthCallbackHtml(
          false,
          'تعذر إتمام المصادقة مع Microsoft. يرجى التحقق من إعدادات التطبيق والمحاولة مجدداً.'
        ),
        {
          status: 500,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }
}
