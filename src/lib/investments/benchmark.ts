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
  // Net each day, then replay in order: a withdrawal the index position could
  // not have covered at that moment must not be hidden by a later deposit.
  const perDay = new Map<string, Decimal>();
  for (const f of flows)
    perDay.set(f.date, (perDay.get(f.date) ?? new Decimal(0)).plus(f.amount));
  let units = new Decimal(0);
  for (const [date, amount] of [...perDay].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const p = priceOn(date);
    if (!p || p.lte(0)) return null;
    units = units.minus(amount.div(p));
    // Rounding dust from the division is not a shortfall.
    if (units.lt(-1e-9)) return null;
  }
  const last = priceOn(today);
  if (!last) return null;
  return units.mul(last);
}
