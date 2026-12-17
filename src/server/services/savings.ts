import type { MonthFlow } from "@/lib/savings";
import { monthsEndingAt } from "@/lib/savings";
import { monthRange } from "@/lib/dates";
import { loadRateTable } from "./fx-db";
import { summarize } from "./summary";
import { summaryRows } from "./transactions";

export interface MonthFlows {
  month: string;
  ars: MonthFlow;
  usd: MonthFlow;
  /** Transactions left out for lack of a rate or an unsupported currency. */
  unconverted: number;
}

/**
 * Income and expenses of each of the last `count` months, the current one
 * included, in ARS and in USD at each transaction's own MEP rate. Transfers
 * between own accounts are not counted, as in the monthly summary.
 */
export async function monthlyFlows(
  userId: string,
  today: string,
  count = 13,
): Promise<MonthFlows[]> {
  const months = monthsEndingAt(today.slice(0, 7), count);
  const from = monthRange(months[0]).from;
  const to = monthRange(months[months.length - 1]).to;
  const [rows, lookup] = await Promise.all([
    summaryRows(userId, from, to),
    loadRateTable("mep", to),
  ]);
  return Promise.all(
    months.map(async (month) => {
      const s = await summarize(
        rows.filter((r) => r.date.startsWith(month)),
        lookup,
        "mep",
      );
      return {
        month,
        ars: { month, income: s.ars.income, expense: s.ars.expense },
        usd: { month, income: s.usd.income, expense: s.usd.expense },
        unconverted: s.unconverted,
      };
    }),
  );
}
