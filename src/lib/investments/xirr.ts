import type Decimal from "decimal.js";

/** A dated cash flow from the investor's side: money put in is negative. */
export interface Flow {
  date: string;
  amount: Decimal;
}

const DAY = 86_400_000;
export const daysBetweenDates = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/**
 * Money-weighted annual return (XIRR): the rate at which every flow, the
 * final value included, nets to zero. Null when there is no answer: flows all
 * of one sign, or all on the same day.
 *
 * Solved in floating point on purpose. The result is a rate, not an amount,
 * and the error is far below the one decimal that gets displayed.
 */
export function xirr(flows: Flow[]): number | null {
  const list = flows
    .map((f) => ({ date: f.date, amount: f.amount.toNumber() }))
    .filter((f) => f.amount !== 0);
  if (list.length < 2) return null;
  const start = list.reduce((m, f) => (f.date < m ? f.date : m), list[0].date);
  const points = list.map((f) => ({
    years: daysBetweenDates(start, f.date) / 365,
    amount: f.amount,
  }));
  if (points.every((p) => p.years === 0)) return null;
  if (!points.some((p) => p.amount < 0) || !points.some((p) => p.amount > 0))
    return null;

  // Solved for x = ln(1 + rate): it reaches both a gain of thousands of
  // percent a year (5% in a day) and a loss of nearly everything with the
  // same precision, which the rate itself loses next to -100%.
  const npv = (x: number) =>
    points.reduce((s, p) => s + p.amount * Math.exp(-x * p.years), 0);
  // Bisection: slower than Newton but it cannot diverge. The bracket widens
  // until the sign changes.
  let lo = Math.log(1e-4);
  let hi = Math.log(1001);
  let fLo = npv(lo);
  let fHi = npv(hi);
  while (fLo * fHi > 0 && lo > -700) {
    lo -= 5;
    hi += 5;
    fLo = npv(lo);
    fHi = npv(hi);
  }
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0)
    return null;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (fLo * fMid <= 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Math.exp((lo + hi) / 2) - 1;
}

/**
 * The return to show for an annual rate earned over `days`. Under a year the
 * annual figure exaggerates (2% in a month is not 27% a year in any useful
 * sense), so the return of the period itself is shown instead.
 */
export function shownReturn(
  rate: number,
  days: number,
): { value: number; annualized: boolean } {
  if (days >= 365) return { value: rate, annualized: true };
  return { value: (1 + rate) ** (days / 365) - 1, annualized: false };
}
