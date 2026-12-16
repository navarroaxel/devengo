import Decimal from "decimal.js";
import type { TxnType } from "./types";

export interface PositionTxn {
  date: string;
  type: TxnType;
  quantity: string | null;
  price: string | null;
  fees: string;
  amount: string;
}

export interface Position {
  quantity: Decimal;
  /** Total cost of what is still held, fees included. */
  costBasis: Decimal;
  /** Average cost per quote unit (same unit as price). */
  avgCost: Decimal;
  realizedPnl: Decimal;
  /** Dividends + coupons + amortizations received. */
  income: Decimal;
  /** True if sells exceeded holdings (missing buys, e.g. partial import). */
  oversold: boolean;
  /** Units sold that no earlier holding covered; 0 unless `oversold`. */
  shortfall: Decimal;
}

const ZERO = new Decimal(0);

const dayRank = (t: PositionTxn) => (t.type === "sell" ? 1 : 0);

/**
 * Weighted-average-cost position from an instrument's transactions in one
 * account. Buy fees add to cost; sell fees reduce proceeds. `divisor` is the
 * quote unit (100 for bonds quoted per 100 nominal).
 */
export function computePosition(
  txns: PositionTxn[],
  divisor: number,
): Position {
  // Same-day rows have no stored order, so fix one: a day's buys come before
  // its sales. Otherwise the result would depend on the order the database
  // happens to return them in.
  const sorted = [...txns].sort(
    (a, b) => a.date.localeCompare(b.date) || dayRank(a) - dayRank(b),
  );
  let qty = ZERO;
  let cost = ZERO;
  let realized = ZERO;
  let income = ZERO;
  let oversold = false;
  let shortfall = ZERO;
  const div = new Decimal(divisor);

  for (const t of sorted) {
    if (t.type === "buy" && t.quantity && t.price) {
      qty = qty.plus(t.quantity);
      cost = cost
        .plus(new Decimal(t.quantity).mul(t.price).div(div))
        .plus(t.fees);
    } else if (t.type === "interest" && t.quantity) {
      // Free units: quantity grows, cost stays, so the average cost drops.
      qty = qty.plus(t.quantity);
    } else if (t.type === "sell" && t.quantity && t.price) {
      const sold = new Decimal(t.quantity);
      const proceeds = sold.mul(t.price).div(div).minus(t.fees);
      if (sold.gt(qty)) {
        oversold = true;
        shortfall = shortfall.plus(sold.minus(qty));
      }
      const matched = Decimal.min(sold, qty);
      const avg = qty.gt(0) ? cost.div(qty) : ZERO;
      const costRemoved = avg.mul(matched);
      realized = realized.plus(proceeds).minus(costRemoved);
      cost = cost.minus(costRemoved);
      qty = qty.minus(matched);
    } else if (
      t.type === "dividend" ||
      t.type === "coupon" ||
      t.type === "amortization"
    ) {
      income = income.plus(new Decimal(t.amount));
    }
  }

  return {
    quantity: qty,
    costBasis: cost,
    avgCost: qty.gt(0) ? cost.div(qty).mul(div) : ZERO,
    realizedPnl: realized,
    income,
    oversold,
    shortfall,
  };
}

/** Market value in the instrument's currency. */
export function marketValue(quantity: Decimal, price: string, divisor: number) {
  return quantity.mul(price).div(divisor);
}
