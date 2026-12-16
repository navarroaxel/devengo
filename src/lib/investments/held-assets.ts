import { underlying } from "./exposure";
import { computePosition, type PositionTxn } from "./positions";

export interface HeldRow extends PositionTxn {
  accountId: string;
  instrumentId: string;
  symbol: string;
  divisor: number;
}

/**
 * Asset-page keys (SPY covers SPY.AR) that still have a position. Same rule as
 * the holdings list, which the asset page reads: one position per account and
 * instrument, in date order, a sale never takes more than what was there, and
 * the asset counts as held if any of them is positive. A plain net sum would
 * differ on partial histories (a sale of 10 before a buy of 10 leaves 10).
 */
export function heldAssetKeys(rows: HeldRow[]): Set<string> {
  const buckets = new Map<string, HeldRow[]>();
  for (const r of rows) {
    const k = `${r.accountId}|${r.instrumentId}`;
    // Append in place: copying the bucket per row is quadratic on long histories.
    const list = buckets.get(k);
    if (list) list.push(r);
    else buckets.set(k, [r]);
  }
  const held = new Set<string>();
  for (const list of buckets.values()) {
    if (computePosition(list, list[0].divisor).quantity.gt(0)) {
      held.add(underlying(list[0].symbol).toUpperCase());
    }
  }
  return held;
}
