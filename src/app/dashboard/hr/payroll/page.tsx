import { prisma } from "@/lib/security";
import PayrollClient from "./PayrollClient";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  let users: any[] = [];
  try {
    users = await (prisma as any).user.findMany();
  } catch {}

  const [safes, recentPayments] = await Promise.all([
    (prisma as any).safe.findMany(),
    (prisma as any).expense.findMany({
      where: { description: { contains: "[HR_" } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return (
    <PayrollClient
      safes={JSON.parse(JSON.stringify(safes))}
      users={JSON.parse(JSON.stringify(users))}
      recentPayments={JSON.parse(JSON.stringify(recentPayments))}
    />
  );
}
