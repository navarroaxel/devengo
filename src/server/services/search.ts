import "server-only";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { underlying } from "@/lib/investments/exposure";
import { heldAssetKeys } from "@/lib/investments/held-assets";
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
  const held = instruments.length
    ? await heldAssets(
        userId,
        instruments.map((i) => i.symbol),
      )
    : new Set<string>();
  return {
    transactions,
    bills,
    instruments: instruments.map((i) => ({
      ...i,
      held: held.has(underlying(i.symbol).toUpperCase()),
    })),
  };
}

/** Positions of the listings behind these symbols, computed like the holdings. */
async function heldAssets(userId: string, symbols: string[]) {
  // SPY and SPY.AR are one asset page, so load both listings of each key.
  const candidates = [
    ...new Set(
      symbols.flatMap((s) => {
        const key = underlying(s).toUpperCase();
        return [key, `${key}.AR`];
      }),
    ),
  ];
  const rows = await getDb()
    .select({
      accountId: investmentTxn.accountId,
      instrumentId: instrument.id,
      symbol: instrument.symbol,
      divisor: instrument.priceDivisor,
      type: investmentTxn.type,
      date: investmentTxn.date,
      quantity: investmentTxn.quantity,
      price: investmentTxn.price,
      fees: investmentTxn.fees,
      amount: investmentTxn.amount,
    })
    .from(investmentTxn)
    .innerJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
    .where(
      and(
        eq(investmentTxn.userId, userId),
        inArray(sql`upper(${instrument.symbol})`, candidates),
      ),
    );
  return heldAssetKeys(rows);
}
