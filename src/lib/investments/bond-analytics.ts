import Decimal from "decimal.js";

/** One scheduled payment per 100 of original nominal. */
export interface BondFlow {
  date: string;
  interestPer100: number;
  amortizationPer100: number;
  /** Outstanding nominal (%) before this payment; null = unknown (100). */
  residualPct: number | null;
}

export interface BondAnalytics {
  maturity: string;
  nextPayment: string | null;
  /** Outstanding nominal, % of the original. */
  residual: number;
  /** Interest accrued since the last coupon, per 100 original nominal. */
  accrued: number;
  /** Residual plus accrued interest. */
  technicalValue: number;
  /** Quoted price over technical value, in %. */
  parity: number | null;
  /** Annual effective yield (actual/365) at the quoted price. */
  yieldToMaturity: number | null;
  /** Modified duration in years. */
  modifiedDuration: number | null;
}

const DAY = 86_400_000;
const days = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY,
  );

/** Whole months and leftover days from `from` to `to` ("34 months and 22 days"). */
export function remaining(
  from: string,
  to: string,
): { months: number; days: number } {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  const anchor = new Date(Date.UTC(fy, fm - 1 + months, fd));
  const rest = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - anchor.getTime()) / DAY,
  );
  return { months: Math.max(months, 0), days: Math.max(rest, 0) };
}

/**
 * Yield, duration, accrued interest and parity from the loaded schedule and a
 * quoted price per 100 nominal. Accrued interest prorates the next coupon over
 * the days since the previous one, which holds for any day-count convention.
 *
 * `fxAdj` (CCL/MEP) is for bonds that pay in CCL dollars but are quoted in MEP
 * dollars: the quote is deflated before solving the yield, and accrued
 * interest and technical value are expressed in the quote's dollars.
 */
export function analyzeBond(
  flows: BondFlow[],
  price: number | null,
  today: string,
  fxAdj = 1,
  issueDate: string | null = null,
): BondAnalytics | null {
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  const future = sorted.filter((f) => f.date >= today);
  if (!future.length) return null;
  const next = future[0];
  // Before the first coupon the accrual period starts at the issue date.
  const prev =
    [...sorted].reverse().find((f) => f.date < today) ??
    (issueDate && issueDate < today ? { date: issueDate } : undefined);

  const residual = next.residualPct ?? 100;
  let accrued = 0;
  if (prev && next.interestPer100 > 0) {
    const span = days(prev.date, next.date);
    if (span > 0)
      accrued = (next.interestPer100 * days(prev.date, today)) / span;
  }
  const technicalValue = (residual + accrued) * fxAdj;

  let ytm: number | null = null;
  let duration: number | null = null;
  if (price && price > 0) {
    // Argentine quotes are full prices: they already include accrued interest.
    const dirty = price / fxAdj;
    const cfs = future.map((f) => ({
      t: days(today, f.date) / 365,
      v: f.interestPer100 + f.amortizationPer100,
    }));
    const pv = (r: number) => cfs.reduce((s, c) => s + c.v / (1 + r) ** c.t, 0);
    let lo = -0.99;
    let hi = 10;
    if (pv(lo) > dirty && pv(hi) < dirty) {
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (pv(mid) > dirty) lo = mid;
        else hi = mid;
      }
      ytm = (lo + hi) / 2;
      const total = pv(ytm);
      const mac =
        cfs.reduce((s, c) => s + (c.t * c.v) / (1 + ytm!) ** c.t, 0) / total;
      duration = mac / (1 + ytm);
    }
  }

  return {
    maturity: sorted[sorted.length - 1].date,
    nextPayment: next.date,
    residual,
    accrued: accrued * fxAdj,
    technicalValue,
    parity: price ? (price / technicalValue) * 100 : null,
    yieldToMaturity: ytm,
    modifiedDuration: duration,
  };
}

export const toBondFlow = (f: {
  date: string;
  interestPer100: string;
  amortizationPer100: string;
  residualPct: string | null;
}): BondFlow => ({
  date: f.date,
  interestPer100: new Decimal(f.interestPer100).toNumber(),
  amortizationPer100: new Decimal(f.amortizationPer100).toNumber(),
  residualPct:
    f.residualPct === null ? null : new Decimal(f.residualPct).toNumber(),
});
