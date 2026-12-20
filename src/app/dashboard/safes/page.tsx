import { getSafesWithLedgers } from '@/actions/safes';
import { db } from '@/db/index.ts';
import { users } from '@/db/schema.ts';
import { eq } from 'drizzle-orm';
import SafesClient from './SafesClient';

export const dynamic = 'force-dynamic';

export default async function SafesPage() {
  let adminUser: { id: string; role: string } | undefined;
  try {
    [adminUser] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'))
      .limit(1);
    if (!adminUser) {
      [adminUser] = await db.select({ id: users.id, role: users.role }).from(users).limit(1);
    }
  } catch (error) {
    console.error('SafesPage adminUser lookup failed:', error);
  }

  const safes = await getSafesWithLedgers();

  const serializedSafes = safes.map((s) => ({
    id: s.id,
    name: s.name,
    type: 'CASH',
    balance: Number(s.currentBalance),
    isOpen: s.isActive,
    _count: s._count,
    transactions: s.transactions.map((tx) => ({
      id: tx.id,
      type: tx.type === 'INCOME' ? 'DEPOSIT' : tx.type === 'EXPENSE' ? 'WITHDRAWAL' : tx.type,
      amount: Number(tx.amount),
      balanceBefore: Number(tx.balanceBefore),
      balanceAfter: Number(tx.balanceAfter),
      description: tx.notes || 'حركة مالية',
      createdAt: tx.createdAt.toISOString(),
      user: { fullName: tx.user.fullName },
    })),
  }));

  return (
    <SafesClient
      initialSafes={serializedSafes}
      currentUserId={adminUser?.id || ''}
      currentUserRole={adminUser?.role || 'SUPER_ADMIN'}
    />
  );
}