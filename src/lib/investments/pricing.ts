import type { InstrumentType } from "./types";

export interface LatestPrice {
  close: string;
  date: string;
}

/**
 * The price used to value a holding. Stablecoins can be pegged to exactly
 * 1 USD (the default), which ignores tiny market deviations like 0.9998 and
 * keeps them valued even when the price feed is down.
 */
export function effectivePrice(
  type: InstrumentType,
  currency: string,
  latest: LatestPrice | null,
  stablecoinPeg: boolean,
  today: string,
): LatestPrice | null {
  if (type === "stablecoin" && stablecoinPeg && currency === "USD") {
    return { close: "1", date: today };
  }
  return latest;
}
