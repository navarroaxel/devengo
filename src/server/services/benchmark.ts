import { eq } from "drizzle-orm";
import { isSeriesFresh, type Close } from "@/lib/investments/benchmark";
import { getDb } from "@/server/db";
import { benchmarkSeries } from "@/server/db/schema";
import { yahooAdjustedHistory } from "@/server/providers/yahoo";

/** SPY's dividend-adjusted close: the S&P 500 as someone could actually hold it. */
export const BENCHMARK_SYMBOL = "SPY";

async function fetchAndStore(symbol: string, from: string, today: string) {
  const closes = await yahooAdjustedHistory(symbol, from);
  if (closes.length === 0) throw new Error(`yahoo ${symbol} sent no closes`);
  const row = { symbol, fromDate: from, fetchedOn: today, closes };
  await getDb()
    .insert(benchmarkSeries)
    .values(row)
    .onConflictDoUpdate({
      target: benchmarkSeries.symbol,
      set: { ...row, updatedAt: new Date() },
    });
  return closes;
}

/**
 * The benchmark's adjusted closes from `from` on. Served from the database
 * and fetched again at most once a day, or when an earlier start is needed.
 * If Yahoo fails, yesterday's series is still good enough to compare with,
 * so the stored one is returned; null only when there is nothing stored.
 */
export async function benchmarkCloses(
  from: string,
  today: string,
  symbol = BENCHMARK_SYMBOL,
): Promise<Close[] | null> {
  const [stored] = await getDb()
    .select()
    .from(benchmarkSeries)
    .where(eq(benchmarkSeries.symbol, symbol));
  if (stored && isSeriesFresh(stored, from, today)) return stored.closes;
  try {
    // Never shrink the stored range: another view may need the older start.
    const start = stored && stored.fromDate < from ? stored.fromDate : from;
    return await fetchAndStore(symbol, start, today);
  } catch (error) {
    console.error("benchmark history failed:", (error as Error).message);
    return stored?.closes ?? null;
  }
}

/** Cron: refreshes every stored series so page views don't wait on Yahoo. */
export async function refreshBenchmarks(today: string) {
  const rows = await getDb()
    .select({
      symbol: benchmarkSeries.symbol,
      fromDate: benchmarkSeries.fromDate,
    })
    .from(benchmarkSeries);
  const failed: string[] = [];
  for (const r of rows) {
    try {
      await fetchAndStore(r.symbol, r.fromDate, today);
    } catch (error) {
      failed.push(r.symbol);
      console.error("benchmark refresh failed:", (error as Error).message);
    }
  }
  return { series: rows.length, failed };
}
