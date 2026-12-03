import { getSafesWithLedgers } from '@/actions/safes';
import { prisma } from '@/lib/security';
import SafesClient from './SafesClient';

export const dynamic = 'force-dynamic';

export default async function SafesPage() {
  const adminUser = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN' },
  });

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