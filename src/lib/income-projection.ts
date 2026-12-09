import Decimal from "decimal.js";

export type IncomeSource = "salary" | "billing";

export interface IncomePlan {
  source: IncomeSource;
  /** Expected monthly amount in ARS, at the rate assumed for the projection. */
  monthlyArs: Decimal;
  /** Take-home part of `monthlyArs` (salary only; invoices keep their amount). */
  netMonthlyArs?: Decimal;
  startMonth: string;
}

export interface ProjectedMonth {
  month: string;
  bySource: Record<IncomeSource, Decimal>;
  income: Decimal;
  invested: Decimal;
  /** What is left of the month's income after the investment. */
  left: Decimal;
  bondInterest: Decimal;
  /** Invested capital at the end of the month (starting holdings + contributions + interest). */
  capital: Decimal;
}

/** `n` consecutive months (YYYY-MM) starting at `from` itself. */
export function nextMonths(from: string, n: number): string[] {
  const [y, m] = from.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/**
 * Income and savings for the coming months at constant FX: each plan pays its
 * monthly amount from its start month, `investedMonthly` goes into investments
 * every month, and scheduled bond interest is reinvested into the same pot.
 * Everything is in ARS; the caller converts for display.
 */
export function projectMonths(opts: {
  months: string[];
  plans: IncomePlan[];
  investedMonthly: Decimal.Value;
  bondInterestByMonth: Map<string, Decimal>;
  startingCapital: Decimal.Value;
}): ProjectedMonth[] {
  const invested = new Decimal(opts.investedMonthly);
  let capital = new Decimal(opts.startingCapital);
  return opts.months.map((month) => {
    const bySource: Record<IncomeSource, Decimal> = {
      salary: new Decimal(0),
      billing: new Decimal(0),
    };
    for (const p of opts.plans)
      if (month >= p.startMonth)
        bySource[p.source] = bySource[p.source].plus(p.monthlyArs);
    const income = bySource.salary.plus(bySource.billing);
    const bondInterest = opts.bondInterestByMonth.get(month) ?? new Decimal(0);
    capital = capital.plus(invested).plus(bondInterest);
    return {
      month,
      bySource,
      income,
      invested,
      left: income.minus(invested),
      bondInterest,
      capital,
    };
  });
}
