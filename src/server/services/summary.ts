import Decimal from "decimal.js";
import type { RateLookup } from "./fx";
import { convert } from "./fx";

export interface SummaryTx {
  date: string;
  amount: string; // signed
  currency: string;
  categoryId: string | null;
}

export interface Bucket {
  income: Decimal;
  expense: Decimal; // positive magnitude
}

export interface Summary {
  ars: Bucket;
  usd: Bucket;
  /** Per category: totals in both display currencies. */
  byCategory: Map<string | null, { ars: Bucket; usd: Bucket }>;
  /** Transactions that could not be converted (missing rate/currency). */
  unconverted: number;
}

const empty = (): Bucket => ({
  income: new Decimal(0),
  expense: new Decimal(0),
});

function add(b: Bucket, v: Decimal) {
  if (v.isNegative()) b.expense = b.expense.plus(v.abs());
  else b.income = b.income.plus(v);
}

/** Totals in ARS and USD (using `rateType` on each transaction's date). */
export async function summarize(
  txs: SummaryTx[],
  lookup: RateLookup,
  rateType: "mep" | "oficial" | "ccl" | "blue" | "crypto" = "mep",
): Promise<Summary> {
  const s: Summary = {
    ars: empty(),
    usd: empty(),
    byCategory: new Map(),
    unconverted: 0,
  };
  for (const t of txs) {
    try {
      const [ars, usd] = await Promise.all([
        convert(t.amount, t.currency, "ARS", t.date, rateType, lookup),
        convert(t.amount, t.currency, "USD", t.date, rateType, lookup),
      ]);
      add(s.ars, ars);
      add(s.usd, usd);
      let c = s.byCategory.get(t.categoryId);
      if (!c)
        s.byCategory.set(t.categoryId, (c = { ars: empty(), usd: empty() }));
      add(c.ars, ars);
      add(c.usd, usd);
    } catch {
      s.unconverted++;
    }
  }
  return s;
}
