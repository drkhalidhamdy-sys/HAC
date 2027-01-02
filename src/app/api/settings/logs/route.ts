import { NextResponse } from 'next/server';
import { desc } from 'drizzle-orm';
import { db } from '@/db/index.ts';
import { auditLogs, deletedLogs, users } from '@/db/schema.ts';
import { requireApiAuth } from '@/lib/api-auth';
import { hasPermission } from '@/lib/permissions';
import { getUserSystemSignature } from '@/lib/user-signature';

export async function GET(req: Request) {
  try {
    const auth = await requireApiAuth(req);
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'audit';

    const allowed =
      type === 'delete'
        ? hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'delete-log', 'view')
        : hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'audit-log', 'view') ||
          hasPermission(auth.dbUser.role, auth.dbUser.permissions, 'settings', 'monitoring-log', 'view');

    if (!allowed) {
      return NextResponse.json(
        { error: 'ليس لديك صلاحية الاطلاع على سجلات النظام' },
        { status: 403 }
      );
    }

    const rawLimit = Number(searchParams.get('limit') || 200);
    const limit = Math.max(10, Math.min(500, Number.isFinite(rawLimit) ? rawLimit : 200));

    const userRows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        systemSignature: users.systemSignature,
        email: users.email,
        role: users.role,
      })
      .from(users);

    const userMap = new Map(userRows.map((u) => [u.id, u]));

    if (type === 'delete') {
      const rows = await db
        .select()
        .from(deletedLogs)
        .orderBy(desc(deletedLogs.deletedAt))
        .limit(limit);

      const items = rows.map((r) => {
        const u = userMap.get(r.userId);
        return {
          id: r.id,
          userId: r.userId,
          userName: getUserSystemSignature(u, 'النظام'),
          userEmail: u?.email || '',
          userRole: u?.role || '',
          entity: r.entity,
          entityId: r.entityId,
          reason: r.reason || 'حذف من النظام',
          snapshot: r.snapshot,
          deletedAt: r.deletedAt ? r.deletedAt.toISOString() : '',
        };
      });

      return NextResponse.json({ items });
    }

    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);

    const items = rows.map((r) => {
      const u = userMap.get(r.userId);
      return {
        id: r.id,
        userId: r.userId,
        userName: getUserSystemSignature(u, 'النظام'),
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

    return NextResponse.json({ items });
  } catch (error) {
    console.error('GET /api/settings/logs error:', error);
    return NextResponse.json(
      { error: 'تعذر جلب السجلات' },
      { status: 500 }
    );
  }
}
