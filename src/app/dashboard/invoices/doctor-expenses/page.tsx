import { prisma } from "@/lib/security";
import DoctorExpensesClient from "./DoctorExpensesClient";

export const dynamic = "force-dynamic";

export default async function DoctorExpensesPage() {
  const [doctors, safes, recentExpenses] = await Promise.all([
    (prisma as any).doctor.findMany({ orderBy: { name: "asc" } }),
    (prisma as any).safe.findMany(),
    (prisma as any).expense.findMany({
      where: { description: { contains: "[DOC_EXP:" } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return (
    <DoctorExpensesClient
      doctors={JSON.parse(JSON.stringify(doctors))}
      safes={JSON.parse(JSON.stringify(safes))}
      recentExpenses={JSON.parse(JSON.stringify(recentExpenses))}
    />
  );
}
