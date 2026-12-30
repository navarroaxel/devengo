import Decimal from "decimal.js";
import { pastMonths } from "./income-projection";
import { monthsBetween } from "./salary";

export const HISTORY_RANGES = ["6", "12", "all"] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

/** First month a range shows (null: everything), the current one included. */
export const rangeStart = (
  range: HistoryRange,
  thisMonth: string,
): string | null =>
  range === "all" ? null : pastMonths(thisMonth, Number(range) + 1)[0];

/**
 * Months (oldest first) the income history covers: the last `range` closed
 * months plus the current one, or everything since `firstMonth`. Never fewer
 * than the six the chart draws, so one query can feed both.
 */
export function historyMonths(
  range: HistoryRange,
  thisMonth: string,
  firstMonth: string | null,
): string[] {
  const closed = (n: number) => pastMonths(thisMonth, n + 1);
  if (range === "6") return closed(6);
  if (range === "12") return closed(12);
  const sixAgo = closed(6)[0];
  return monthsBetween(
    firstMonth && firstMonth < sixAgo ? firstMonth : sixAgo,
    thisMonth,
  );
}

export interface HistoryRow {
  month: string;
  salary: Decimal;
  billing: Decimal;
  total: Decimal;
  /** The month is not over: it only counts what was received so far. */
  inProgress: boolean;
}

/** Newest-first rows for the table, and the totals of the closed months. */
export function historyTable(
  months: {
    month: string;
    salary: Decimal.Value;
    billing: Decimal.Value;
  }[],
  thisMonth: string,
): { rows: HistoryRow[]; closed: { total: Decimal; average: Decimal } } {
  const rows = months
    .map((m) => {
      const salary = new Decimal(m.salary);
      const billing = new Decimal(m.billing);
      return {
        month: m.month,
        salary,
        billing,
        total: salary.plus(billing),
        inProgress: m.month >= thisMonth,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));
  const closedRows = rows.filter((r) => !r.inProgress);
  const total = closedRows.reduce((s, r) => s.plus(r.total), new Decimal(0));
  return {
    rows,
    closed: {
      total,
      average: closedRows.length
        ? total.div(closedRows.length)
        : new Decimal(0),
    },
  };
}
