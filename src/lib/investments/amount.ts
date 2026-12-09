import Decimal from "decimal.js";
import type { TxnType } from "./types";

export interface AmountInput {
  type: TxnType;
  quantity?: string | null;
  price?: string | null;
  fees?: string | null;
  /** Gross cash amount, for non-trade rows. Always entered positive. */
  amount?: string | null;
}

const num = (v: string | null | undefined) =>
  new Decimal((v ?? "0").replace(",", ".") || "0");

/**
 * Signed cash effect on the account: buys cost money (fees included), sells
 * and income bring it in (net of fees), withdrawals and account fees leave.
 */
export function cashAmount(i: AmountInput, divisor: number): Decimal {
  const fees = num(i.fees);
  switch (i.type) {
    case "buy":
      return num(i.quantity).mul(num(i.price)).div(divisor).plus(fees).neg();
    case "sell":
      return num(i.quantity).mul(num(i.price)).div(divisor).minus(fees);
    case "dividend":
    case "coupon":
    case "amortization":
    case "deposit":
      return num(i.amount).minus(fees);
    case "interest":
      return new Decimal(0); // paid in units, not cash
    case "withdrawal":
    case "fee":
      return num(i.amount).plus(fees).neg();
  }
}
