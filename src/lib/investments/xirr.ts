import Decimal from "decimal.js";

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
  const x = xirrLog(flows);
  return x === null ? null : Math.expm1(x);
}

/**
 * The same return as ln(1 + annual rate). A one-day -10% is an annual rate of
 * -99.999999999999999%, which a double rounds to exactly -1; the log keeps
 * what is needed to bring it back to the period it was earned over.
 */
export function xirrLog(flows: Flow[]): number | null {
  // Net each day first: a round trip that nets to zero says nothing.
  // Summed as Decimals: in floating point -0.1 - 0.2 + 0.3 is not zero, and
  // the residue would pass for a return.
  const perDay = new Map<string, Decimal>();
  for (const f of flows)
    perDay.set(f.date, (perDay.get(f.date) ?? new Decimal(0)).plus(f.amount));
  const list = [...perDay]
    .filter(([, amount]) => !amount.isZero())
    .map(([date, amount]) => ({ date, amount: amount.toNumber() }));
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
  return (lo + hi) / 2;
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
  return shownReturnLog(Math.log1p(rate), days);
}

/** `shownReturn` from ln(1 + annual rate), without rounding through the rate. */
export function shownReturnLog(
  growth: number,
  days: number,
): { value: number; annualized: boolean } {
  if (days >= 365) return { value: Math.expm1(growth), annualized: true };
  return { value: Math.expm1((growth * days) / 365), annualized: false };
}
