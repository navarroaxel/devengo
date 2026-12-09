import "server-only";
import { eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { getDb } from "@/server/db";
import {
  bill,
  billOccurrence,
  category,
  financeAccount,
  instrument,
  investmentTxn,
  netWorthSnapshot,
  transaction,
  transfer,
} from "@/server/db/schema";

// Everything the user owns. Auth tables, sessions and the ICS token are excluded on purpose.
const OWNED = {
  accounts: financeAccount,
  categories: category,
  transactions: transaction,
  transfers: transfer,
  bills: bill,
  bill_occurrences: billOccurrence,
  instruments: instrument,
  investment_txns: investmentTxn,
  net_worth_snapshots: netWorthSnapshot,
} as const;

export type ExportTable = keyof typeof OWNED;
export const EXPORT_TABLES = Object.keys(OWNED) as ExportTable[];

export async function exportTable(userId: string, name: ExportTable) {
  const t = OWNED[name] as PgTable & { userId: Parameters<typeof eq>[0] };
  return getDb().select().from(t).where(eq(t.userId, userId)) as Promise<
    Record<string, unknown>[]
  >;
}

export async function exportAll(userId: string) {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const name of EXPORT_TABLES) out[name] = await exportTable(userId, name);
  return out;
}
