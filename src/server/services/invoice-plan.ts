import "server-only";
import { eq } from "drizzle-orm";
import { dueInvoices } from "@/lib/invoice-plan";
import { getDb } from "@/server/db";
import { invoicePlan, transaction } from "@/server/db/schema";

/**
 * Records each month's invoice on its last day. The external ref matches the
 * one used when the history was imported, so existing months are skipped.
 */
export async function accrueInvoices(today: string) {
  const db = getDb();
  const plans = await db
    .select()
    .from(invoicePlan)
    .where(eq(invoicePlan.isActive, true));
  let created = 0;
  for (const plan of plans) {
    for (const inv of dueInvoices(plan, today)) {
      const inserted = await db
        .insert(transaction)
        .values({
          userId: plan.userId,
          date: inv.date,
          accountId: plan.accountId,
          categoryId: plan.categoryId,
          amount: inv.amount.toFixed(),
          currency: "ARS",
          description: inv.description,
          externalRef: inv.externalRef,
        })
        .onConflictDoNothing()
        .returning({ id: transaction.id });
      created += inserted.length;
    }
  }
  return { created };
}
