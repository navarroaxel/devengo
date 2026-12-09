import Decimal from "decimal.js";

export type CashKind = "interest" | "amortization" | "earn";

/** One future payment from an investment, in the currency it is paid in. */
export interface CashEvent {
  date: string;
  kind: CashKind;
  symbol: string;
  accountName: string;
  currency: string;
  amount: Decimal;
  /** Payments folded into this event (earn interest is paid daily). */
  count?: number;
}

export interface MonthGroup {
  month: string;
  events: CashEvent[];
  /** Total per kind, in the display currency. */
  byKind: Record<CashKind, Decimal>;
  total: Decimal;
}

/** Splits a bond payment into its interest and amortization events (zeros dropped). */
export function bondEvents(
  p: { date: string; interest: Decimal; amortization: Decimal },
  info: { symbol: string; accountName: string; currency: string },
): CashEvent[] {
  const out: CashEvent[] = [];
  if (p.interest.gt(0))
    out.push({ ...info, date: p.date, kind: "interest", amount: p.interest });
  if (p.amortization.gt(0))
    out.push({
      ...info,
      date: p.date,
      kind: "amortization",
      amount: p.amortization,
    });
  return out;
}

/**
 * Events up to `until`, oldest first, grouped by month. `toDisplay` converts an
 * event into the display currency, so each group can add up its total.
 */
export function groupByMonth(
  events: CashEvent[],
  toDisplay: (e: CashEvent) => Decimal,
  until?: string,
): MonthGroup[] {
  const sorted = events
    .filter((e) => !until || e.date <= until)
    // Within a month the dated bond payments come first and the crypto
    // interest (a monthly total with no single day) closes the list.
    .sort(
      (a, b) =>
        a.date.slice(0, 7).localeCompare(b.date.slice(0, 7)) ||
        Number(a.kind === "earn") - Number(b.kind === "earn") ||
        a.date.localeCompare(b.date) ||
        a.symbol.localeCompare(b.symbol),
    );
  const groups = new Map<string, MonthGroup>();
  for (const e of sorted) {
    const month = e.date.slice(0, 7);
    const g = groups.get(month) ?? {
      month,
      events: [],
      byKind: {
        interest: new Decimal(0),
        amortization: new Decimal(0),
        earn: new Decimal(0),
      },
      total: new Decimal(0),
    };
    const v = toDisplay(e);
    g.events.push(e);
    g.byKind[e.kind] = g.byKind[e.kind].plus(v);
    g.total = g.total.plus(v);
    groups.set(month, g);
  }
  return [...groups.values()];
}

/**
 * Earn deposits pay every day or few days, which would bury the bonds. This
 * folds each month's earn payouts of one asset and account into a single event
 * dated at the last payout, leaving every other kind untouched.
 */
export function collapseEarn(events: CashEvent[]): CashEvent[] {
  const rest: CashEvent[] = [];
  const folded = new Map<string, CashEvent>();
  for (const e of events) {
    if (e.kind !== "earn") {
      rest.push(e);
      continue;
    }
    const key = `${e.date.slice(0, 7)}|${e.symbol}|${e.accountName}`;
    const f = folded.get(key);
    if (!f) folded.set(key, { ...e, count: 1 });
    else {
      f.amount = f.amount.plus(e.amount);
      f.count = (f.count ?? 1) + 1;
      if (e.date > f.date) f.date = e.date;
    }
  }
  return [...rest, ...folded.values()];
}
