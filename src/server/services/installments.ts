import { and, eq, gte, lt, sql } from "drizzle-orm";
import { addMonths } from "@/lib/dates";
import { installmentPlans } from "@/lib/installments";
import { getDb } from "@/server/db";
import { financeAccount, transaction } from "@/server/db/schema";

// No plan runs longer than this, so older charges cannot have anything pending.
const LOOKBACK_MONTHS = 36;

/**
 * Purchases in instalments with charges still to come, read from the
 * expenses whose description ends in "(n/m)" (how the card statement
 * importer writes them). Also returns the date of the latest such charge,
 * which tells how fresh the projection is.
 */
export async function pendingInstallments(userId: string, today: string) {
  const currentMonth = today.slice(0, 7);
  const rows = await getDb()
    .select({
      date: transaction.date,
      description: transaction.description,
      amount: transaction.amount,
      currency: transaction.currency,
      account: financeAccount.name,
    })
    .from(transaction)
    .innerJoin(financeAccount, eq(financeAccount.id, transaction.accountId))
    .where(
      and(
        eq(transaction.userId, userId),
        gte(
          transaction.date,
          `${addMonths(currentMonth, -LOOKBACK_MONTHS)}-01`,
        ),
        lt(transaction.amount, "0"),
        sql`${transaction.description} ~ '\\(\\d{1,2}/\\d{1,2}\\)$'`,
      ),
    );
  const lastCharge = rows.reduce<string | null>(
    (m, r) => (m === null || r.date > m ? r.date : m),
    null,
  );
  return { plans: installmentPlans(rows, currentMonth), lastCharge };
}
