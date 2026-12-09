import "server-only";
import Decimal from "decimal.js";
import { monthRange } from "@/lib/dates";
import {
  nextMonths,
  sumPlans,
  yearlySpending,
  type IncomePlan,
} from "@/lib/income-projection";
import type { RateLookup } from "@/server/services/fx";
import { listCategories } from "@/server/services/reference";
import { summarize } from "@/server/services/summary";
import { summaryRows } from "@/server/services/transactions";

/**
 * Next year's net result: planned take-home income against this year's
 * spending. Spending is the average of the months already closed (the current
 * one is partial), in USD at each day's MEP, scaled to 12 months and valued at
 * today's rate so it lines up with the constant-FX income projection.
 * Categories flagged as investment (e.g. building work) are not spending.
 */
export async function nextYearResult(
  userId: string,
  today: string,
  rates: RateLookup,
  plans: IncomePlan[],
  mepNow: Decimal,
) {
  const year = Number(today.slice(0, 4));
  const closed = Number(today.slice(5, 7)) - 1;
  const baseYear = closed > 0 ? year : year - 1;
  const baseMonths = closed > 0 ? closed : 12;
  const spent = await summarize(
    await summaryRows(
      userId,
      `${baseYear}-01-01`,
      monthRange(`${baseYear}-${String(baseMonths).padStart(2, "0")}`).to,
    ),
    rates,
    "mep",
  );
  const year12 = nextMonths(`${baseYear + 1}-01`, 12);
  const income = sumPlans(plans, year12, true);
  const gross = sumPlans(plans, year12, false);

  const investmentIds = new Set(
    (await listCategories(userId))
      .filter((c) => c.isInvestment)
      .map((c) => c.id),
  );
  const investmentUsd = [...spent.byCategory]
    .filter(([id]) => id && investmentIds.has(id))
    .reduce((s, [, b]) => s.plus(b.usd.expense), new Decimal(0));
  const { spending, excluded } = yearlySpending(
    spent.usd.expense,
    investmentUsd,
    baseMonths,
    mepNow,
  );
  return {
    year: baseYear + 1,
    baseYear,
    baseMonths,
    income,
    gross,
    spending,
    excluded,
    net: income.minus(spending),
  };
}
