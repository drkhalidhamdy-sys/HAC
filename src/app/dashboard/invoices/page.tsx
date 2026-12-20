import { db } from "@/db/index.ts";
import { invoices, safes } from "@/db/schema.ts";
import { desc, eq } from "drizzle-orm";
import InvoicesListClient from "./list/InvoicesListClient";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  let invoiceRows: any[] = [];
  let safeRows: any[] = [];

  try {
    [invoiceRows, safeRows] = await Promise.all([
      db.query.invoices.findMany({
        with: { patient: true, doctor: true, specialty: true },
        orderBy: [desc(invoices.createdAt)],
        limit: 200,
      }),
      db.select().from(safes).where(eq(safes.isActive, true)),
    ]);
  } catch (error) {
    console.error("InvoicesPage query error:", error);
  }

  return (
    <InvoicesListClient
      initialInvoices={JSON.parse(JSON.stringify(invoiceRows))}
      safes={JSON.parse(JSON.stringify(safeRows))}
    />
  );
}
