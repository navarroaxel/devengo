import Decimal from "decimal.js";
import { effectivePrice } from "@/lib/investments/pricing";
import { computePosition, type PositionTxn } from "@/lib/investments/positions";
import type { InstrumentType } from "@/lib/investments/types";

export interface NwAccount {
  id: string;
  name: string;
  type: string;
  currency: string;
}

export interface NwInstrument {
  symbol: string;
  type: InstrumentType;
  currency: string;
  divisor: number;
}

export interface NwData {
  accounts: NwAccount[];
  /** Every cash movement per account: bank transactions and broker cash. */
  cash: { accountId: string; date: string; amount: string; currency: string }[];
  inv: (PositionTxn & { accountId: string; instrumentId: string })[];
  instruments: Map<string, NwInstrument>;
  /** Closing prices per instrument, ascending by date. */
  prices: Map<string, { date: string; close: string }[]>;
  stablecoinPeg: boolean;
  /** Converts into both display currencies at `date`; null if it can't. */
  toArsUsd: (
    amount: Decimal,
    currency: string,
    date: string,
  ) => Promise<{ ars: Decimal; usd: Decimal } | null>;
}

export interface Pair {
  ars: Decimal;
  usd: Decimal;
}

export interface NetWorth {
  date: string;
  total: Pair;
  byAccount: { accountId: string; name: string; value: Pair }[];
  /**
   * "cash", "debt" (credit cards, money owed), "receivable" (money owed to
   * the user) or an instrument type.
   */
  byType: Record<string, Pair>;
  /** Exposure by the currency things are held in. */
  byCurrency: Record<string, Pair>;
  /** Items skipped because no FX rate / unsupported currency. */
  unconverted: number;
  /** Positions valued at cost because no price existed yet. */
  unpriced: number;
}

const zero = (): Pair => ({ ars: new Decimal(0), usd: new Decimal(0) });
const addTo = (a: Pair, b: Pair) => {
  a.ars = a.ars.plus(b.ars);
  a.usd = a.usd.plus(b.usd);
};

/** Latest price on or before `date` (binary search over an ascending series). */
export function priceAt(
  series: { date: string; close: string }[] | undefined,
  date: string,
): { date: string; close: string } | null {
  if (!series?.length) return null;
  let lo = 0;
  let hi = series.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].date <= date) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found >= 0 ? series[found] : null;
}

/** Net worth as of `date`, from transactions and prices known on that date. */
export async function netWorthAt(d: NwData, date: string): Promise<NetWorth> {
  const out: NetWorth = {
    date,
    total: zero(),
    byAccount: [],
    byType: {},
    byCurrency: {},
    unconverted: 0,
    unpriced: 0,
  };
  const perAccount = new Map<string, Pair>();

  const book = async (
    accountId: string,
    type: string,
    currency: string,
    native: Decimal,
  ) => {
    if (native.isZero()) return;
    const v = await d.toArsUsd(native, currency, date);
    if (!v) {
      out.unconverted++;
      return;
    }
    addTo(out.total, v);
    addTo((out.byType[type] ??= zero()), v);
    addTo((out.byCurrency[currency] ??= zero()), v);
    addTo(
      perAccount.get(accountId) ??
        perAccount.set(accountId, zero()).get(accountId)!,
      v,
    );
  };

  const accountById = new Map(d.accounts.map((a) => [a.id, a]));

  // 1. Cash balances per account and currency.
  const cash = new Map<string, Decimal>();
  for (const c of d.cash) {
    if (c.date > date) continue;
    const k = `${c.accountId}|${c.currency}`;
    cash.set(k, (cash.get(k) ?? new Decimal(0)).plus(c.amount));
  }
  for (const [k, bal] of cash) {
    const [accountId, cur] = k.split("|");
    const type = accountById.get(accountId)?.type;
    const kind =
      type === "credit_card"
        ? "debt"
        : type === "receivable"
          ? "receivable"
          : "cash";
    await book(accountId, kind, cur, bal);
  }

  // 2. Open positions, valued at the latest price known on `date`.
  const groups = new Map<string, typeof d.inv>();
  for (const t of d.inv) {
    if (t.date > date) continue;
    const k = `${t.accountId}|${t.instrumentId}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const [k, txns] of groups) {
    const [accountId, instrumentId] = k.split("|");
    const inst = d.instruments.get(instrumentId);
    if (!inst) continue;
    const pos = computePosition(txns, inst.divisor);
    if (!pos.quantity.gt(0)) continue;

    const px = effectivePrice(
      inst.type,
      inst.currency,
      priceAt(d.prices.get(instrumentId), date),
      d.stablecoinPeg,
      date,
    );
    let value: Decimal;
    if (px) {
      value = pos.quantity.mul(px.close).div(inst.divisor);
    } else {
      value = pos.costBasis; // no price yet: carry at cost rather than drop to 0
      out.unpriced++;
    }
    await book(accountId, inst.type, inst.currency, value);
  }

  out.byAccount = [...perAccount].map(([accountId, value]) => ({
    accountId,
    name: accountById.get(accountId)?.name ?? "?",
    value,
  }));
  return out;
}

/**
 * Dates to snapshot when rebuilding history: weekly far back, daily for the
 * recent `dailyDays`, always ending on `today`.
 */
export function historyDates(
  first: string,
  today: string,
  dailyDays = 120,
): string[] {
  const ms = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const DAY = 86_400_000;
  const dailyFrom = ms(today) - dailyDays * DAY;
  const out: string[] = [];
  for (let t = ms(first); t <= ms(today);) {
    out.push(iso(t));
    t += t < dailyFrom ? 7 * DAY : DAY;
  }
  if (out.at(-1) !== today) out.push(today);
  return out;
}
