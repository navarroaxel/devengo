import "server-only";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { underlying } from "@/lib/investments/exposure";
import { escapeLike } from "@/lib/search";
import { getDb } from "@/server/db";
import {
  bill,
  instrument,
  investmentTxn,
  transaction,
} from "@/server/db/schema";

const LIMIT = 5;

export interface SearchResults {
  transactions: {
    id: string;
    date: string;
    description: string;
    amount: string;
    currency: string;
  }[];
  bills: { id: string; name: string }[];
  /** `held`: the asset page exists only while there is a position. */
  instruments: { id: string; symbol: string; name: string; held: boolean }[];
}

/** Small per-type result sets for the command palette; always scoped to the user. */
export async function searchAll(
  userId: string,
  q: string,
): Promise<SearchResults> {
  const db = getDb();
  const like = `%${escapeLike(q)}%`;
  const [transactions, bills, instruments] = await Promise.all([
    db
      .select({
        id: transaction.id,
        date: transaction.date,
        description: transaction.description,
        amount: transaction.amount,
        currency: transaction.currency,
      })
      .from(transaction)
      .where(
        and(
          eq(transaction.userId, userId),
          ilike(transaction.description, like),
        ),
      )
      .orderBy(desc(transaction.date), desc(transaction.createdAt))
      .limit(LIMIT),
    db
      .select({ id: bill.id, name: bill.name })
      .from(bill)
      .where(and(eq(bill.userId, userId), ilike(bill.name, like)))
      .limit(LIMIT),
    db
      .select({
        id: instrument.id,
        symbol: instrument.symbol,
        name: instrument.name,
      })
      .from(instrument)
      .where(
        and(
          eq(instrument.userId, userId),
          or(ilike(instrument.symbol, like), ilike(instrument.name, like)),
        ),
      )
      .limit(LIMIT),
  ]);
  const held = instruments.length ? await heldAssets(userId) : new Set();
  return {
    transactions,
    bills,
    instruments: instruments.map((i) => ({
      ...i,
      held: held.has(underlying(i.symbol).toUpperCase()),
    })),
  };
}

/**
 * Asset-page keys (SPY covers SPY.AR) with a position left. Same arithmetic as
 * the lots: buys and in-kind interest in, sells out; the page 404s without one.
 */
async function heldAssets(userId: string): Promise<Set<string>> {
  const rows = await getDb()
    .select({ symbol: instrument.symbol })
    .from(investmentTxn)
    .innerJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
    .where(eq(investmentTxn.userId, userId))
    .groupBy(instrument.id, instrument.symbol)
    .having(
      sql`sum(case when ${investmentTxn.type} in ('buy', 'interest') then coalesce(${investmentTxn.quantity}, 0) when ${investmentTxn.type} = 'sell' then -coalesce(${investmentTxn.quantity}, 0) else 0 end) > 0`,
    );
  return new Set(rows.map((r) => underlying(r.symbol).toUpperCase()));
}
