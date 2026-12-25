import { z } from "zod";
import type {
  InstrumentRef,
  PriceProvider,
  PriceQuote,
} from "./price-provider";

const chartSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({ gmtoffset: z.number().optional() }),
          timestamp: z.array(z.number()).optional(),
          indicators: z.object({
            quote: z.array(z.object({ close: z.array(z.number().nullable()) })),
          }),
        }),
      )
      .nullable(),
  }),
});

/** Pure: Yahoo chart JSON -> [{date, close}], dated in the exchange's timezone. */
export function parseYahooChart(
  json: unknown,
): { date: string; close: string }[] {
  const res = chartSchema.parse(json).chart.result?.[0];
  if (!res?.timestamp) return [];
  const offset = res.meta.gmtoffset ?? 0;
  const closes = res.indicators.quote[0]?.close ?? [];
  const out: { date: string; close: string }[] = [];
  res.timestamp.forEach((ts, i) => {
    const c = closes[i];
    if (c == null || c <= 0) return;
    out.push({
      date: new Date((ts + offset) * 1000).toISOString().slice(0, 10),
      close: String(c),
    });
  });
  // The last candle can share a date with the previous one; keep the latest.
  return [...new Map(out.map((q) => [q.date, q])).values()];
}

const profileSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            instrumentType: z.string().optional(),
            fullExchangeName: z.string().optional(),
            longName: z.string().optional(),
            shortName: z.string().optional(),
            currency: z.string().optional(),
          }),
        }),
      )
      .nullable(),
  }),
});

export interface YahooProfile {
  name: string;
  type: "stock" | "etf";
  market: string;
  currency: string;
}

/** Pure: Yahoo chart JSON -> what an instrument needs, or null if it isn't a stock or ETF. */
export function parseYahooProfile(json: unknown): YahooProfile | null {
  const meta = profileSchema.parse(json).chart.result?.[0]?.meta;
  if (!meta?.currency) return null;
  const type =
    meta.instrumentType === "ETF"
      ? "etf"
      : meta.instrumentType === "EQUITY"
        ? "stock"
        : null;
  const name = meta.longName ?? meta.shortName;
  if (!type || !name) return null;
  // "NYSEArca" -> "NYSEARCA", like the instruments already stored.
  const market = (meta.fullExchangeName ?? "")
    .replace(/\s+/g, "")
    .toUpperCase();
  return { name, type, market: market || "NYSE", currency: meta.currency };
}

/** Name, type and exchange Yahoo has for a ticker; null when unknown. */
export async function yahooProfile(
  symbol: string,
): Promise<YahooProfile | null> {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`,
    { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" },
  );
  if (!res.ok) return null;
  return parseYahooProfile(await res.json());
}

const adjustedSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({ gmtoffset: z.number().optional() }),
          timestamp: z.array(z.number()).optional(),
          indicators: z.object({
            quote: z.array(z.object({ close: z.array(z.number().nullable()) })),
            adjclose: z
              .array(z.object({ adjclose: z.array(z.number().nullable()) }))
              .optional(),
          }),
        }),
      )
      .nullable(),
  }),
});

/**
 * Pure: Yahoo chart JSON -> closes adjusted for dividends and splits, so the
 * series behaves like a total-return index. Never mixes bases: without an
 * adjusted series there is nothing to return (a plain close would leave the
 * dividends out), and a session with no adjusted close is skipped.
 */
export function parseYahooAdjusted(
  json: unknown,
): { date: string; close: string }[] {
  const res = adjustedSchema.parse(json).chart.result?.[0];
  if (!res?.timestamp) return [];
  const offset = res.meta.gmtoffset ?? 0;
  const adjusted = res.indicators.adjclose?.[0]?.adjclose;
  // Null entries are sessions with no close and are skipped; arrays of
  // different lengths mean the answer is cut short, which pairs closes with
  // the wrong dates.
  if (!adjusted || adjusted.length !== res.timestamp.length) return [];
  const out = new Map<string, { date: string; close: string }>();
  res.timestamp.forEach((ts, i) => {
    const c = adjusted[i];
    if (c == null || c <= 0) return;
    const date = new Date((ts + offset) * 1000).toISOString().slice(0, 10);
    out.set(date, { date, close: String(c) });
  });
  return [...out.values()];
}

/** Adjusted daily closes of a ticker from `from` (YYYY-MM-DD) until now. */
export async function yahooAdjustedHistory(symbol: string, from: string) {
  // A week of margin so the first date has a session on or before it.
  const period1 = Math.floor(Date.parse(from) / 1000) - 7 * 86_400;
  const period2 = Math.floor(Date.now() / 1000) + 86_400;
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&events=div%2Csplit`,
    {
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!res.ok) throw new Error(`yahoo ${symbol} responded ${res.status}`);
  return parseYahooAdjusted(await res.json());
}

async function fetchChart(symbol: string, range: string) {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`,
    { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" },
  );
  if (!res.ok) throw new Error(`yahoo ${symbol} responded ${res.status}`);
  return parseYahooChart(await res.json());
}

const toQuotes = (
  i: InstrumentRef,
  rows: { date: string; close: string }[],
): PriceQuote[] =>
  rows.map((r) => ({
    instrumentId: i.id,
    date: r.date,
    close: r.close,
    currency: i.currency,
    source: "yahoo",
  }));

export const yahoo: PriceProvider = {
  source: "yahoo",
  supports: (i) => !!i.providerSymbols.yahoo,
  async latest(instruments) {
    const out: PriceQuote[] = [];
    let failures = 0;
    let lastError = "";
    // Small batches keep us polite with an unofficial endpoint.
    for (let k = 0; k < instruments.length; k += 5) {
      const batch = instruments.slice(k, k + 5);
      const settled = await Promise.allSettled(
        batch.map(async (i) =>
          toQuotes(i, await fetchChart(i.providerSymbols.yahoo!, "5d")),
        ),
      );
      for (const s of settled) {
        if (s.status === "fulfilled") out.push(...s.value);
        else {
          failures++;
          lastError = (s.reason as Error).message;
          console.error("yahoo latest failed:", lastError);
        }
      }
    }
    // One ticker failing (delisted, renamed) is skipped. All of them failing
    // is an outage, which must not look like a refresh with nothing to do.
    if (instruments.length > 0 && failures === instruments.length)
      throw new Error(`yahoo failed for every instrument: ${lastError}`);
    return out;
  },
  async history(i) {
    return toQuotes(i, await fetchChart(i.providerSymbols.yahoo!, "10y"));
  },
};

const metaSchema = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({
            regularMarketPrice: z.number(),
            chartPreviousClose: z.number().optional(),
            currency: z.string().optional(),
            shortName: z.string().optional(),
            longName: z.string().optional(),
          }),
        }),
      )
      .nullable(),
  }),
});

export interface LiveQuote {
  symbol: string;
  price: string;
  /** Close of the previous session, for the day's move. */
  previousClose: string | null;
  /** Currency the price is quoted in (not always USD: GGAL.BA is ARS). */
  currency: string | null;
  /** The instrument's display name, when Yahoo has one. */
  name: string | null;
}

/** Pure: Yahoo chart JSON -> the live price and previous close from its meta. */
export function parseYahooMeta(
  symbol: string,
  json: unknown,
): LiveQuote | null {
  const meta = metaSchema.parse(json).chart.result?.[0]?.meta;
  if (!meta || meta.regularMarketPrice <= 0) return null;
  return {
    symbol,
    price: String(meta.regularMarketPrice),
    previousClose: meta.chartPreviousClose
      ? String(meta.chartPreviousClose)
      : null,
    currency: meta.currency ?? null,
    name: meta.shortName ?? meta.longName ?? null,
  };
}

/** Live price of each symbol (one short request each). Failures are dropped. */
export async function yahooLiveQuotes(
  symbols: readonly string[],
): Promise<LiveQuote[]> {
  const settled = await Promise.allSettled(
    symbols.map(async (symbol) => {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`,
        {
          headers: { "User-Agent": "Mozilla/5.0" },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        },
      );
      if (!res.ok) throw new Error(`yahoo ${symbol} responded ${res.status}`);
      return parseYahooMeta(symbol, await res.json());
    }),
  );
  return settled.flatMap((s) =>
    s.status === "fulfilled" && s.value ? [s.value] : [],
  );
}
