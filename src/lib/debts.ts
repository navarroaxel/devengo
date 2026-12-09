import Decimal from "decimal.js";

export interface DebtView {
  id: string;
  creditor: string;
  currency: string;
  note: string;
  date: string;
  amount: string;
  paid: string;
  outstanding: string;
  payments: { id: string; date: string; amount: string; note: string }[];
}

/** Outstanding = original amount minus payments, never below zero. */
export function outstanding(amount: string, payments: string[]): Decimal {
  const left = payments.reduce((s, p) => s.minus(p), new Decimal(amount));
  return left.isNegative() ? new Decimal(0) : left;
}
