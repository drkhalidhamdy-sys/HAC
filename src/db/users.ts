import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function findOrAutoLinkExistingUser(
  uid: string,
  email: string,
  fullName?: string
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    // 1. Check if user already linked by Firebase UID
    const [existingByUid] = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existingByUid) {
      if (existingByUid.email !== normalizedEmail) {
        const [updated] = await db
          .update(users)
          .set({
            email: normalizedEmail,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingByUid.id))
          .returning();
        return updated;
      }
      return existingByUid;
    }

    // 2. Check if an admin pre-created this account by email (preserving assigned role & permissions)
    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existingByEmail && !existingByEmail.uid) {
      const [linked] = await db
        .update(users)
        .set({
          uid,
          username: existingByEmail.username || uid,
          fullName: existingByEmail.fullName || fullName || normalizedEmail.split('@')[0],
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      return linked;
    }

    // 3. Fresh installation bootstrap: if NO UID-linked SUPER_ADMIN exists yet, grant SUPER_ADMIN
    const [existingAdmin] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`${users.role} = 'SUPER_ADMIN' AND ${users.uid} IS NOT NULL`)
      .limit(1);

    if (!existingAdmin) {
      const result = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          username: uid,
          fullName: fullName || normalizedEmail.split('@')[0] || 'مدير النظام',
          role: 'SUPER_ADMIN',
          passwordHash: '',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            updatedAt: new Date(),
          },
        })
        .returning();

      return result[0];
    }

    // 4. Unrecognized new user -> must go through onboarding flow (admin approval or employee self-link)
    return null;
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getOrCreateUser(uid: string, email: string, fullName?: string) {
  return findOrAutoLinkExistingUser(uid, email, fullName);
}
