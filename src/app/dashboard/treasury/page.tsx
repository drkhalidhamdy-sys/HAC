import { db } from "@/db/index.ts";
import {
  expenseCategories,
  liquidityAccounts,
  liquidityAccountSafes,
  safes,
} from "@/db/schema.ts";
import { asc } from "drizzle-orm";
import TreasuryClient from "./TreasuryClient";

export const dynamic = "force-dynamic";

const DEFAULT_EXPENSE_CATEGORIES = [
  "مستلزمات طبية وخامات",
  "كهرباء ومياه ومرافق",
  "إيجار وصيانة",
  "رواتب وأجور",
  "تسويق وإعلانات",
  "مصروفات نثرية وتشغيلية",
];

export default async function TreasuryPage() {
  let safeRows: any[] = [];
  let categoryRows: any[] = [];
  let liquidityAccountRows: any[] = [];

  try {
    let accountRows: any[] = [];
    let accountSafeLinks: any[] = [];

    [safeRows, categoryRows, accountRows, accountSafeLinks] = await Promise.all([
      db.select().from(safes).orderBy(asc(safes.createdAt), asc(safes.name)),
      db.select().from(expenseCategories).orderBy(asc(expenseCategories.name)),
      db
        .select()
        .from(liquidityAccounts)
        .orderBy(asc(liquidityAccounts.createdAt), asc(liquidityAccounts.name)),
      db.select().from(liquidityAccountSafes),
    ]);

    if (categoryRows.length === 0) {
      categoryRows = await db
        .insert(expenseCategories)
        .values(
          DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
            name,
            parentId: null,
            isActive: true,
          }))
        )
        .returning();
    }

    const validSafeIds = new Set(safeRows.map((s) => s.id));
    const linksByAccount = new Map<string, string[]>();
    for (const link of accountSafeLinks) {
      if (!validSafeIds.has(link.safeId)) continue;
      const list = linksByAccount.get(link.accountId) || [];
      if (!list.includes(link.safeId)) {
        list.push(link.safeId);
        linksByAccount.set(link.accountId, list);
      }
    }

    liquidityAccountRows = accountRows.map((acc) => ({
      ...acc,
      safeIds: linksByAccount.get(acc.id) || [],
    }));
  } catch (error) {
    console.error("TreasuryPage query error:", error);
  }

  return (
    <TreasuryClient
      initialSafes={JSON.parse(JSON.stringify(safeRows))}
      initialLiquidityAccounts={JSON.parse(JSON.stringify(liquidityAccountRows))}
      expenseCategories={JSON.parse(JSON.stringify(categoryRows))}
    />
  );
}
