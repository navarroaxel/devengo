import Decimal from "decimal.js";

/** Account types whose balance is just its movements, so it can be adjusted. */
export const ADJUSTABLE_TYPES = ["bank", "wallet", "cash"] as const;

export const isAdjustable = (type: string) =>
  (ADJUSTABLE_TYPES as readonly string[]).includes(type);

/**
 * What to add to the calculated balance so it equals the real one, or null
 * when they already match. Positive: money the account has that was not
 * recorded; negative: money recorded that is not there.
 */
export function adjustmentFor(
  calculated: Decimal.Value,
  actual: Decimal.Value,
): Decimal | null {
  const diff = new Decimal(actual).minus(calculated);
  return diff.isZero() ? null : diff;
}
