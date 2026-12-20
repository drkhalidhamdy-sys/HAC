import { db } from "@/db/index.ts";
import { doctors, expenses, safes } from "@/db/schema.ts";
import { asc, desc, like } from "drizzle-orm";
import DoctorExpensesClient from "./DoctorExpensesClient";

export const dynamic = "force-dynamic";

export default async function DoctorExpensesPage() {
  let docRows: any[] = [];
  let safeRows: any[] = [];
  let recentExpenses: any[] = [];

  try {
    [docRows, safeRows, recentExpenses] = await Promise.all([
      db.select().from(doctors).orderBy(asc(doctors.fullName)),
      db.select().from(safes),
      db
        .select()
        .from(expenses)
        .where(like(expenses.description, "%[DOC_EXP:%"))
        .orderBy(desc(expenses.createdAt))
        .limit(20),
    ]);
  } catch (error) {
    console.error("DoctorExpensesPage query error:", error);
  }

  const mappedDocs = docRows.map((d) => ({ ...d, name: d.fullName }));

  return (
    <DoctorExpensesClient
      doctors={JSON.parse(JSON.stringify(mappedDocs))}
      safes={JSON.parse(JSON.stringify(safeRows))}
      recentExpenses={JSON.parse(JSON.stringify(recentExpenses))}
    />
  );
}
