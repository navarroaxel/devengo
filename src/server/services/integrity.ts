import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { addDays } from "@/lib/bills/recurrence";
import { checkLedger, type Finding } from "@/lib/integrity";
import { getDb } from "@/server/db";
import { financeAccount, transaction, transfer } from "@/server/db/schema";

/** How far back to look: old enough to catch a forgotten month, short enough to stay quiet. */
export const HEALTH_WINDOW_DAYS = 120;

/** Findings over the recent ledger, newest first, with the accounts they name. */
export async function ledgerHealth(userId: string, today: string) {
  const db = getDb();
  const [accounts, txns] = await Promise.all([
    db
      .select({
        id: financeAccount.id,
        name: financeAccount.name,
        type: financeAccount.type,
        currency: financeAccount.currency,
      })
      .from(financeAccount)
      .where(eq(financeAccount.userId, userId)),
    db
      .select({
        id: transaction.id,
        accountId: transaction.accountId,
        date: transaction.date,
        amount: transaction.amount,
        currency: transaction.currency,
        description: transaction.description,
        externalRef: transaction.externalRef,
        isAdjustment: transaction.isAdjustment,
        // `"transaction"."id"` is written out: in a one-table select Drizzle drops
        // the qualifier from `${transaction.id}`, and inside the subquery a bare
        // "id" would mean transfer.id.
        isTransferLeg: sql<boolean>`exists (select 1 from ${transfer} where ${transfer.fromTransactionId} = "transaction"."id" or ${transfer.toTransactionId} = "transaction"."id")`,
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.userId, userId),
          gte(transaction.date, addDays(today, -HEALTH_WINDOW_DAYS)),
        ),
      ),
  ]);
  const findings: Finding[] = checkLedger(txns, accounts);
  return { findings, accounts };
}
