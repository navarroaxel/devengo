import "server-only";
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import type { RateType } from "@/lib/schemas/fx";
import { getDb } from "@/server/db";
import { fxRate } from "@/server/db/schema";
import { convert, type RateLookup } from "./fx";
import type { FxQuote } from "@/server/providers/fx-provider";

export const dbRateLookup: RateLookup = async (date, rateType) => {
  const [row] = await getDb()
    .select({ rate: fxRate.rate })
    .from(fxRate)
    .where(
      and(
        eq(fxRate.base, "USD"),
        eq(fxRate.quote, "ARS"),
        eq(fxRate.rateType, rateType),
        lte(fxRate.date, date),
      ),
    )
    .orderBy(desc(fxRate.date))
    .limit(1);
  return row?.rate ?? null;
};

export function convertAmount(
  amount: Decimal.Value,
  from: string,
  to: string,
  date: string,
  rateType: RateType,
) {
  return convert(amount, from, to, date, rateType, dbRateLookup);
}

/** Idempotent: re-running for the same day overwrites with the latest value. */
export async function upsertQuotes(quotes: FxQuote[]) {
  const CHUNK = 1000;
  for (let i = 0; i < quotes.length; i += CHUNK) {
    const rows = quotes.slice(i, i + CHUNK).map((q) => ({
      date: q.date,
      base: "USD",
      quote: "ARS",
      rateType: q.rateType,
      rate: q.rate,
      source: q.source,
    }));
    await getDb()
      .insert(fxRate)
      .values(rows)
      .onConflictDoUpdate({
        target: [fxRate.date, fxRate.base, fxRate.quote, fxRate.rateType],
        set: {
          rate: sqlExcluded("rate"),
          source: sqlExcluded("source"),
          updatedAt: new Date(),
        },
      });
  }
}

function sqlExcluded(col: string) {
  return sql.raw(`excluded."${col}"`);
}

/**
 * Loads every `rateType` rate up to `upTo` once and answers lookups in memory
 * (latest rate on or before the date). For batch conversions.
 */
export async function loadRateTable(
  rateType: RateType,
  upTo: string,
): Promise<RateLookup> {
  const rows = await getDb()
    .select({ date: fxRate.date, rate: fxRate.rate })
    .from(fxRate)
    .where(
      and(
        eq(fxRate.base, "USD"),
        eq(fxRate.quote, "ARS"),
        eq(fxRate.rateType, rateType),
        lte(fxRate.date, upTo),
      ),
    )
    .orderBy(asc(fxRate.date));
  return async (date, type) => {
    if (type !== rateType) return null;
    let lo = 0;
    let hi = rows.length - 1;
    let found: string | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].date <= date) {
        found = rows[mid].rate;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found;
  };
}

export interface LatestRate {
  rateType: RateType;
  date: string;
  rate: string;
  /** The quote before it, for the day-over-day change. */
  prevRate: string | null;
}

/** The latest USD/ARS quote of each type on or before `upTo`, plus the prior one. */
export async function latestRates(
  rateTypes: readonly RateType[],
  upTo: string,
): Promise<LatestRate[]> {
  const out = await Promise.all(
    rateTypes.map(async (rateType): Promise<LatestRate | null> => {
      const rows = await getDb()
        .select({ date: fxRate.date, rate: fxRate.rate })
        .from(fxRate)
        .where(
          and(
            eq(fxRate.base, "USD"),
            eq(fxRate.quote, "ARS"),
            eq(fxRate.rateType, rateType),
            lte(fxRate.date, upTo),
          ),
        )
        .orderBy(desc(fxRate.date))
        .limit(2);
      if (!rows[0]) return null;
      return {
        rateType,
        date: rows[0].date,
        rate: rows[0].rate,
        prevRate: (rows[1] as { rate: string } | undefined)?.rate ?? null,
      };
    }),
  );
  return out.filter((r): r is LatestRate => r !== null);
}
