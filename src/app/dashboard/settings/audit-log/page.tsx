import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { auditLogs, users } from '@/db/schema.ts';
import AuditLogClient, { type AuditLogRow } from './AuditLogClient';

export const dynamic = 'force-dynamic';

export default async function AuditLogPage() {
  let items: AuditLogRow[] = [];

  try {
    const [rows, userRows] = await Promise.all([
      db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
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
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        oldData: r.oldData,
        newData: r.newData,
        ipAddress: r.ipAddress || '',
        createdAt: r.createdAt ? r.createdAt.toISOString() : '',
      };
    });
  } catch (error) {
    console.error('AuditLogPage query error:', error);
  }

  return <AuditLogClient initialItems={items} />;
}
