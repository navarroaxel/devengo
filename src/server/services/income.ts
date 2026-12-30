import "server-only";
import Decimal from "decimal.js";
import { and, eq, gt, min } from "drizzle-orm";
import { rentType } from "@/lib/distribution";
import { payroll } from "@/lib/salary";
import { invoiceAmount } from "@/lib/invoice-plan";
import type { IncomePlan, IncomeSource } from "@/lib/income-projection";
import { getDb } from "@/server/db";
import {
  category,
  invoicePlan,
  salaryPlan,
  transaction,
} from "@/server/db/schema";
import { convert } from "./fx";
import { loadRateTable } from "./fx-db";
import { getHoldings } from "./investments";

export interface IncomeHistoryMonth {
  month: string;
  ars: Record<IncomeSource, Decimal>;
  usd: Record<IncomeSource, Decimal>;
}

const empty = (): Record<IncomeSource, Decimal> => ({
  salary: new Decimal(0),
  billing: new Decimal(0),
});

/** Month (YYYY-MM) of the user's first income, or null when there is none. */
export async function firstIncomeMonth(userId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ first: min(transaction.date) })
    .from(transaction)
    .innerJoin(category, eq(category.id, transaction.categoryId))
    .where(
      and(
        eq(transaction.userId, userId),
        eq(category.kind, "income"),
        gt(transaction.amount, "0"),
      ),
    );
  return row?.first?.slice(0, 7) ?? null;
}

/** Real income of the last `months` months, split into salary and invoicing. */
export async function incomeHistory(
  userId: string,
  today: string,
  months: string[],
): Promise<IncomeHistoryMonth[]> {
  const db = getDb();
  const from = `${months[0]}-01`;
  const [rows, rates] = await Promise.all([
    db
      .select({
        date: transaction.date,
        amount: transaction.amount,
        currency: transaction.currency,
        ref: transaction.externalRef,
      })
      .from(transaction)
      .innerJoin(category, eq(category.id, transaction.categoryId))
      .where(
        and(
          eq(transaction.userId, userId),
          eq(category.kind, "income"),
          gt(transaction.amount, "0"),
        ),
      ),
    loadRateTable("mep", today),
  ]);
  const out = new Map<string, IncomeHistoryMonth>(
    months.map((m) => [m, { month: m, ars: empty(), usd: empty() }]),
  );
  for (const r of rows) {
    // A payment dated later than today has not arrived yet.
    if (r.date < from || r.date > today) continue;
    const m = out.get(r.date.slice(0, 7));
    if (!m) continue;
    // Automated pay and imported payslips are salary; the rest is invoicing.
    const source: IncomeSource =
      r.ref?.startsWith("salary:") || r.ref?.startsWith("payslip:")
        ? "salary"
        : "billing";
    try {
      const [ars, usd] = await Promise.all([
        convert(r.amount, r.currency, "ARS", r.date, "mep", rates),
        convert(r.amount, r.currency, "USD", r.date, "mep", rates),
      ]);
      m.ars[source] = m.ars[source].plus(ars);
      m.usd[source] = m.usd[source].plus(usd);
    } catch {
      // No rate that early: the month shows what could be converted.
    }
  }
  return [...out.values()];
}

/**
 * Monthly amounts the active plans produce. The salary uses the rate of the
 * last recorded pay (amount / gross USD), because the real average of the
 * month is only known at payday; with no pay yet it falls back to MEP.
 */
export async function incomePlans(
  userId: string,
  mepNow: Decimal,
  /** What-if monthly income tax (ARS) instead of the one saved on the plan. */
  incomeTaxOverride?: Decimal,
): Promise<{
  plans: IncomePlan[];
  salaryRate: Decimal;
  /** The rate comes from a recorded pay, not from the MEP fallback. */
  salaryRateFromPay: boolean;
}> {
  const db = getDb();
  const [salaries, invoices, lastPay] = await Promise.all([
    db
      .select()
      .from(salaryPlan)
      .where(and(eq(salaryPlan.userId, userId), eq(salaryPlan.isActive, true))),
    db
      .select()
      .from(invoicePlan)
      .where(
        and(eq(invoicePlan.userId, userId), eq(invoicePlan.isActive, true)),
      ),
    db
      .select({ amount: transaction.amount, ref: transaction.externalRef })
      .from(transaction)
      .where(eq(transaction.userId, userId))
      .orderBy(transaction.date),
  ]);
  const paid = lastPay.filter((t) => t.ref?.startsWith("salary:")).at(-1);
  const gross = salaries[0] ? new Decimal(salaries[0].grossUsd) : null;
  const salaryRateFromPay = !!paid && !!gross && !gross.isZero();
  const salaryRate =
    paid && gross && salaryRateFromPay
      ? new Decimal(paid.amount).div(gross)
      : mepNow;

  const plans: IncomePlan[] = [
    ...salaries.map((p) => {
      const gross = new Decimal(p.grossUsd).mul(salaryRate);
      return {
        source: "salary" as const,
        monthlyArs: gross,
        netMonthlyArs: payroll(gross, {
          contributionCapArs: p.contributionCapArs,
          contributionPct: p.contributionPct,
          incomeTaxArs: incomeTaxOverride ?? p.incomeTaxArs,
        }).net,
        startMonth: p.startMonth,
      };
    }),
    ...invoices.map((p) => ({
      source: "billing" as const,
      monthlyArs: invoiceAmount(p.units, p.unitValueArs),
      startMonth: p.startMonth,
    })),
  ];
  return { plans, salaryRate, salaryRateFromPay };
}

/**
 * Today's invested value by kind, in USD (MEP), plus bond interest still to
 * be paid per month in ARS at the current MEP rate.
 */
export async function investmentSnapshot(
  userId: string,
  today: string,
  mepNow: Decimal,
  horizonMonths: string[],
) {
  const { groups } = await getHoldings(userId, today, "USD_MEP", {});
  const rows = groups.flatMap((g) => g.types.flatMap((t) => t.rows));
  let variableUsd = new Decimal(0);
  let stableUsd = new Decimal(0);
  const interest = new Map<string, Decimal>();
  for (const r of rows) {
    if (r.baseValue) {
      const k = rentType(r.type, r.symbol, r.currency);
      if (k === "usd_var") variableUsd = variableUsd.plus(r.baseValue);
      if (k === "usd_s") stableUsd = stableUsd.plus(r.baseValue);
    }
    for (const p of r.payments) {
      const m = p.date.slice(0, 7);
      if (!horizonMonths.includes(m)) continue;
      const ars = r.currency === "ARS" ? p.interest : p.interest.mul(mepNow);
      interest.set(m, (interest.get(m) ?? new Decimal(0)).plus(ars));
    }
  }
  return { variableUsd, stableUsd, interest };
}
