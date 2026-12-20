import { cookies } from 'next/headers';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { adminAuth } from '@/lib/firebase-admin';
import { findOrAutoLinkExistingUser } from '@/db/users.ts';
import {
  LOCAL_SESSION_COOKIE,
  verifyLocalSessionToken,
} from '@/lib/local-auth';

/**
 * Cryptographically verifies the current acting user inside a Next.js Server Action.
 * Supports either a Firebase ID token passed from client auth headers or the signed
 * HttpOnly local session cookie. Never trusts a raw client-supplied userId.
 */
export async function resolveServerActionUser(idToken?: string | null) {
  const rawToken = typeof idToken === 'string'
    ? idToken.replace(/^Bearer\s+/i, '').trim()
    : '';

  if (rawToken) {
    try {
      const decoded = await adminAuth.verifyIdToken(rawToken);
      const dbUser = await findOrAutoLinkExistingUser(
        decoded.uid,
        decoded.email || `${decoded.uid}@user.local`,
        decoded.name
      );
      if (dbUser && dbUser.isActive !== false) {
        return dbUser;
      }
    } catch {
      // Fall through to local cookie session check
    }
  }

  try {
    const cookieStore = await cookies();
    const localToken = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
    const session = verifyLocalSessionToken(localToken);
    if (!session) return null;

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.sub))
      .limit(1);

    if (!dbUser || dbUser.isActive === false) return null;
    return dbUser;
  } catch {
    return null;
  }
}
