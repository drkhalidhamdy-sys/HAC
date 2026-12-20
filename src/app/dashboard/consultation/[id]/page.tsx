import { redirect } from 'next/navigation';

export default async function ConsultationDetailRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/dashboard/consultation?id=${encodeURIComponent(id)}`);
}
