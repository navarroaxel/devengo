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
  // In cents, like what is shown: two halves that each round up would add
  // more than the amount typed.
  // Down, never up: what can be spent is what was typed, not a cent more.
  const budget = amount.toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const held = variable.plus(fixed);
  const total = held.plus(budget);
  if (total.lte(0)) return { variable: ZERO, fixed: ZERO, after: ZERO };
  // Less than a cent: nothing to place, and the mix stays where it is.
  if (budget.lte(0))
    return {
      variable: ZERO,
      fixed: ZERO,
      after: variable.div(held).mul(100),
    };
  const wanted = total.mul(target).div(100).minus(variable);
  const toVariable = Decimal.max(
    ZERO,
    Decimal.min(budget, wanted),
  ).toDecimalPlaces(2);
  return {
    variable: toVariable,
    // The other half takes what is left, so the two add up to the amount.
    fixed: budget.minus(toVariable),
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
 * one line under `otherKey`. Lines are in cents and add up to the amount in
 * cents exactly: what is left after rounding down goes, a cent each, to the
 * lines that lost the most.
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
  const budget = amount.toDecimalPlaces(2);
  if (total.isZero() || budget.lte(0)) return [];
  const cent = new Decimal("0.01");
  const exact = held.map((i) => budget.mul(i.value).div(total));
  const down = exact.map((e) => e.toDecimalPlaces(2, Decimal.ROUND_DOWN));
  let cents = budget
    .minus(down.reduce((s, d) => s.plus(d), ZERO))
    .div(cent)
    .toNumber();
  exact
    .map((e, i) => ({ i, lost: e.minus(down[i]) }))
    .sort((a, b) => b.lost.comparedTo(a.lost) || a.i - b.i)
    .forEach(({ i }) => {
      if (cents-- > 0) down[i] = down[i].plus(cent);
    });
  const lines = held.map((i, k) => ({ key: i.key, amount: down[k] }));
  if (lines.length <= max) return lines;
  const top = lines.slice(0, max);
  const rest = lines.slice(max).reduce((s, l) => s.plus(l.amount), ZERO);
  return [...top, { key: otherKey, amount: rest }];
}
