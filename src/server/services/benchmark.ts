import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import {
  isCompleteSeries,
  isSeriesFresh,
  type Close,
} from "@/lib/investments/benchmark";
import { getDb } from "@/server/db";
import { benchmarkSeries } from "@/server/db/schema";
import { yahooAdjustedHistory } from "@/server/providers/yahoo";

/** SPY's dividend-adjusted close: the S&P 500 as someone could actually hold it. */
export const BENCHMARK_SYMBOL = "SPY";
/** A fixed start, not anything derived from the user's own history. */
export const BENCHMARK_FROM = "2015-01-01";
/** How long a refresh holds the claim, and so how long a failure is not retried. */
const CLAIM_MS = 5 * 60_000;

type Stored = typeof benchmarkSeries.$inferSelect;

/**
 * A failing read is logged and told apart from a missing row: Yahoo is still
 * an option, but with no way to compare against what is stored nothing may be
 * written over it.
 */
async function readStored(
  symbol: string,
): Promise<{ row: Stored | undefined; readFailed: boolean }> {
  try {
    const [row] = await getDb()
      .select()
      .from(benchmarkSeries)
      .where(eq(benchmarkSeries.symbol, symbol));
    return { row, readFailed: false };
  } catch (error) {
    console.error("benchmark read failed:", (error as Error).message);
    return { row: undefined, readFailed: true };
  }
}

/**
 * Takes the right to refresh a stored series: one atomic update that only
 * succeeds if it is still stale and nobody else holds the claim. The losers
 * serve what is stored. A failed refresh leaves the claim to run out, which is
 * the pause before the next attempt.
 */
async function claim(symbol: string, from: string, today: string) {
  const now = new Date();
  const won = await getDb()
    .update(benchmarkSeries)
    .set({ retryAfter: new Date(now.getTime() + CLAIM_MS) })
    .where(
      and(
        eq(benchmarkSeries.symbol, symbol),
        or(
          isNull(benchmarkSeries.retryAfter),
          lt(benchmarkSeries.retryAfter, now),
        ),
        or(
          lt(benchmarkSeries.fetchedOn, today),
          gt(benchmarkSeries.fromDate, from),
        ),
      ),
    )
    .returning({ symbol: benchmarkSeries.symbol });
  return won.length > 0;
}

/**
 * First download of a symbol: creates its row as an empty placeholder holding
 * the claim, in one insert, so only one request goes to Yahoo. If that download
 * fails the placeholder stays, and its deadline is the pause before the next
 * attempt. Returns false when another request already created it.
 */
async function bootstrap(symbol: string, from: string) {
  const made = await getDb()
    .insert(benchmarkSeries)
    .values({
      symbol,
      fromDate: from,
      fetchedOn: "1970-01-01",
      closes: [],
      retryAfter: new Date(Date.now() + CLAIM_MS),
    })
    .onConflictDoNothing()
    .returning({ symbol: benchmarkSeries.symbol });
  return made.length > 0;
}

/** A placeholder has no closes: that is unavailable history, not an empty series. */
const usable = (stored: Stored | undefined) =>
  stored && stored.closes.length > 0 ? stored.closes : null;

/**
 * Downloads and stores the series. Throws when the download fails or is
 * incomplete (the stored one stays). If only the write fails, the closes are
 * still returned with the error, so a view can use them and the cron can
 * still report the failure.
 */
async function refresh(
  symbol: string,
  from: string,
  today: string,
  stored: Stored | undefined,
  persist = true,
): Promise<{ closes: Close[]; writeError: Error | null }> {
  // Never shrink the stored range: another view may need the older start.
  const start = stored && stored.fromDate < from ? stored.fromDate : from;
  const closes = await yahooAdjustedHistory(symbol, start);
  if (!isCompleteSeries(closes, stored?.closes ?? null, today, start))
    throw new Error(`yahoo ${symbol} sent an incomplete history`);
  // Unable to read what is stored, so unable to tell this is not a downgrade.
  if (!persist) return { closes, writeError: null };
  const row = {
    symbol,
    fromDate: start,
    fetchedOn: today,
    closes,
    retryAfter: null,
  };
  try {
    await getDb()
      .insert(benchmarkSeries)
      .values(row)
      .onConflictDoUpdate({
        target: benchmarkSeries.symbol,
        set: { ...row, updatedAt: new Date() },
      });
    return { closes, writeError: null };
  } catch (error) {
    return { closes, writeError: error as Error };
  }
}

/**
 * The benchmark's adjusted closes from `from` on. Served from the database
 * and downloaded again at most once a day (or when an earlier start is
 * needed), by one request at a time. If Yahoo fails the stored series is
 * returned: usable for a few days, after which the comparison drops it as too
 * old for the day asked. Null only when nothing was ever stored.
 */
export async function benchmarkCloses(
  from: string,
  today: string,
  symbol = BENCHMARK_SYMBOL,
): Promise<Close[] | null> {
  const { row: stored, readFailed } = await readStored(symbol);
  if (stored && isSeriesFresh(stored, from, today)) return stored.closes;
  // Only the request that wins the claim downloads; the rest serve what is
  // stored. With no row yet, the claim is creating it.
  if (stored) {
    if (!(await claim(symbol, from, today).catch(() => false)))
      return usable(stored);
  } else if (
    !readFailed &&
    !(await bootstrap(symbol, from).catch(() => true))
  ) {
    return usable((await readStored(symbol)).row);
  }
  try {
    // After a failed read the live answer is served but not stored.
    const { closes, writeError } = await refresh(
      symbol,
      from,
      today,
      stored,
      !readFailed,
    );
    if (writeError)
      console.error("benchmark write failed:", writeError.message);
    return closes;
  } catch (error) {
    console.error("benchmark history failed:", (error as Error).message);
    return usable(stored);
  }
}

/**
 * Cron: brings every stored series up to date, and seeds SPY when the table is
 * empty, so page views rarely wait on Yahoo. A series already fetched today
 * (by a view or an earlier run) is skipped.
 */
export async function refreshBenchmarks(today: string) {
  const rows = await getDb().select().from(benchmarkSeries);
  const targets: { symbol: string; from: string; stored?: Stored }[] = rows.map(
    (r) => ({ symbol: r.symbol, from: r.fromDate, stored: r }),
  );
  if (!rows.some((r) => r.symbol === BENCHMARK_SYMBOL))
    targets.push({ symbol: BENCHMARK_SYMBOL, from: BENCHMARK_FROM });
  const failed: string[] = [];
  let refreshed = 0;
  for (const t of targets) {
    if (t.stored && isSeriesFresh(t.stored, t.from, today)) continue;
    // Same claim as a view, so a view and the cron never both download.
    const won = t.stored
      ? await claim(t.symbol, t.from, today)
      : await bootstrap(t.symbol, t.from);
    if (!won) continue;
    try {
      const { writeError } = await refresh(t.symbol, t.from, today, t.stored);
      if (writeError) throw writeError;
      refreshed++;
    } catch (error) {
      failed.push(t.symbol);
      console.error("benchmark refresh failed:", (error as Error).message);
    }
  }
  return { series: targets.length, refreshed, failed };
}
