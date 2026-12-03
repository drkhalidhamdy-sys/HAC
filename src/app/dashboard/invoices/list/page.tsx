import { prisma } from "@/lib/security";
import InvoicesListClient from "./InvoicesListClient";

export const dynamic = "force-dynamic";

export default async function InvoicesListPage() {
  let invoices: any[] = [];
  let safes: any[] = [];
  try {
    [invoices, safes] = await Promise.all([
      (prisma as any).invoice.findMany({
        include: { patient: true, doctor: true, specialty: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      (prisma as any).safe.findMany({ where: { isActive: true } }),
    ]);
  } catch {
    try {
      invoices = await (prisma as any).invoice.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
    } catch {}
  }

  return (
    <InvoicesListClient
      initialInvoices={JSON.parse(JSON.stringify(invoices))}
      safes={JSON.parse(JSON.stringify(safes))}
    />
  );
}
