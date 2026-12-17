import Decimal from "decimal.js";
import { daysBetween } from "./bills/recurrence";
import { addMonths } from "./dates";

/** A charge whose description ends in "(n/m)": instalment n of m. */
export interface InstallmentCharge {
  date: string;
  description: string;
  /** Signed, as stored: an expense is negative. */
  amount: string;
  currency: string;
  /** Card or account the charge was made with. Names are not unique, ids are. */
  accountId: string;
  /** Display name of that account. */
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
 * Instalments of one purchase can differ by cents (the remainder of the
 * division lands on one of them, so by at most a cent per instalment), and
 * that is all. Two purchases at the same shop on the same plan differ by far
 * more than that.
 */
const sameAmount = (a: Decimal, b: Decimal, total: number) =>
  a.minus(b).abs().lte(new Decimal(total).mul(0.01));

interface Parsed {
  date: string;
  n: number;
  amount: Decimal;
}

/** One purchase followed through the statements: its latest instalment so far. */
interface Sequence extends Parsed {
  /** Statement month the latest instalment was billed in. */
  month: string;
}

const MAX_CYCLE_DAYS = 45;
const monthOf = (date: string) => date.slice(0, 7);

/**
 * Purchases in instalments that still have charges to come, rebuilt from the
 * charges already imported: the latest "(n/m)" of a purchase means m - n more,
 * one a month.
 *
 * - Each purchase is its own sequence: an instalment continues the sequence
 *   that is furthest along below it, and starts a new one otherwise. So a
 *   finished "(3/3)" and a new equal "(1/3)" the next month stay apart.
 * - The importer dates the first instalment with the purchase date and the
 *   later ones with the statement's closing date, so a first instalment is
 *   moved to the statement it was billed on (the next closing date seen on
 *   that card) before projecting from it.
 * - Instalments whose month has already passed are assumed charged on a
 *   statement that was not imported, unless that card has newer activity
 *   (`coverage`, or its own newest instalment): then the purchase has ended
 *   or was cancelled and nothing is projected.
 */
export function installmentPlans(
  charges: InstallmentCharge[],
  currentMonth: string,
  /** Latest month with any imported activity per account id. */
  coverage: ReadonlyMap<string, string> = new Map(),
): InstallmentPlan[] {
  const groups = new Map<
    string,
    {
      accountId: string;
      account: string;
      description: string;
      currency: string;
      total: number;
      charges: Parsed[];
    }
  >();
  // Closing dates of each card's statements, seen on its later instalments.
  const closings = new Map<string, string[]>();
  const horizon = new Map(coverage);
  for (const c of charges) {
    const m = c.description.match(SUFFIX);
    if (!m) continue;
    const n = Number(m[2]);
    const total = Number(m[3]);
    const amount = new Decimal(c.amount).abs();
    if (total < 2 || n < 1 || n > total || amount.isZero()) continue;
    const key = [c.accountId, m[1], c.currency, total].join("|");
    let g = groups.get(key);
    if (!g) {
      g = {
        accountId: c.accountId,
        account: c.account,
        description: m[1],
        currency: c.currency,
        total,
        charges: [],
      };
      groups.set(key, g);
    }
    g.charges.push({ date: c.date, n, amount });
    if (n > 1) {
      closings.set(c.accountId, [...(closings.get(c.accountId) ?? []), c.date]);
      if (monthOf(c.date) > (horizon.get(c.accountId) ?? ""))
        horizon.set(c.accountId, monthOf(c.date));
    }
  }
  for (const list of closings.values()) list.sort();

  // The statement a first instalment was billed on.
  const statementMonth = (accountId: string, ch: Parsed) => {
    if (ch.n > 1) return monthOf(ch.date);
    const known = closings.get(accountId) ?? [];
    // Only an adjacent cycle counts: a closing months away belongs to some
    // other purchase and would move this one past the end of its plan.
    const next = known.find((d) => d >= ch.date);
    if (next)
      return daysBetween(ch.date, next) <= MAX_CYCLE_DAYS
        ? monthOf(next)
        : monthOf(ch.date);
    // Past every closing seen: it is on the next one, a month after the last.
    const last = known[known.length - 1];
    if (!last) return monthOf(ch.date);
    const after = addMonths(monthOf(last), 1);
    return after > monthOf(ch.date) ? after : monthOf(ch.date);
  };

  const plans: InstallmentPlan[] = [];
  for (const g of groups.values()) {
    // Split the group into purchases by amount.
    const purchases: Parsed[][] = [];
    for (const ch of [...g.charges].sort((a, b) =>
      a.amount.comparedTo(b.amount),
    )) {
      const own = purchases.find((p) =>
        sameAmount(ch.amount, p[0].amount, g.total),
      );
      if (own) own.push(ch);
      else purchases.push([ch]);
    }
    for (const purchase of purchases) {
      // Oldest statement first; within one, the later instalments before a
      // first one, which can only be a new purchase.
      const ordered = purchase
        .map((ch) => ({ ...ch, month: statementMonth(g.accountId, ch) }))
        .sort(
          (a, b) =>
            a.month.localeCompare(b.month) ||
            a.date.localeCompare(b.date) ||
            b.n - a.n,
        );
      const sequences: Sequence[] = [];
      for (const ch of ordered) {
        let best = -1;
        sequences.forEach((s, i) => {
          if (s.n < ch.n && (best < 0 || s.n > sequences[best].n)) best = i;
        });
        if (best >= 0) sequences[best] = ch;
        else sequences.push(ch);
      }
      for (const last of sequences) {
        // Newer statements were imported and it did not continue: not a
        // missing statement.
        const seen = horizon.get(g.accountId);
        if (seen && last.month < addMonths(seen, -1)) continue;
        const pending: string[] = [];
        for (let k = 1; k <= g.total - last.n; k++) {
          const month = addMonths(last.month, k);
          if (month >= currentMonth) pending.push(month);
        }
        if (pending.length)
          plans.push({
            account: g.account,
            description: g.description,
            currency: g.currency,
            amount: last.amount,
            total: g.total,
            paid: last.n,
            lastMonth: last.month,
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
