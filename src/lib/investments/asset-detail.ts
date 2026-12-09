import Decimal from "decimal.js";
import type { Holding } from "@/server/services/investments";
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

/** Units of the underlying share behind a holding (CEDEARs convert by ratio). */
export const sharesOf = (h: Holding) =>
  h.cedearRatio ? h.position.quantity.div(h.cedearRatio) : h.position.quantity;

/** Totals, gain and payment schedules over every position of one asset. */
export function summarizeAsset(holdings: Holding[]) {
  const cur = holdings[0].currency;
  const sum = (pick: (h: Holding) => Decimal | null | undefined) =>
    holdings.reduce((s, h) => s.plus(pick(h) ?? 0), new Decimal(0));
  const totalBase = sum((h) => h.baseValue);
  const costBase = sum((h) => h.baseCost);
  const gain = totalBase.minus(costBase);

  // Stocks, ETFs and CEDEARs are shown per underlying share, in USD: that is
  // the exposure that matters; the CEDEAR count and ratio stay as a gray note.
  const equity = holdings.every(
    (h) =>
      (h.type === "stock" || h.type === "etf" || h.type === "cedear") &&
      (h.type !== "cedear" || h.cedearRatio),
  );

  // The schedule is per listing; it is only added up across accounts of one.
  const bySymbol = new Map<string, Holding[]>();
  for (const h of holdings)
    bySymbol.set(h.symbol, [...(bySymbol.get(h.symbol) ?? []), h]);
  const schedules = [...bySymbol.entries()]
    .map(([sym, hs]) => ({
      sym,
      currency: hs[0].currency,
      rows: buildAgenda(hs.flatMap((h) => h.payments)),
    }))
    .filter((s) => s.rows.length);
  const next = schedules
    .flatMap((s) => s.rows.map((r) => ({ ...r, sym: s.sym, c: s.currency })))
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  return {
    cur,
    mixedCurrency: holdings.some((h) => h.currency !== cur),
    totalBase,
    costBase,
    gain,
    gainPct: costBase.gt(0) ? gain.div(costBase).times(100) : null,
    equity,
    totalShares: holdings.reduce((n, h) => n.plus(sharesOf(h)), new Decimal(0)),
    schedules,
    next,
  };
}
