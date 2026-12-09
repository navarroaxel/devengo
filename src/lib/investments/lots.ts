import Decimal from "decimal.js";
import type { PositionTxn } from "./positions";

export interface Lot {
  /** Purchase date; for interest, the latest payout date. */
  date: string;
  quantity: Decimal;
  /** Quoted price paid per unit (null for interest, which costs nothing). */
  unitPrice: Decimal | null;
  /** Cost of the units still held, buy fees included. */
  cost: Decimal;
  kind: "buy" | "interest";
}

/**
 * The purchases that still make up a position, oldest first. Sells consume
 * the oldest units first (FIFO), so what's left is what you'd see in a broker
 * that tracks lots. Interest units (earn / staking) have no cost; they're
 * merged into one row so a daily payout doesn't produce hundreds of lots.
 *
 * Note: the position's own average cost is weighted-average, so for a position
 * with sells the lot costs can differ slightly from `Position.costBasis`.
 */
export function openLots(txns: PositionTxn[], divisor: number): Lot[] {
  const div = new Decimal(divisor);
  const queue: Lot[] = [];
  for (const t of [...txns].sort((a, b) => a.date.localeCompare(b.date))) {
    if (t.type === "buy" && t.quantity && t.price) {
      const qty = new Decimal(t.quantity);
      queue.push({
        date: t.date,
        quantity: qty,
        unitPrice: new Decimal(t.price),
        cost: qty.mul(t.price).div(div).plus(t.fees),
        kind: "buy",
      });
    } else if (t.type === "interest" && t.quantity) {
      queue.push({
        date: t.date,
        quantity: new Decimal(t.quantity),
        unitPrice: null,
        cost: new Decimal(0),
        kind: "interest",
      });
    } else if (t.type === "sell" && t.quantity) {
      let left = new Decimal(t.quantity);
      while (left.gt(0) && queue.length) {
        const lot = queue[0];
        if (lot.quantity.lte(left)) {
          left = left.minus(lot.quantity);
          queue.shift();
        } else {
          const kept = lot.quantity.minus(left);
          lot.cost = lot.cost.mul(kept).div(lot.quantity);
          lot.quantity = kept;
          left = new Decimal(0);
        }
      }
    }
  }

  const buys = queue.filter((l) => l.kind === "buy");
  const interest = queue.filter((l) => l.kind === "interest");
  if (!interest.length) return buys;
  const merged: Lot = {
    date: interest
      .map((l) => l.date)
      .sort()
      .at(-1)!,
    quantity: interest.reduce((s, l) => s.plus(l.quantity), new Decimal(0)),
    unitPrice: null,
    cost: new Decimal(0),
    kind: "interest",
  };
  return [...buys, merged];
}
