import Decimal from "decimal.js";

/** Last calendar day (YYYY-MM-DD) of `month` (YYYY-MM). */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** Monthly invoice in ARS: fixed units times the current value of the unit. */
export const invoiceAmount = (units: Decimal.Value, unitValue: Decimal.Value) =>
  new Decimal(units).mul(unitValue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
