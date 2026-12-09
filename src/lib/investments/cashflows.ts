import Decimal from "decimal.js";

/** One scheduled payment of a bond, per 100 nominal. */
export interface Cashflow {
  date: string;
  interestPer100: string;
  amortizationPer100: string;
  residualPct: string | null;
}

export interface Payment {
  date: string;
  interest: Decimal;
  amortization: Decimal;
  total: Decimal;
  /** Outstanding nominal (%) before this payment, if known. */
  residualPct: string | null;
}

/**
 * Future payments for a holding of `nominal` units, oldest first. Payments
 * dated today count as upcoming because the broker credits them that day.
 */
export function upcomingPayments(
  flows: Cashflow[],
  nominal: Decimal.Value,
  today: string,
): Payment[] {
  const n = new Decimal(nominal).div(100);
  return flows
    .filter((f) => f.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((f) => {
      const interest = n.mul(f.interestPer100);
      const amortization = n.mul(f.amortizationPer100);
      return {
        date: f.date,
        interest,
        amortization,
        total: interest.plus(amortization),
        residualPct: f.residualPct,
      };
    });
}
