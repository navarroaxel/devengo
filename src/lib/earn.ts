import Decimal from "decimal.js";
import { addDays } from "@/lib/bills/recurrence";

export interface EarnTerms {
  /** Units the interest is computed on (the deposit, in the asset's units). */
  principal: string;
  /** Annual rate in percent, e.g. "17.5". */
  ratePct: string;
  /** Days between payouts: 1 (daily), 30, 90... */
  everyDays: number;
  /** Interest earns interest: each payout is added to the base. */
  compound: boolean;
}

export interface Payout {
  date: string;
  quantity: string;
}

/** Interest for one period: base × rate × days/365 (simple within a period), 8 decimals. */
export function periodInterest(base: Decimal.Value, t: EarnTerms): Decimal {
  return new Decimal(base)
    .mul(t.ratePct)
    .div(100)
    .mul(t.everyDays)
    .div(365)
    .toDecimalPlaces(8, Decimal.ROUND_HALF_UP);
}

/** Hard stop so a bad date can never loop for years. */
export const MAX_CATCHUP = 400;

/**
 * Every payout due on or before `today`, oldest first, plus the next date.
 * `accrued` is the interest already paid (only used when compounding).
 */
export function duePayouts(
  t: EarnTerms,
  nextPayoutDate: string,
  accrued: Decimal.Value,
  today: string,
  endDate: string | null = null,
): { payouts: Payout[]; next: string; finished: boolean } {
  const payouts: Payout[] = [];
  let next = nextPayoutDate;
  let acc = new Decimal(accrued);
  while (
    next <= today &&
    (!endDate || next <= endDate) &&
    payouts.length < MAX_CATCHUP
  ) {
    const base = t.compound
      ? new Decimal(t.principal).plus(acc)
      : new Decimal(t.principal);
    const q = periodInterest(base, t);
    if (q.gt(0)) payouts.push({ date: next, quantity: q.toFixed() });
    if (t.compound) acc = acc.plus(q);
    next = addDays(next, t.everyDays);
  }
  return { payouts, next, finished: !!endDate && next > endDate };
}
