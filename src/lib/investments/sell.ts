import Decimal from "decimal.js";

/**
 * A typed positive amount (a quantity or a price), in the syntax the server
 * schema accepts: a decimal comma, at most 8 decimals, no trailing separator.
 */
export function validQuantity(quantity: string): boolean {
  const q = quantity.trim().replace(",", ".");
  return /^\d+(\.\d{1,8})?$/.test(q) && new Decimal(q).gt(0);
}

/** Whether a typed quantity can be sold: valid and no larger than what is held. */
export function canSell(quantity: string, held: string): boolean {
  return (
    validQuantity(quantity) &&
    new Decimal(quantity.trim().replace(",", ".")).lte(held)
  );
}
