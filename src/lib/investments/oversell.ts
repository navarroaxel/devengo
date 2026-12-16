import { computePosition, type PositionTxn } from "./positions";

/**
 * Whether `sale` sells units nothing held: the position's shortfall grows with
 * it. Comparing the shortfall (not just an oversold flag) keeps two things
 * right: with several racing sales stored, each one still sees the others'
 * excess and backs out, and a position already short from a partial import
 * does not block selling what is really there, nor let more uncovered units
 * through. An edit is compared with the sale as it was, so changing only the
 * price or selling fewer units of a short position is not refused.
 */
export function sellOversells(
  others: PositionTxn[],
  sale: PositionTxn,
  divisor: number,
  /** The sale as it was before an edit: the edit is judged against it. */
  previous?: PositionTxn,
): boolean {
  const baseline = previous ? [...others, previous] : others;
  return computePosition([...others, sale], divisor).shortfall.gt(
    computePosition(baseline, divisor).shortfall,
  );
}
