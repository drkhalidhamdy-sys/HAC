import { prisma } from "@/lib/security";
import TreasuryClient from "./TreasuryClient";

export const dynamic = "force-dynamic";

export default async function TreasuryPage() {
  let safes: any[] = [];
  let transactions: any[] = [];
  let closings: any[] = [];

  try {
    [safes, transactions, closings] = await Promise.all([
      (prisma as any).safe.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      (prisma as any).safeTransaction.findMany({
        include: { safe: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      (prisma as any).safeClosing.findMany({
        include: { safe: true },
        orderBy: { closingDate: "desc" },
        take: 30,
      }),
    ]);
  } catch {}

  return (
    <TreasuryClient
      safes={JSON.parse(JSON.stringify(safes))}
      transactions={JSON.parse(JSON.stringify(transactions))}
      closings={JSON.parse(JSON.stringify(closings))}
    />
  );
}
