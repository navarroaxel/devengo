import { z } from "zod";

const tickerSchema = z.array(
  z.object({
    symbol: z.string(),
    lastPrice: z.string(),
    priceChangePercent: z.string(),
  }),
);

export interface CryptoTicker {
  /** Base asset, e.g. BTC for the BTCUSDT pair. */
  asset: string;
  /** USDT per unit. */
  price: string;
  /** Rolling 24h change in percent, e.g. "-6.691". */
  changePct: string;
}

/** Pure: 24hr ticker JSON -> one entry per USDT pair. */
export function parseTickers(json: unknown): CryptoTicker[] {
  return tickerSchema
    .parse(json)
    .filter((t) => t.symbol.endsWith("USDT"))
    .map((t) => ({
      asset: t.symbol.slice(0, -"USDT".length),
      price: t.lastPrice,
      changePct: t.priceChangePercent,
    }));
}

/**
 * Last price and 24h change against USDT from Binance's public market-data
 * host (no key; unlike api.binance.com it is not geo-blocked from US servers).
 * Short timeout: the dashboard must not wait on it.
 */
export async function usdtTickers(
  assets: readonly string[],
): Promise<CryptoTicker[]> {
  const symbols = JSON.stringify(assets.map((a) => `${a}USDT`));
  const res = await fetch(
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`,
    { cache: "no-store", signal: AbortSignal.timeout(4000) },
  );
  if (!res.ok) throw new Error(`binance responded ${res.status}`);
  return parseTickers(await res.json());
}
