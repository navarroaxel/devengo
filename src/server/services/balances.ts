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

/**
 * What an observation of an account is made of: its balance and a mark of the
 * movements behind it (how many, and when the latest was written). Two
 * requests that saw the account in the same state share the mark; any movement
 * that counts towards today's balance, added or removed since, changes it.
 * Movements dated after `today`, or in another currency than the account's, do
 * not count: they leave the balance alone, so they must not make two requests
 * that saw the same balance look different.
 */
async function accountMark(
  userId: string,
  accountId: string,
  currency: string,
  today: string,
) {
  const db = getDb();
  const [[moves], [invested]] = await Promise.all([
    db
      .select({
        n: sql<string>`count(*)`,
        latest: sql<string>`coalesce(max(${transaction.createdAt})::text, '')`,
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.userId, userId),
          eq(transaction.accountId, accountId),
          eq(transaction.currency, currency),
          lte(transaction.date, today),
        ),
      ),
    db
      .select({
        n: sql<string>`count(*)`,
        latest: sql<string>`coalesce(max(${investmentTxn.createdAt})::text, '')`,
      })
      .from(investmentTxn)
      .where(
        and(
          eq(investmentTxn.userId, userId),
          eq(investmentTxn.accountId, accountId),
          eq(investmentTxn.currency, currency),
          lte(investmentTxn.date, today),
        ),
      ),
  ]);
  return `${moves.n}:${moves.latest}:${invested.n}:${invested.latest}`;
}

export type AdjustResult =
  | { ok: true; difference: string }
  | { ok: false; error: "notFound" | "notAdjustable" | "stale" | "unchanged" };

/**
 * Records the difference between the balance the user was shown and the one
 * the account really holds, as a movement flagged as an adjustment. If the
 * balance (or the account's currency) moved since it was shown, nothing is
 * written: the user must see the new figure before correcting it.
 *
 * Two requests that saw the same state would both pass that check. Neon over
 * HTTP has no transaction to serialize them, so the movement carries a
 * reference built from what was observed, and the unique (user, reference)
 * index lets only the first through: the other reports `stale`.
 */
export async function adjustBalanceRow(
  userId: string,
  v: {
    accountId: string;
    currency: string;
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
  // An empty account has a zero balance in any currency: the figure the user
  // typed was in the one they were shown.
  if (account.currency !== v.currency) return { ok: false, error: "stale" };

  const mark = await accountMark(userId, account.id, account.currency, v.date);
  const current = (await accountBalances(userId, v.date)).get(account.id);
  if (!new Decimal(v.calculated).eq(current ?? 0))
    return { ok: false, error: "stale" };

  const diff = adjustmentFor(current ?? 0, v.actual);
  if (!diff) return { ok: false, error: "unchanged" };

  const inserted = await db
    .insert(transaction)
    .values({
      userId,
      date: v.date,
      accountId: account.id,
      categoryId: null,
      amount: diff.toFixed(),
      currency: account.currency,
      description: v.description,
      isAdjustment: true,
      externalRef: `adjust:${account.id}:${new Decimal(v.calculated).toFixed()}:${mark}`,
    })
    .onConflictDoNothing()
    .returning({ id: transaction.id });
  if (inserted.length === 0) return { ok: false, error: "stale" };
  return { ok: true, difference: diff.toFixed() };
}
