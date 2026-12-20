import { NextRequest, NextResponse } from 'next/server';
import {
  deleteMsSession,
  isAllowedRequestOrigin,
  MS_SESSION_COOKIE_NAME,
} from '@/lib/microsoft-oauth';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
  }

  const sessionId = request.cookies.get(MS_SESSION_COOKIE_NAME)?.value;
  deleteMsSession(sessionId);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(MS_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });

  return response;
}
