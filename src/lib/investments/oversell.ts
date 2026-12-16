import { computePosition, type PositionTxn } from "./positions";

/**
 * Whether `sale` sells units nothing held: the position's shortfall grows with
 * it. Comparing the shortfall (not just an oversold flag) keeps two things
 * right: with several racing sales stored, each one still sees the others'
 * excess and backs out, and a position already short from a partial import
 * does not block selling what is really there, nor let more uncovered units
 * through.
 */
export function sellOversells(
  others: PositionTxn[],
  sale: PositionTxn,
  divisor: number,
): boolean {
  return computePosition([...others, sale], divisor).shortfall.gt(
    computePosition(others, divisor).shortfall,
  );
}
