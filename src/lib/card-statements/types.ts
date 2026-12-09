export type CardId = "visa" | "mc-macro" | "mc-ciudad" | "mc-mp";
export type Layout = "visa" | "mastercard" | "mercadopago";

/**
 * Amounts are decimal strings in the statement's own sign convention:
 * positive = charge, negative = credit/refund/payment.
 */
export interface StatementLine {
  date: string; // YYYY-MM-DD, as printed on the line
  description: string;
  ars: string | null;
  usd: string | null;
  instalment: { n: number; m: number } | null;
  reference: string | null; // coupon / voucher number
  // Only "expense" lines are imported; payments and debt transfers are not spending.
  kind: "expense" | "payment" | "transfer";
}

export interface StatementCheck {
  name: string;
  expected: string;
  actual: string;
}

export interface ParsedStatement {
  layout: Layout;
  closingDate: string; // YYYY-MM-DD
  lines: StatementLine[];
  // Every check compares a printed figure with what the parsed lines add up to.
  checks: StatementCheck[];
}
