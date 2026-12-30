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

/**
 * Whether the current month has nothing left to project: the pay has arrived
 * (any amount: deposits are net, the plan is gross) and the invoice is in
 * full. With no income planned at all the month is never settled.
 */
export function monthSettled(
  planned: Record<IncomeSource, Decimal.Value>,
  received: Record<IncomeSource, Decimal.Value>,
): boolean {
  const plan = (s: IncomeSource) => new Decimal(planned[s]);
  const got = (s: IncomeSource) => new Decimal(received[s]);
  if (plan("salary").isZero() && plan("billing").isZero()) return false;
  return (
    (plan("salary").isZero() || got("salary").gt(0)) &&
    (plan("billing").isZero() || got("billing").gte(plan("billing")))
  );
}

/** `n` months ending at (and including) `to`, oldest first. */
export function pastMonths(to: string, n: number): string[] {
  const [y, m] = to.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/**
 * Total ARS a set of plans pays over `months`. `net` takes the salary after
 * contributions and income tax (invoices count as is); otherwise gross.
 */
export function sumPlans(
  plans: IncomePlan[],
  months: string[],
  net: boolean,
): Decimal {
  return months.reduce(
    (total, m) =>
      plans
        .filter((p) => m >= p.startMonth)
        .reduce(
          (s, p) =>
            s.plus(net ? (p.netMonthlyArs ?? p.monthlyArs) : p.monthlyArs),
          total,
        ),
    new Decimal(0),
  );
}

/**
 * Yearly spending to expect from what was spent over `months` closed months:
 * the average scaled to 12, with investment-like spending taken out. The
 * excluded part is returned too so the page can disclose it.
 */
export function yearlySpending(
  spentUsd: Decimal,
  investmentUsd: Decimal,
  months: number,
  mep: Decimal,
) {
  const yearly = (usd: Decimal) => usd.div(months).mul(12).mul(mep);
  return {
    spending: yearly(spentUsd.minus(investmentUsd)),
    excluded: yearly(investmentUsd),
  };
}
