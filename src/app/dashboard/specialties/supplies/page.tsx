import { prisma } from "@/lib/security";
import SuppliesLinkClient from "./SuppliesLinkClient";

export const dynamic = "force-dynamic";

export default async function SuppliesLinkPage() {
  let services: any[] = [];
  try {
    services = await (prisma as any).service.findMany({ orderBy: { name: "asc" } });
  } catch {}
  return <SuppliesLinkClient services={JSON.parse(JSON.stringify(services))} />;
}
