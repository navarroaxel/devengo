import { z } from "zod";
import type {
  InstrumentRef,
  PriceProvider,
  PriceQuote,
} from "./price-provider";

const simpleSchema = z.record(
  z.string(),
  z.object({ usd: z.number().optional() }),
);
const chartSchema = z.object({
  prices: z.array(z.tuple([z.number(), z.number()])),
});

/** Pure: /simple/price JSON -> coin id => USD price. */
export function parseSimplePrice(json: unknown): Map<string, string> {
  const m = new Map<string, string>();
  for (const [id, v] of Object.entries(simpleSchema.parse(json))) {
    if (v.usd != null && v.usd > 0) m.set(id, String(v.usd));
  }
  return m;
}

/** Pure: /market_chart JSON -> one close per UTC day (latest point wins). */
export function parseMarketChart(
  json: unknown,
): { date: string; close: string }[] {
  const byDate = new Map<string, string>();
  for (const [ts, price] of chartSchema.parse(json).prices) {
    if (price > 0)
      byDate.set(new Date(ts).toISOString().slice(0, 10), String(price));
  }
  return [...byDate].map(([date, close]) => ({ date, close }));
}

// Optional demo key raises the (low) anonymous rate limit.
const headers = (): HeadersInit =>
  process.env.COINGECKO_API_KEY
    ? { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY }
    : {};

async function get(path: string) {
  const res = await fetch(`https://api.coingecko.com/api/v3${path}`, {
    headers: headers(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`coingecko responded ${res.status}`);
  return res.json();
}

const quote = (i: InstrumentRef, date: string, close: string): PriceQuote => ({
  instrumentId: i.id,
  date,
  close,
  currency: i.currency,
  source: "coingecko",
});

const liveChangeSchema = z.record(
  z.string(),
  z.object({
    usd: z.number().optional(),
    usd_24h_change: z.number().nullable().optional(),
  }),
);

export interface CoinLive {
  id: string;
  /** USD per coin. */
  price: string;
  /** Rolling 24h change in percent. */
  changePct: string | null;
}

/** Pure: /simple/price?include_24hr_change JSON -> one entry per coin with a price. */
export function parseLiveChange(json: unknown): CoinLive[] {
  return Object.entries(liveChangeSchema.parse(json)).flatMap(([id, v]) =>
    v.usd != null && v.usd > 0
      ? [
          {
            id,
            price: String(v.usd),
            changePct:
              v.usd_24h_change != null ? String(v.usd_24h_change) : null,
          },
        ]
      : [],
  );
}

/** Live USD price and 24h change of the given coin ids; USD is treated as USDT. */
export async function coinGeckoLive(
  ids: readonly string[],
): Promise<CoinLive[]> {
  const res = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd&include_24hr_change=true`,
    {
      headers: headers(),
      // The anonymous tier is rate limited: reuse the answer for a minute.
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    },
  );
  if (!res.ok) throw new Error(`coingecko responded ${res.status}`);
  return parseLiveChange(await res.json());
}

export const coingecko: PriceProvider = {
  source: "coingecko",
  supports: (i) => !!i.providerSymbols.coingecko,
  async latest(instruments, today) {
    // One request covers every coin.
    const ids = [
      ...new Set(instruments.map((i) => i.providerSymbols.coingecko!)),
    ];
    const prices = parseSimplePrice(
      await get(
        `/simple/price?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd`,
      ),
    );
    return instruments.flatMap((i) => {
      const close = prices.get(i.providerSymbols.coingecko!);
      // Prices are USD: only valid for instruments quoted in USD.
      return close && i.currency === "USD" ? [quote(i, today, close)] : [];
    });
  },
  async history(i) {
    if (i.currency !== "USD") return [];
    // The free tier caps history at 365 days.
    const id = encodeURIComponent(i.providerSymbols.coingecko!);
    const rows = parseMarketChart(
      await get(
        `/coins/${id}/market_chart?vs_currency=usd&days=365&interval=daily`,
      ),
    );
    return rows.map((r) => quote(i, r.date, r.close));
  },
};
