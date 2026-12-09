import "server-only";
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import {
  averageRate,
  lastBusinessDay,
  monthsBetween,
  rateWindow,
  salaryArs,
} from "@/lib/salary";
import { getDb } from "@/server/db";
import { salaryPlan, transaction } from "@/server/db/schema";
import { argentineHolidays, bnaBuyQuotes } from "@/server/providers/bna";

const ref = (planId: string, month: string) => `salary:${planId}:${month}`;

/**
 * Records the salary of every pay month whose payday has arrived. The window
 * always closes (the 15th) before payday, so the rate is final by then.
 * Idempotent: the (user, external_ref) unique key blocks a second insert.
 */
export async function accrueSalary(today: string) {
  const db = getDb();
  const plans = await db
    .select()
    .from(salaryPlan)
    .where(eq(salaryPlan.isActive, true));
  const result = { created: 0, failed: [] as string[] };
  if (!plans.length) return result;

  const thisMonth = today.slice(0, 7);
  const first = plans.map((p) => p.startMonth).sort()[0];
  const years = [
    ...new Set(
      monthsBetween(first, thisMonth).map((m) => Number(m.slice(0, 4))),
    ),
  ];
  // One year before the first month too: its window starts in the prior year.
  const [quotes, holidays] = await Promise.all([
    bnaBuyQuotes(),
    argentineHolidays([Math.min(...years) - 1, ...years]),
  ]);

  for (const plan of plans) {
    for (const month of monthsBetween(plan.startMonth, thisMonth)) {
      const payday = lastBusinessDay(month, holidays);
      if (payday > today) continue;
      const { from, to } = rateWindow(month);
      const avg = averageRate(quotes, holidays, from, to);
      if (!avg) {
        result.failed.push(
          `${plan.name} ${month}: no quotes in ${from}..${to}`,
        );
        continue;
      }
      const amount = salaryArs(plan.grossUsd, avg.rate);
      const inserted = await db
        .insert(transaction)
        .values({
          userId: plan.userId,
          date: payday,
          accountId: plan.accountId,
          categoryId: plan.categoryId,
          amount: amount.toFixed(),
          currency: "ARS",
          description: `${plan.name} ${month}: ${new Decimal(plan.grossUsd).toFixed(0)} USD x ${avg.rate.toFixed(4)} (BNA buy, ${avg.days} days, ${from}..${to})`,
          externalRef: ref(plan.id, month),
        })
        .onConflictDoNothing()
        .returning({ id: transaction.id });
      result.created += inserted.length;
    }
  }
  return result;
}
