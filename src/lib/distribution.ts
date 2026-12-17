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

/**
 * The two sides of the variable-vs-fixed income question; null for crypto and
 * stablecoins, which are neither (same split as the goal).
 */
export function incomeSide(rent: RentType): "variable" | "fixed" | null {
  if (rent === "usd_var") return "variable";
  if (rent === "usd_fixed" || rent === "ars_fixed") return "fixed";
  return null;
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

const GOAL_FIXED: RentType[] = ["usd_fixed", "ars_fixed"];
const CRYPTO: RentType[] = ["btc", "nexo", "crypto_other"];

const sumOf = (m: ReadonlyMap<string, Decimal>, keys: string[]) =>
  keys.reduce((s, k) => s.plus(m.get(k) ?? 0), new Decimal(0));

/**
 * Where the portfolio stands against its variable-income goal. The goal splits
 * variable from fixed income only: cash, stablecoins and crypto are outside
 * both sides, so holding more of them doesn't move the share.
 * `gap` is what to move into variable income to hit `target` (negative when
 * above it), buying with money taken from fixed income.
 */
export function variableIncomeGoal(
  byRent: ReadonlyMap<string, Decimal>,
  target: number | null,
): { current: Decimal; gap: Decimal } {
  const variable = byRent.get("usd_var") ?? new Decimal(0);
  const base = variable.plus(sumOf(byRent, GOAL_FIXED));
  return {
    current: base.isZero() ? new Decimal(0) : variable.div(base).mul(100),
    gap: base
      .mul(target ?? 0)
      .div(100)
      .minus(variable),
  };
}

/**
 * Crypto as a share (0..100) of crypto plus traditional financial assets
 * (variable and fixed income). The usual advice caps it at 5-10% for risk.
 * Stablecoins and cash are left out: they carry no such price risk.
 */
export function cryptoShare(byRent: ReadonlyMap<string, Decimal>): Decimal {
  const crypto = sumOf(byRent, CRYPTO);
  const total = crypto
    .plus(byRent.get("usd_var") ?? 0)
    .plus(sumOf(byRent, GOAL_FIXED));
  return total.isZero() ? new Decimal(0) : crypto.div(total).mul(100);
}
