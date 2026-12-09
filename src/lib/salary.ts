import Decimal from "decimal.js";
import { addDays } from "@/lib/bills/recurrence";

/** Daily quote of the BNA official dollar, by date (YYYY-MM-DD). */
export type DailyQuotes = ReadonlyMap<string, Decimal.Value>;

const pad = (n: number) => String(n).padStart(2, "0");

/** 0 = Sunday ... 6 = Saturday, from a pure calendar date. */
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Weekday that is not a holiday. Holidays are YYYY-MM-DD strings. */
export function isBusinessDay(date: string, holidays: ReadonlySet<string>) {
  const d = weekday(date);
  return d !== 0 && d !== 6 && !holidays.has(date);
}

/** `date` itself if it is a business day, otherwise the next one. */
export function nextBusinessDay(date: string, holidays: ReadonlySet<string>) {
  let d = date;
  while (!isBusinessDay(d, holidays)) d = addDays(d, 1);
  return d;
}

/** Last day of `month` (YYYY-MM) that is a business day: the payday. */
export function lastBusinessDay(month: string, holidays: ReadonlySet<string>) {
  const [y, m] = month.split("-").map(Number);
  let d = `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  while (!isBusinessDay(d, holidays)) d = addDays(d, -1);
  return d;
}

/**
 * Window the employer averages for the salary of `month`: from the 16th of the
 * previous month to the 15th of the pay month (both ends included).
 */
export function rateWindow(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  return { from: `${prev}-16`, to: `${month}-15` };
}

/**
 * Average of the daily quotes over business days in the window. Days without a
 * quote are skipped. Returns null when the window has no sample at all.
 */
export function averageRate(
  quotes: DailyQuotes,
  holidays: ReadonlySet<string>,
  from: string,
  to: string,
): { rate: Decimal; days: number } | null {
  const samples: Decimal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const q = quotes.get(d);
    if (q != null && isBusinessDay(d, holidays)) samples.push(new Decimal(q));
  }
  if (!samples.length) return null;
  const sum = samples.reduce((s, x) => s.plus(x), new Decimal(0));
  return { rate: sum.div(samples.length), days: samples.length };
}

/** Gross salary in ARS: USD amount times the averaged rate, to the cent. */
export const salaryArs = (grossUsd: Decimal.Value, rate: Decimal.Value) =>
  new Decimal(grossUsd).mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Months (YYYY-MM) from `from` to `to`, both included. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${pad(m)}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export interface PayrollRules {
  /** Highest monthly gross the contributions are charged on (ARS). */
  contributionCapArs: Decimal.Value | null;
  /** Retirement + health + INSSJP, as a percent (11 + 3 + 3 = 17). */
  contributionPct: Decimal.Value;
  /** Estimated monthly income tax withholding (Ganancias, ARS). */
  incomeTaxArs: Decimal.Value;
}

export interface PayrollBreakdown {
  gross: Decimal;
  contributions: Decimal;
  incomeTax: Decimal;
  net: Decimal;
}

/**
 * Net pay from a monthly gross: contributions apply to the gross up to the
 * cap, and the income tax is a fixed estimate (it is what varies most).
 */
export function payroll(
  gross: Decimal.Value,
  rules: PayrollRules,
): PayrollBreakdown {
  const g = new Decimal(gross);
  const base = rules.contributionCapArs
    ? Decimal.min(g, rules.contributionCapArs)
    : g;
  const contributions = base.mul(rules.contributionPct).div(100);
  const incomeTax = new Decimal(rules.incomeTaxArs);
  return {
    gross: g,
    contributions,
    incomeTax,
    net: g.minus(contributions).minus(incomeTax),
  };
}
