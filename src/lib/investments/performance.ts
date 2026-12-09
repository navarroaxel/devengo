import Decimal from "decimal.js";
import { underlying } from "./exposure";

const BOND_LIKE = new Set(["bond", "on", "lecap", "boncap"]);

/**
 * Key that groups every listing of the same asset: SPY.AR and SPY, and for
 * bonds the ARS / MEP / CCL tickers (AN29, AN29D, AN29C are one bond).
 */
export function performanceKey(symbol: string, type: string): string {
  const base = underlying(symbol).toUpperCase();
  if (BOND_LIKE.has(type) && base.length >= 5 && /[DCO]$/.test(base))
    return base.slice(0, -1);
  return base;
}

export interface PerformanceInput {
  key: string;
  name: string;
  /** What was paid for the units still held, in USD at each purchase date. */
  invested: Decimal;
  /** Market value today in USD. */
  value: Decimal;
  /** Dividends, coupons, amortizations and interest received, in USD. */
  income: Decimal;
}

export interface PerformanceRow extends PerformanceInput {
  /** Value + income - invested. */
  gain: Decimal;
  /** Gain over invested, in percent; null when nothing was invested. */
  pct: Decimal | null;
}

const withReturn = (r: PerformanceInput): PerformanceRow => {
  const gain = r.value.plus(r.income).minus(r.invested);
  return {
    ...r,
    gain,
    pct: r.invested.gt(0) ? gain.div(r.invested).mul(100) : null,
  };
};

/** Merges inputs per key (several accounts / listings) and sorts by value. */
export function summarizePerformance(inputs: PerformanceInput[]): {
  rows: PerformanceRow[];
  total: PerformanceRow;
} {
  const merged = new Map<string, PerformanceInput>();
  for (const i of inputs) {
    const m = merged.get(i.key);
    merged.set(
      i.key,
      m
        ? {
            ...m,
            invested: m.invested.plus(i.invested),
            value: m.value.plus(i.value),
            income: m.income.plus(i.income),
          }
        : i,
    );
  }
  const rows = [...merged.values()]
    .map(withReturn)
    .sort((a, b) => b.value.comparedTo(a.value));
  const sum = (f: (r: PerformanceRow) => Decimal) =>
    rows.reduce((s, r) => s.plus(f(r)), new Decimal(0));
  return {
    rows,
    total: withReturn({
      key: "total",
      name: "",
      invested: sum((r) => r.invested),
      value: sum((r) => r.value),
      income: sum((r) => r.income),
    }),
  };
}
