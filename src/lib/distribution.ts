import Decimal from "decimal.js";

export type RentType =
  | "usd_s"
  | "usd_var"
  | "usd_fixed"
  | "ars_fixed"
  | "btc"
  | "nexo"
  | "crypto_other";

/**
 * How a holding earns, for the "by rent type" chart: stablecoins, variable
 * income (stocks, ETFs, CEDEARs, priced in USD terms), fixed income by quote
 * currency, and the crypto assets the user tracks on their own.
 */
export function rentType(
  type: string,
  symbol: string,
  currency: string,
): RentType {
  if (type === "stablecoin") return "usd_s";
  if (type === "crypto") {
    if (symbol === "BTC") return "btc";
    if (symbol === "NEXO") return "nexo";
    return "crypto_other";
  }
  if (type === "stock" || type === "etf" || type === "cedear") return "usd_var";
  return currency === "USD" ? "usd_fixed" : "ars_fixed";
}

export interface Slice {
  key: string;
  value: Decimal;
}

export interface FoldedSlice extends Slice {
  share: number;
}

/**
 * Positive slices sorted by size, with the tail folded into one "other" slice:
 * anything under `minShare` of the total, and whatever exceeds `max` slices.
 * Direct labels on slivers collide, so they never get their own slice.
 */
export function foldSlices(
  items: Slice[],
  otherKey: string,
  { minShare = 0.02, max = 8 } = {},
): FoldedSlice[] {
  const positive = items
    .filter((i) => i.value.gt(0))
    .sort((a, b) => b.value.comparedTo(a.value));
  const total = positive.reduce((s, i) => s.plus(i.value), new Decimal(0));
  if (total.isZero()) return [];

  const keep: Slice[] = [];
  let other = new Decimal(0);
  for (const [i, s] of positive.entries()) {
    const small = s.value.div(total).lt(minShare);
    // Reserve the last slot for "other" when more would not fit.
    if (small || i >= max - 1) other = other.plus(s.value);
    else keep.push(s);
  }
  // A lone leftover that fits is not worth hiding behind "other".
  if (other.gt(0) && positive.length === keep.length + 1 && keep.length < max) {
    const last = positive[keep.length];
    keep.push(last);
    other = new Decimal(0);
  }
  if (other.gt(0)) keep.push({ key: otherKey, value: other });
  return keep.map((s) => ({ ...s, share: s.value.div(total).toNumber() }));
}
