import { eq } from "drizzle-orm";
import { db } from "@/db/index.ts";
import { centerSettings } from "@/db/schema.ts";
import { DEFAULT_CENTER_PROFILE } from "@/lib/center-settings";
import DashboardShell from "@/components/DashboardShell";
import AuthProvider from "@/components/AuthProvider";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let centerName = DEFAULT_CENTER_PROFILE.centerName;
  try {
    const [row] = await db
      .select({ centerName: centerSettings.centerName })
      .from(centerSettings)
      .where(eq(centerSettings.id, "default"))
      .limit(1);
    if (row?.centerName && row.centerName.trim()) {
      centerName = row.centerName.trim();
    }
  } catch (err) {
    console.error("DashboardLayout centerName fetch error:", err);
  }

  return (
    <AuthProvider>
      <DashboardShell initialCenterName={centerName}>{children}</DashboardShell>
    </AuthProvider>
  );
}
