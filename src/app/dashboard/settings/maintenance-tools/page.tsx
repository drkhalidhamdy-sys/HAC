import { loadDataManagementDashboard } from '@/lib/data-management-server';
import DataManagementClient from './DataManagementClient';

export const dynamic = 'force-dynamic';

export default async function MaintenanceToolsPage() {
  const initialData = await loadDataManagementDashboard();
  return <DataManagementClient initialData={initialData} />;
}
