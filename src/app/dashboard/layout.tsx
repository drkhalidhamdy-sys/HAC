import { getServerAppBranding } from "@/lib/app-branding";
import DashboardShell from "@/components/DashboardShell";
import AuthProvider from "@/components/AuthProvider";
import DailyDriveBackupWatcher from "@/components/DailyDriveBackupWatcher";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const branding = await getServerAppBranding();

  return (
    <AuthProvider>
      <DashboardShell
        initialCenterName={branding.centerName}
        initialLogoUrl={branding.hasCustomLogo ? branding.icon192Path : ""}
      >
        {children}
      </DashboardShell>
      <DailyDriveBackupWatcher />
    </AuthProvider>
  );
}
