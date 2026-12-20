import { db } from "@/db/index.ts";
import { services } from "@/db/schema.ts";
import { asc } from "drizzle-orm";
import SuppliesLinkClient from "./SuppliesLinkClient";

export const dynamic = "force-dynamic";

export default async function SuppliesLinkPage() {
  let serviceRows: any[] = [];
  try {
    serviceRows = await db.select().from(services).orderBy(asc(services.name));
  } catch (error) {
    console.error("SuppliesLinkPage query error:", error);
  }
  return <SuppliesLinkClient services={JSON.parse(JSON.stringify(serviceRows))} />;
}
