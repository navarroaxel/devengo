import Decimal from "decimal.js";

/** borrowed: the user owes the counterparty. lent: the counterparty owes the user. */
export type LoanDirection = "borrowed" | "lent";

export interface LoanView {
  id: string;
  counterparty: string;
  direction: LoanDirection;
  currency: string;
  notes: string;
  date: string;
  principal: string;
  paid: string;
  outstanding: string;
  payments: { id: string; date: string; amount: string; notes: string }[];
}

/** Message key for a lent loan's wording: "progress" -> "progressLent". */
export const loanKey = (key: string, direction: LoanDirection) =>
  direction === "lent" ? `${key}Lent` : key;

/** Prefix of the internal net worth accounts, so views can tell them apart from real ones. */
export const LOAN_ACCOUNT_PREFIX = "loan:";

/** Sum of outstanding amounts per currency, e.g. { USD: "150", ARS: "20000" }. */
export function outstandingByCurrency(
  loans: Pick<LoanView, "currency" | "outstanding">[],
): Record<string, string> {
  const out: Record<string, Decimal> = {};
  for (const l of loans)
    out[l.currency] = (out[l.currency] ?? new Decimal(0)).plus(l.outstanding);
  return Object.fromEntries(
    Object.entries(out)
      .filter(([, v]) => !v.isZero())
      .map(([k, v]) => [k, v.toFixed()]),
  );
}

/** Outstanding = principal minus payments, never below zero. */
export function outstanding(principal: string, payments: string[]): Decimal {
  const left = payments.reduce((s, p) => s.minus(p), new Decimal(principal));
  return left.isNegative() ? new Decimal(0) : left;
}
