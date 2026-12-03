import { prisma } from "@/lib/security";
import DoctorStatementClient from "./DoctorStatementClient";

export const dynamic = "force-dynamic";

export default async function DoctorStatementPage() {
  const [doctors, safes, invoices, expenses] = await Promise.all([
    (prisma as any).doctor.findMany({ orderBy: { name: "asc" } }),
    (prisma as any).safe.findMany(),
    (prisma as any).invoice.findMany(),
    (prisma as any).expense.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <DoctorStatementClient
      doctors={JSON.parse(JSON.stringify(doctors))}
      safes={JSON.parse(JSON.stringify(safes))}
      invoices={JSON.parse(JSON.stringify(invoices))}
      expenses={JSON.parse(JSON.stringify(expenses))}
    />
  );
}
