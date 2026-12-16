import Decimal from "decimal.js";

/**
 * Whether a typed quantity can be sold from a position: a positive number no
 * larger than what is held. Accepts a decimal comma like the amount schemas.
 */
export function canSell(quantity: string, held: string): boolean {
  const q = quantity.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,8})?$/.test(q)) return false;
  const d = new Decimal(q);
  return d.gt(0) && d.lte(held);
}
