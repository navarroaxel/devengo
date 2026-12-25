import "server-only";
import Decimal from "decimal.js";
import { and, eq, lte, sql } from "drizzle-orm";
import { adjustmentFor, isAdjustable } from "@/lib/balance";
import { getDb } from "@/server/db";
import { financeAccount, investmentTxn, transaction } from "@/server/db/schema";

/**
 * What each account holds in its own currency on `today`: the sum of its
 * movements plus the cash its investments moved, which is how net worth counts
 * it too. Keyed by account id.
 */
export async function accountBalances(userId: string, today: string) {
  const db = getDb();
  const [moves, invested] = await Promise.all([
    db
      .select({
        accountId: transaction.accountId,
        total: sql<string>`coalesce(sum(${transaction.amount}), 0)`,
      })
      .from(transaction)
      .innerJoin(
        financeAccount,
        and(
          eq(financeAccount.id, transaction.accountId),
          eq(financeAccount.currency, transaction.currency),
        ),
      )
      .where(and(eq(transaction.userId, userId), lte(transaction.date, today)))
      .groupBy(transaction.accountId),
    db
      .select({
        accountId: investmentTxn.accountId,
        total: sql<string>`coalesce(sum(${investmentTxn.amount}), 0)`,
      })
      .from(investmentTxn)
      .innerJoin(
        financeAccount,
        and(
          eq(financeAccount.id, investmentTxn.accountId),
          eq(financeAccount.currency, investmentTxn.currency),
        ),
      )
      .where(
        and(eq(investmentTxn.userId, userId), lte(investmentTxn.date, today)),
      )
      .groupBy(investmentTxn.accountId),
  ]);
  const out = new Map<string, Decimal>();
  for (const r of [...moves, ...invested])
    out.set(
      r.accountId,
      (out.get(r.accountId) ?? new Decimal(0)).plus(r.total),
    );
  return out;
}

export type AdjustResult =
  | { ok: true; difference: string }
  | { ok: false; error: "notFound" | "notAdjustable" | "stale" | "unchanged" };

/**
 * Records the difference between the balance the user was shown and the one
 * the account really holds, as a movement flagged as an adjustment. If the
 * balance moved since it was shown, nothing is written: the user must see the
 * new figure before correcting it.
 */
export async function adjustBalanceRow(
  userId: string,
  v: {
    accountId: string;
    calculated: Decimal.Value;
    actual: Decimal.Value;
    date: string;
    description: string;
  },
): Promise<AdjustResult> {
  const db = getDb();
  const [account] = await db
    .select()
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.id, v.accountId),
        eq(financeAccount.userId, userId),
      ),
    );
  if (!account) return { ok: false, error: "notFound" };
  if (!isAdjustable(account.type)) return { ok: false, error: "notAdjustable" };

  const current = (await accountBalances(userId, v.date)).get(account.id);
  if (!new Decimal(v.calculated).eq(current ?? 0))
    return { ok: false, error: "stale" };

  const diff = adjustmentFor(current ?? 0, v.actual);
  if (!diff) return { ok: false, error: "unchanged" };

  await db.insert(transaction).values({
    userId,
    date: v.date,
    accountId: account.id,
    categoryId: null,
    amount: diff.toFixed(),
    currency: account.currency,
    description: v.description,
    isAdjustment: true,
  });
  return { ok: true, difference: diff.toFixed() };
}
