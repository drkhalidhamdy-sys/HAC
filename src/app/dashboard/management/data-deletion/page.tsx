import { redirect } from 'next/navigation';

export default function LegacyManagementDataDeletionRedirect() {
  redirect('/dashboard/settings/data-deletion');
}
