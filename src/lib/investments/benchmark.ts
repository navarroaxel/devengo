import Decimal from "decimal.js";
import type { Flow } from "./xirr";

export interface Close {
  date: string;
  close: string;
}

/** Close on `date` or the last session before it (weekends, holidays). */
export function closeOnOrBefore(series: Close[]) {
  const rows = [...series].sort((a, b) => a.date.localeCompare(b.date));
  return (date: string): Decimal | null => {
    let lo = 0;
    let hi = rows.length - 1;
    let found: string | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].date <= date) {
        found = rows[mid].close;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found ? new Decimal(found) : null;
  };
}

/**
 * What the same money would be worth today in the benchmark: every amount put
 * in buys benchmark units that day, every amount taken out sells them. This
 * keeps the comparison fair to the timing of the contributions, which a plain
 * "the index did X% this year" does not.
 *
 * Null when a price is missing, or when more was taken out than the
 * benchmark would have held (there is nothing left to value).
 */
export function benchmarkValue(
  flows: Flow[],
  priceOn: (date: string) => Decimal | null,
  today: string,
): Decimal | null {
  let units = new Decimal(0);
  for (const f of flows) {
    const p = priceOn(f.date);
    if (!p || p.lte(0)) return null;
    units = units.minus(f.amount.div(p));
  }
  const last = priceOn(today);
  if (!last || units.lt(0)) return null;
  return units.mul(last);
}
