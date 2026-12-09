import Decimal from "decimal.js";
import { underlying } from "./exposure";

/** True when a holding's symbol belongs to the asset page `key` (SPY covers SPY.AR). */
export const belongsToAsset = (symbol: string, key: string): boolean =>
  underlying(symbol).toUpperCase() === key.toUpperCase();

export interface AgendaInput {
  date: string;
  interest: Decimal;
  amortization: Decimal;
  total: Decimal;
  residualPct: string | null;
}

export interface AgendaRow {
  date: string;
  interest: Decimal;
  amortization: Decimal;
  total: Decimal;
  residualPct: string | null;
  /** Running total of this and every earlier payment in the agenda. */
  cumulative: Decimal;
}

/**
 * One row per payment date, adding up the same payment across accounts, with
 * a running total so the page can show how much is still to be collected.
 */
export function buildAgenda(payments: AgendaInput[]): AgendaRow[] {
  const by = new Map<string, AgendaInput>();
  for (const p of payments) {
    const cur = by.get(p.date);
    by.set(
      p.date,
      cur
        ? {
            ...cur,
            interest: cur.interest.plus(p.interest),
            amortization: cur.amortization.plus(p.amortization),
            total: cur.total.plus(p.total),
          }
        : p,
    );
  }
  let acc = new Decimal(0);
  return [...by.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => {
      acc = acc.plus(p.total);
      return { ...p, cumulative: acc };
    });
}
