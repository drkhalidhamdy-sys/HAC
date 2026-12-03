import { prisma } from "@/lib/security";
import InvoicesClient from "./InvoicesClient";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  let invoices: any[] = [];
  let patients: any[] = [];
  let doctors: any[] = [];
  let services: any[] = [];
  let safes: any[] = [];

  try {
    invoices = await (prisma as any).invoice.findMany({
      include: { patient: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  } catch {
    try { invoices = await (prisma as any).invoice.findMany({ take: 50 }); } catch {}
  }

  try { patients = await (prisma as any).patient.findMany({ take: 100 }); } catch {}
  try {
    doctors = await (prisma as any).user.findMany({ where: { role: "DOCTOR" } });
  } catch {}
  try { services = await (prisma as any).service.findMany(); } catch {}
  try { safes = await (prisma as any).safe.findMany(); } catch {}

  return (
    <InvoicesClient
      invoices={JSON.parse(JSON.stringify(invoices))}
      patients={JSON.parse(JSON.stringify(patients))}
      doctors={JSON.parse(JSON.stringify(doctors))}
      services={JSON.parse(JSON.stringify(services))}
      safes={JSON.parse(JSON.stringify(safes))}
    />
  );
}
