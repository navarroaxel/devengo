import Decimal from "decimal.js";
import { addMonths } from "./dates";

/** A charge whose description ends in "(n/m)": instalment n of m. */
export interface InstallmentCharge {
  date: string;
  description: string;
  /** Signed, as stored: an expense is negative. */
  amount: string;
  currency: string;
  /** Card or account the charge was made with. */
  account: string;
}

export interface InstallmentPlan {
  account: string;
  description: string;
  currency: string;
  /** One instalment, as a positive amount. */
  amount: Decimal;
  /** Instalments already charged, and how many the purchase has. */
  paid: number;
  total: number;
  /** Month (YYYY-MM) of the latest charged instalment. */
  lastMonth: string;
  /** Months still to be charged from `currentMonth` on, oldest first. */
  pending: string[];
}

const SUFFIX = /^(.*?)\s*\((\d{1,2})\/(\d{1,2})\)$/;

/**
 * Instalments of one purchase can differ by a few cents (the remainder lands
 * on one of them), so amounts this close are the same purchase. Two purchases
 * at the same shop on the same plan differ by far more than that.
 */
const sameAmount = (a: Decimal, b: Decimal) =>
  a
    .minus(b)
    .abs()
    .lte(Decimal.max(0.1, b.mul(0.0005)));

interface Parsed {
  date: string;
  n: number;
  amount: Decimal;
}

/**
 * Purchases in instalments that still have charges to come, rebuilt from the
 * charges already imported: the latest "(n/m)" of a purchase means m - n more,
 * one a month. Instalments whose month has already passed are assumed charged
 * on a statement that was not imported, and are not listed as pending, unless
 * newer statements of that card were imported without a continuation: then
 * the purchase has ended or was cancelled, and nothing is projected.
 */
export function installmentPlans(
  charges: InstallmentCharge[],
  currentMonth: string,
): InstallmentPlan[] {
  // The same purchase shows up once per statement with a growing n. Two equal
  // purchases (same shop, amount and plan) give two charges with the same n.
  const groups = new Map<
    string,
    {
      account: string;
      description: string;
      currency: string;
      total: number;
      charges: Parsed[];
    }
  >();
  // Latest month with an instalment on each card: how far its statements go.
  const imported = new Map<string, string>();
  for (const c of charges) {
    const m = c.description.match(SUFFIX);
    if (!m) continue;
    const n = Number(m[2]);
    const total = Number(m[3]);
    const amount = new Decimal(c.amount).abs();
    if (total < 2 || n < 1 || n > total || amount.isZero()) continue;
    const key = [c.account, m[1], c.currency, total].join("|");
    let g = groups.get(key);
    if (!g) {
      g = {
        account: c.account,
        description: m[1],
        currency: c.currency,
        total,
        charges: [],
      };
      groups.set(key, g);
    }
    g.charges.push({ date: c.date, n, amount });
    const month = c.date.slice(0, 7);
    if (month > (imported.get(c.account) ?? "")) imported.set(c.account, month);
  }

  const plans: InstallmentPlan[] = [];
  for (const g of groups.values()) {
    // Split the group into purchases by amount, then follow each one.
    const purchases: Parsed[][] = [];
    for (const ch of [...g.charges].sort((a, b) =>
      a.amount.comparedTo(b.amount),
    )) {
      const own = purchases.find((p) => sameAmount(ch.amount, p[0].amount));
      if (own) own.push(ch);
      else purchases.push([ch]);
    }
    for (const purchase of purchases) {
      const paid = Math.max(...purchase.map((c) => c.n));
      for (const last of purchase.filter((c) => c.n === paid)) {
        const lastMonth = last.date.slice(0, 7);
        // Statements newer than this instalment were imported and it did not
        // continue: not a missing statement.
        if (lastMonth < addMonths(imported.get(g.account)!, -1)) continue;
        const pending: string[] = [];
        for (let k = 1; k <= g.total - paid; k++) {
          const month = addMonths(lastMonth, k);
          if (month >= currentMonth) pending.push(month);
        }
        if (pending.length)
          plans.push({
            account: g.account,
            description: g.description,
            currency: g.currency,
            amount: last.amount,
            total: g.total,
            paid,
            lastMonth,
            pending,
          });
      }
    }
  }
  // Soonest to finish first, then the largest.
  return plans.sort(
    (a, b) =>
      a.pending.length - b.pending.length || b.amount.comparedTo(a.amount),
  );
}

export interface CommittedMonth {
  month: string;
  /** Number of instalments charged that month. */
  count: number;
  /** Total per currency. */
  totals: Map<string, Decimal>;
}

/** What the pending instalments add up to in each month, oldest first. */
export function committedByMonth(plans: InstallmentPlan[]): CommittedMonth[] {
  const months = new Map<string, CommittedMonth>();
  for (const p of plans) {
    for (const month of p.pending) {
      let m = months.get(month);
      if (!m) months.set(month, (m = { month, count: 0, totals: new Map() }));
      m.count++;
      m.totals.set(
        p.currency,
        (m.totals.get(p.currency) ?? new Decimal(0)).plus(p.amount),
      );
    }
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}
