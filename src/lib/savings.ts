import Decimal from "decimal.js";
import { addMonths } from "./dates";

export interface MonthFlow {
  /** YYYY-MM */
  month: string;
  income: Decimal;
  /** Positive magnitude. */
  expense: Decimal;
}

/** The `count` months ending at `current`, oldest first. */
export const monthsEndingAt = (current: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => addMonths(current, i - count + 1));

/** Share of income that was not spent; null without income to compare against. */
export function savingsRate(income: Decimal, expense: Decimal): Decimal | null {
  return income.gt(0) ? income.minus(expense).div(income) : null;
}

export interface SavingsSummary {
  /** Savings rate over the complete months, weighted by income. */
  rate: Decimal | null;
  /** How many months the rate covers: from the first movement to the last complete month. */
  rateMonths: number;
  /** Average monthly expense of the latest complete months with activity. */
  avgExpense: Decimal | null;
  /** How many months `avgExpense` averages. */
  avgMonths: number;
}

/**
 * Headline figures from a run of months. The current month is left out of
 * both: it is incomplete, and a salary that lands on the last day would make
 * the first weeks look like overspending.
 */
export function savingsSummary(
  months: MonthFlow[],
  currentMonth: string,
  avgWindow = 3,
): SavingsSummary {
  const complete = months
    .filter((m) => m.month < currentMonth)
    .sort((a, b) => a.month.localeCompare(b.month));
  const sum = (rows: MonthFlow[], f: (m: MonthFlow) => Decimal) =>
    rows.reduce((s, m) => s.plus(f(m)), new Decimal(0));
  // Months before the first recorded movement are not zero spending.
  const first = complete.findIndex((m) => m.income.gt(0) || m.expense.gt(0));
  const active = first < 0 ? [] : complete.slice(first);
  const recent = active.slice(-avgWindow);
  return {
    rate: savingsRate(
      sum(active, (m) => m.income),
      sum(active, (m) => m.expense),
    ),
    rateMonths: active.length,
    avgExpense: recent.length
      ? sum(recent, (m) => m.expense).div(recent.length)
      : null,
    avgMonths: recent.length,
  };
}

/** Months the money lasts at that spending; null when there is nothing to divide. */
export function runwayMonths(
  available: Decimal,
  avgExpense: Decimal | null,
): Decimal | null {
  if (!avgExpense || avgExpense.lte(0) || available.lte(0)) return null;
  return available.div(avgExpense);
}
