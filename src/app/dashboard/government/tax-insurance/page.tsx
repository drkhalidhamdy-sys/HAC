import { redirect } from 'next/navigation';

export default function LegacyTaxInsuranceRedirect() {
  redirect('/dashboard/government/taxes-insurance');
}
