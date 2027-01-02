import { db } from "@/db/index.ts";
import { invoices, safes } from "@/db/schema.ts";
import { and, desc, eq } from "drizzle-orm";
import InvoicesListClient from "./InvoicesListClient";

export const dynamic = "force-dynamic";

export default async function InvoicesListPage() {
  let invoiceRows: any[] = [];
  let safeRows: any[] = [];

  try {
    [invoiceRows, safeRows] = await Promise.all([
      db.query.invoices.findMany({
        with: {
          patient: true,
          doctor: true,
          specialty: true,
          createdBy: {
            columns: {
              id: true,
              fullName: true,
              systemSignature: true,
            },
          },
          items: { with: { service: true } },
          payments: { with: { safe: true, paymentMethod: true } },
        },
        orderBy: [desc(invoices.createdAt)],
        limit: 200,
      }),
      db
        .select()
        .from(safes)
        .where(and(eq(safes.isActive, true), eq(safes.isLinkedToAccounts, true))),
    ]);
  } catch (error) {
    console.error("InvoicesListPage query error:", error);
  }

  const ssrSafes = safeRows.map((s) => ({
    ...s,
    currentBalance: null,
  }));

  return (
    <InvoicesListClient
      initialInvoices={JSON.parse(JSON.stringify(invoiceRows))}
      safes={JSON.parse(JSON.stringify(ssrSafes))}
    />
  );
}
