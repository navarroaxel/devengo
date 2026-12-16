import type { TxnType } from "./types";

// Every type the form shows the instrument picker for. A fee may or may not
// belong to one; the others are about a single instrument. Deposits and
// withdrawals move the account's cash and have no instrument.
const WITH_INSTRUMENT: TxnType[] = [
  "buy",
  "sell",
  "dividend",
  "coupon",
  "amortization",
  "interest",
  "fee",
];

/**
 * The instrument a transaction of this type is saved with. The form keeps the
 * last picked instrument while its picker is hidden, so it must be dropped
 * here: a deposit saved with one would take that instrument's currency
 * instead of the account's.
 */
export function instrumentFor(
  type: TxnType,
  instrumentId: string | null,
): string | null {
  return WITH_INSTRUMENT.includes(type) ? instrumentId : null;
}
