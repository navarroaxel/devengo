import { and, eq, gte, like, lt, sql } from "drizzle-orm";
import { addMonths } from "@/lib/dates";
import { installmentPlans } from "@/lib/installments";
import { getDb } from "@/server/db";
import { financeAccount, transaction } from "@/server/db/schema";

// The importer accepts plans of up to 99 instalments, so go back that far:
// an older purchase can still have charges to come.
const LOOKBACK_MONTHS = 99;

/**
 * Purchases in instalments with charges still to come, read from the
 * expenses whose description ends in "(n/m)" (how the card statement
 * importer writes them). Also returns the date of the latest such charge,
 * which tells how fresh the projection is.
 */
export async function pendingInstallments(userId: string, today: string) {
  const currentMonth = today.slice(0, 7);
  const db = getDb();
  const [rows, activity] = await Promise.all([
    db
      .select({
        date: transaction.date,
        description: transaction.description,
        amount: transaction.amount,
        currency: transaction.currency,
        accountId: transaction.accountId,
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
      ),
    // Newest statement-imported expense per card, instalment or not: a
    // statement with only ordinary purchases still proves the card was
    // imported that far. Manual entries and transfers prove nothing.
    db
      .select({
        accountId: transaction.accountId,
        last: sql<string>`max(${transaction.date})`,
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.userId, userId),
          lt(transaction.amount, "0"),
          like(transaction.externalRef, "card:%"),
          sql`${transaction.date} <= ${today}`,
        ),
      )
      .groupBy(transaction.accountId),
  ]);
  const lastCharge = rows.reduce<string | null>(
    (m, r) => (m === null || r.date > m ? r.date : m),
    null,
  );
  const coverage = new Map(
    activity.map((a) => [a.accountId, a.last.slice(0, 7)]),
  );
  return { plans: installmentPlans(rows, currentMonth, coverage), lastCharge };
}
