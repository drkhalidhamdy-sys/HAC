import { loadRevenueExpensesData } from '@/lib/revenue-expenses-server';
import RevenueExpensesClient from './RevenueExpensesClient';

export const dynamic = 'force-dynamic';

export default async function RevenueExpensesStatementPage() {
  const initialData = await loadRevenueExpensesData();
  return <RevenueExpensesClient initialData={initialData} />;
}
