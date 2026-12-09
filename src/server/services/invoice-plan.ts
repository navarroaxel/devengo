import "server-only";
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { invoiceAmount, lastDayOfMonth } from "@/lib/invoice-plan";
import { monthsBetween } from "@/lib/salary";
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
    const amount = invoiceAmount(plan.units, plan.unitValueArs);
    for (const month of monthsBetween(plan.startMonth, today.slice(0, 7))) {
      const date = lastDayOfMonth(month);
      if (date > today) continue;
      const inserted = await db
        .insert(transaction)
        .values({
          userId: plan.userId,
          date,
          accountId: plan.accountId,
          categoryId: plan.categoryId,
          amount: amount.toFixed(),
          currency: "ARS",
          description: `${plan.name} ${month}: ${new Decimal(plan.units).toFixed(2)} ${plan.unitName} x ${new Decimal(plan.unitValueArs).toFixed(2)}`,
          externalRef: `${plan.refPrefix}:${month}`,
        })
        .onConflictDoNothing()
        .returning({ id: transaction.id });
      created += inserted.length;
    }
  }
  return { created };
}
