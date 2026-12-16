import "server-only";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { escapeLike } from "@/lib/search";
import { getDb } from "@/server/db";
import { bill, instrument, transaction } from "@/server/db/schema";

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
  instruments: { id: string; symbol: string; name: string }[];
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
  return { transactions, bills, instruments };
}
