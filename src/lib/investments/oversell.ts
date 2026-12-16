import { computePosition, type PositionTxn } from "./positions";

/**
 * Whether `sale` takes the position past zero: it is oversold with the sale
 * and was not without it. A position that was already short (a partial
 * import with missing buys) does not block selling what is really there.
 */
export function sellOversells(
  others: PositionTxn[],
  sale: PositionTxn,
  divisor: number,
): boolean {
  return (
    !computePosition(others, divisor).oversold &&
    computePosition([...others, sale], divisor).oversold
  );
}
