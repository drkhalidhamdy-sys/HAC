import { redirect } from "next/navigation";
import { db } from "@/db/index.ts";
import { safes } from "@/db/schema.ts";
import { asc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function InventoryStoreSafeRedirectPage() {
  let targetSafeId: string | null = null;

  try {
    const existingStoreSafes = await db
      .select({ id: safes.id, isActive: safes.isActive })
      .from(safes)
      .where(eq(safes.type, "STORE"))
      .orderBy(asc(safes.createdAt));

    const activeStoreSafe =
      existingStoreSafes.find((s) => s.isActive) || existingStoreSafes[0];

    if (activeStoreSafe) {
      targetSafeId = activeStoreSafe.id;
    } else {
      const [created] = await db
        .insert(safes)
        .values({
          name: "خزينة المخزن",
          type: "STORE",
          currentBalance: 0,
          isLinkedToAccounts: true,
          isActive: true,
          notes: "خزينة مستقلة لحسابات ومشتريات وتوريدات المخزن",
        })
        .onConflictDoNothing()
        .returning({ id: safes.id });

      if (created) {
        targetSafeId = created.id;
      } else {
        const [byName] = await db
          .select({ id: safes.id })
          .from(safes)
          .where(eq(safes.name, "خزينة المخزن"))
          .limit(1);
        targetSafeId = byName?.id || null;
      }
    }
  } catch (error) {
    console.error("InventoryStoreSafeRedirectPage error:", error);
  }

  if (targetSafeId) {
    redirect(`/dashboard/treasury/${targetSafeId}`);
  }

  redirect("/dashboard/treasury");
}
