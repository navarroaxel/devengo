import Decimal from "decimal.js";

export type Side = "variable" | "fixed";

export interface RebalanceInput {
  /** Value held in variable income and in fixed income, same currency. */
  variable: Decimal;
  fixed: Decimal;
  /** Goal share of variable income over both, 0..100. */
  target: number;
}

export interface RebalancePlan {
  /** Share of variable income today, 0..100. */
  current: Decimal;
  /** Side that is short of the goal; null when within the tolerance or with nothing held. */
  buy: Side | null;
  /** To reach the goal by moving money: sell this much of the other side and buy `buy` with it. */
  move: Decimal;
  /**
   * To reach the goal without selling: this much new money, all into `buy`.
   * Null when no amount gets there (a 100% goal while holding the other side).
   */
  fresh: Decimal | null;
}

const ZERO = new Decimal(0);

/**
 * What it takes to bring variable vs fixed income back to the goal. Within
 * `tolerance` points of it nothing is suggested: prices move that much in a
 * week, and every trade has a cost.
 */
export function rebalancePlan(
  { variable, fixed, target }: RebalanceInput,
  tolerance = 1,
): RebalancePlan {
  const base = variable.plus(fixed);
  if (base.lte(0)) return { current: ZERO, buy: null, move: ZERO, fresh: null };
  const t = new Decimal(target).div(100);
  const current = variable.div(base).mul(100);
  // Positive: variable income is short by this much at today's total.
  const gap = base.mul(t).minus(variable);
  if (current.minus(target).abs().lte(tolerance))
    return { current, buy: null, move: ZERO, fresh: null };
  if (gap.gt(0)) {
    // (variable + x) / (base + x) = t
    const room = new Decimal(1).minus(t);
    return {
      current,
      buy: "variable",
      move: gap,
      fresh: room.isZero() ? null : gap.div(room),
    };
  }
  // variable / (base + x) = t
  return {
    current,
    buy: "fixed",
    move: gap.neg(),
    fresh: t.isZero() ? null : gap.neg().div(t),
  };
}

/**
 * How to split an amount about to be invested so the portfolio ends as close
 * to the goal as that amount allows, without selling anything.
 */
export function splitContribution(
  { variable, fixed, target }: RebalanceInput,
  amount: Decimal,
): { variable: Decimal; fixed: Decimal; after: Decimal } {
  const total = variable.plus(fixed).plus(amount);
  if (amount.lte(0) || total.lte(0))
    return { variable: ZERO, fixed: ZERO, after: ZERO };
  const wanted = total.mul(target).div(100).minus(variable);
  const toVariable = Decimal.max(ZERO, Decimal.min(amount, wanted));
  return {
    variable: toVariable,
    fixed: amount.minus(toVariable),
    after: variable.plus(toVariable).div(total).mul(100),
  };
}

export interface Weighted {
  key: string;
  value: Decimal;
}

/**
 * Spreads an amount over holdings in proportion to their size, which keeps
 * the mix inside that side as it is. Largest first; past `max`, the rest is
 * one line under `otherKey`.
 */
export function proRata(
  items: Weighted[],
  amount: Decimal,
  otherKey: string,
  max = 5,
): { key: string; amount: Decimal }[] {
  const held = items
    .filter((i) => i.value.gt(0))
    .sort((a, b) => b.value.comparedTo(a.value));
  const total = held.reduce((s, i) => s.plus(i.value), ZERO);
  if (total.isZero() || amount.lte(0)) return [];
  const lines = held.map((i) => ({
    key: i.key,
    amount: amount.mul(i.value).div(total),
  }));
  if (lines.length <= max) return lines;
  const top = lines.slice(0, max);
  const rest = lines.slice(max).reduce((s, l) => s.plus(l.amount), ZERO);
  return [...top, { key: otherKey, amount: rest }];
}
