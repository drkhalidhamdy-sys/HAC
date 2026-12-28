import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export interface RevenueExpensePoint {
  key: string;
  label: string;
  revenue: number;
  expense: number;
}

export default function DashboardPage() {
  return <DashboardClient />;
}
