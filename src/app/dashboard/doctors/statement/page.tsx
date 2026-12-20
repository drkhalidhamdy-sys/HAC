import { db } from "@/db/index.ts";
import {
  doctorLedgers,
  doctors,
  doctorServiceRates,
  expenses,
  invoices,
  safes,
} from "@/db/schema.ts";
import { asc, desc } from "drizzle-orm";
import DoctorStatementClient from "./DoctorStatementClient";

export const dynamic = "force-dynamic";

export default async function DoctorStatementPage() {
  let docRows: any[] = [];
  let safeRows: any[] = [];
  let invoiceRows: any[] = [];
  let expenseRows: any[] = [];
  let ledgerRows: any[] = [];
  let rateRows: any[] = [];

  try {
    [docRows, safeRows, invoiceRows, expenseRows, ledgerRows, rateRows] =
      await Promise.all([
        db.select().from(doctors).orderBy(asc(doctors.fullName)),
        db.select().from(safes),
        db.select().from(invoices),
        db.select().from(expenses).orderBy(desc(expenses.createdAt)),
        db.select().from(doctorLedgers).orderBy(desc(doctorLedgers.createdAt)),
        db.select().from(doctorServiceRates),
      ]);
  } catch (error) {
    console.error("DoctorStatementPage query error:", error);
  }

  const pctRatesByDoctor = new Map<string, number[]>();
  for (const r of rateRows) {
    if (r.commissionType === "PERCENTAGE" && Number(r.commissionValue) > 0) {
      const arr = pctRatesByDoctor.get(r.doctorId) || [];
      arr.push(Number(r.commissionValue));
      pctRatesByDoctor.set(r.doctorId, arr);
    }
  }

  const mappedDocs = docRows.map((d) => {
    const list = pctRatesByDoctor.get(d.id) || [];
    const avgRate =
      list.length > 0
        ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100
        : 0;
    return { ...d, name: d.fullName, commissionRate: avgRate };
  });

  return (
    <DoctorStatementClient
      doctors={JSON.parse(JSON.stringify(mappedDocs))}
      safes={JSON.parse(JSON.stringify(safeRows))}
      invoices={JSON.parse(JSON.stringify(invoiceRows))}
      expenses={JSON.parse(JSON.stringify(expenseRows))}
      ledgers={JSON.parse(JSON.stringify(ledgerRows))}
    />
  );
}
