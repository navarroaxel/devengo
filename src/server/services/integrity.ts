import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import { addDays } from "@/lib/bills/recurrence";
import { checkLedger, type Finding } from "@/lib/integrity";
import { getDb } from "@/server/db";
import { financeAccount, transaction, transfer } from "@/server/db/schema";

/** How far back to look: old enough to catch a forgotten month, short enough to stay quiet. */
export const HEALTH_WINDOW_DAYS = 120;

/** Findings over the recent ledger, newest first, with the accounts they name. */
export async function ledgerHealth(userId: string, today: string) {
  const db = getDb();
  const [accounts, txns, legs] = await Promise.all([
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
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.userId, userId),
          gte(transaction.date, addDays(today, -HEALTH_WINDOW_DAYS)),
          // Future-dated entries (a planned expense) are not "recent".
          lte(transaction.date, today),
        ),
      ),
    // The user's transfer legs, read once: an EXISTS per movement would scan
    // the transfer table, which has no index on its leg columns.
    db
      .select({
        from: transfer.fromTransactionId,
        to: transfer.toTransactionId,
      })
      .from(transfer)
      .where(eq(transfer.userId, userId)),
  ]);
  const legIds = new Set(legs.flatMap((l) => [l.from, l.to]));
  const findings: Finding[] = checkLedger(
    txns.map((t) => ({ ...t, isTransferLeg: legIds.has(t.id) })),
    accounts,
  );
  return { findings, accounts };
}
