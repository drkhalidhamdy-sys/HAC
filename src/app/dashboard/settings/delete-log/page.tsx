import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { deletedLogs, users } from '@/db/schema.ts';
import DeleteLogClient, { type DeleteLogRow } from './DeleteLogClient';

export const dynamic = 'force-dynamic';

export default async function DeleteLogPage() {
  let items: DeleteLogRow[] = [];

  try {
    const [rows, userRows] = await Promise.all([
      db
        .select()
        .from(deletedLogs)
        .orderBy(desc(deletedLogs.deletedAt))
        .limit(250),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          role: users.role,
        })
        .from(users),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u]));
    items = rows.map((r) => {
      const u = userMap.get(r.userId);
      return {
        id: r.id,
        userId: r.userId,
        userName: u?.fullName || u?.email || 'النظام',
        userEmail: u?.email || '',
        userRole: u?.role || '',
        entity: r.entity,
        entityId: r.entityId,
        reason: r.reason || 'حذف من النظام',
        snapshot: r.snapshot,
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : '',
      };
    });
  } catch (error) {
    console.error('DeleteLogPage query error:', error);
  }

  return <DeleteLogClient initialItems={items} />;
}
