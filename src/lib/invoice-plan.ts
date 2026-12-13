import Decimal from "decimal.js";
import { monthsBetween } from "./salary";

/** Last calendar day (YYYY-MM-DD) of `month` (YYYY-MM). */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** Monthly invoice in ARS: fixed units times the current value of the unit. */
export const invoiceAmount = (units: Decimal.Value, unitValue: Decimal.Value) =>
  new Decimal(units).mul(unitValue).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

export interface InvoicePlanInput {
  name: string;
  unitName: string;
  units: Decimal.Value;
  unitValueArs: Decimal.Value;
  refPrefix: string;
  startMonth: string;
}

/**
 * The invoices a plan has accrued by `today`: one per month, dated on the
 * month's last day, so the current month only counts once it has ended. The
 * external ref is what makes re-running the accrual idempotent.
 */
export function dueInvoices(plan: InvoicePlanInput, today: string) {
  const amount = invoiceAmount(plan.units, plan.unitValueArs);
  return monthsBetween(plan.startMonth, today.slice(0, 7))
    .map((month) => ({ month, date: lastDayOfMonth(month) }))
    .filter(({ date }) => date <= today)
    .map(({ month, date }) => ({
      date,
      amount,
      description: `${plan.name} ${month}: ${new Decimal(plan.units).toFixed(2)} ${plan.unitName} x ${new Decimal(plan.unitValueArs).toFixed(2)}`,
      externalRef: `${plan.refPrefix}:${month}`,
    }));
}
