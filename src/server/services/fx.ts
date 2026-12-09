import Decimal from "decimal.js";
import type { RateType } from "@/lib/schemas/fx";

/** Stablecoins treated as 1 USD. Configurable in Phase 6. */
const USD_EQUIVALENT = new Set(["USD", "USDT", "USDC", "DAI"]);

export class RateNotFoundError extends Error {
  constructor(date: string, rateType: RateType) {
    super(`No ${rateType} USD/ARS rate on or before ${date}`);
  }
}

/** ARS per 1 USD for the latest date <= `date`, or null if none. */
export type RateLookup = (
  date: string,
  rateType: RateType,
) => Promise<Decimal.Value | null>;

/**
 * Converts between ARS and USD (or USD-equivalent stablecoins) using the rate
 * in force on `date`. Pure apart from the injected lookup, so it's testable.
 */
export async function convert(
  amount: Decimal.Value,
  from: string,
  to: string,
  date: string,
  rateType: RateType,
  lookup: RateLookup,
): Promise<Decimal> {
  const value = new Decimal(amount);
  const f = USD_EQUIVALENT.has(from) ? "USD" : from;
  const t = USD_EQUIVALENT.has(to) ? "USD" : to;
  if (f === t) return value;

  const isPair = (f === "ARS" && t === "USD") || (f === "USD" && t === "ARS");
  if (!isPair) throw new Error(`Unsupported conversion ${from} -> ${to}`);

  const rate = await lookup(date, rateType);
  if (rate == null) throw new RateNotFoundError(date, rateType);
  const r = new Decimal(rate);
  return f === "ARS" ? value.div(r) : value.mul(r);
}
