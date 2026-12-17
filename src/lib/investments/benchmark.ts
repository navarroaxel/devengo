import Decimal from "decimal.js";
import { daysBetweenDates, type Flow } from "./xirr";

export interface Close {
  date: string;
  close: string;
}

/** Close on `date` or the last session before it (weekends, holidays). */
export function closeOnOrBefore(series: Close[], maxStaleDays = 10) {
  const rows = [...series].sort((a, b) => a.date.localeCompare(b.date));
  return (date: string): Decimal | null => {
    let lo = 0;
    let hi = rows.length - 1;
    let found: Close | null = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].date <= date) {
        found = rows[mid];
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (!found) return null;
    // Weekends and holidays leave a few days; more than that is a hole in
    // the series, and an old close would pass for the price of the day.
    const age = (Date.parse(date) - Date.parse(found.date)) / 86_400_000;
    return age > maxStaleDays ? null : new Decimal(found.close);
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
    // A day that nets to nothing moves no units, priced or not.
    if (amount.isZero()) continue;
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

/**
 * Whether a stored series can be served as is: it reaches back far enough
 * and was fetched today. A day is the limit because the adjusted history is
 * rescaled whole at every dividend.
 */
export function isSeriesFresh(
  stored: { fromDate: string; fetchedOn: string } | undefined,
  from: string,
  today: string,
): boolean {
  return !!stored && stored.fromDate <= from && stored.fetchedOn >= today;
}

/**
 * Whether a downloaded series can replace the stored one. The whole series is
 * swapped and then recorded as covering `start`, so an answer that is cut
 * short would erase good history or claim coverage it lacks: it must have a
 * close on or before `start` (the provider asks for a week of margin for
 * non-trading days), reach the present, and not be a lot shorter than what is
 * stored. Normal non-trading days are well inside these margins.
 */
export function isCompleteSeries(
  next: Close[],
  previous: Close[] | null,
  today: string,
  start: string,
): boolean {
  if (next.length === 0) return false;
  const dates = next.map((r) => r.date).sort();
  if (dates[0] > start) return false;
  if (daysBetweenDates(dates[dates.length - 1], today) > 10) return false;
  return !previous || next.length >= previous.length * 0.9;
}
