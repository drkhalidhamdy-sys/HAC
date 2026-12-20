import QuickActionsManagerClient from "./QuickActionsManagerClient";

export const dynamic = "force-dynamic";

export default async function SettingsQuickActionsPage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string }>;
}) {
  const params = await searchParams;
  return <QuickActionsManagerClient initialModuleId={params?.module} />;
}
