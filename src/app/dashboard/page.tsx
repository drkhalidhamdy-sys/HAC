import { prisma } from "@/lib/security";
import DashboardClient from "./DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [appointments, patientsCount, doctorsCount, safes, invoices, expenses] = await Promise.all([
    (prisma as any).appointment.findMany({
      include: { patient: true, doctor: true },
      take: 6,
    }),
    (prisma as any).patient.count(),
    (prisma as any).doctor.count(),
    (prisma as any).safe.findMany(),
    (prisma as any).invoice.findMany({
      include: { patient: true },
      take: 6,
    }),
    (prisma as any).expense.findMany({ take: 6 }),
  ]);

  const totalRevenue = invoices.reduce(
    (sum: number, i: any) => sum + Number(i.paidAmount || i.netAmount || 0),
    0
  );
  const totalSafesBalance = safes.reduce(
    (sum: number, s: any) => sum + Number(s.currentBalance ?? s.balance ?? 0),
    0
  );
  const totalExpenses = expenses.reduce(
    (sum: number, e: any) => sum + Number(e.amount || 0),
    0
  );
  const activeAppointments = appointments.filter(
    (a: any) => !["COMPLETED", "CANCELLED", "مكتمل", "ملغي"].includes(a.status)
  ).length;

  return (
    <DashboardClient
      stats={{
        appointmentsCount: appointments.length,
        activeAppointments,
        patientsCount,
        doctorsCount,
        invoicesCount: invoices.length,
        totalRevenue,
        totalSafesBalance,
        totalExpenses,
      }}
      appointments={JSON.parse(JSON.stringify(appointments))}
      safes={JSON.parse(JSON.stringify(safes))}
      invoices={JSON.parse(JSON.stringify(invoices))}
      expenses={JSON.parse(JSON.stringify(expenses))}
    />
  );
}
