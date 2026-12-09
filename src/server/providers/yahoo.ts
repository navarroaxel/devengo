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
        else console.error("yahoo latest failed:", (s.reason as Error).message);
      }
    }
    return out;
  },
  async history(i) {
    return toQuotes(i, await fetchChart(i.providerSymbols.yahoo!, "10y"));
  },
};
