import "server-only";
import Decimal from "decimal.js";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { upcomingPayments, type Payment } from "@/lib/investments/cashflows";
import { openLots, type Lot } from "@/lib/investments/lots";
import { adjustForSplits, readSplits } from "@/lib/investments/splits";
import { effectivePrice } from "@/lib/investments/pricing";
import { baseTarget } from "@/lib/schemas/settings";
import {
  computePosition,
  marketValue,
  type Position,
} from "@/lib/investments/positions";
import type {
  InstrumentType,
  ProviderSymbols,
  TxnType,
} from "@/lib/investments/types";
import { getDb } from "@/server/db";
import {
  bondCashflow,
  financeAccount,
  instrument,
  investmentTxn,
  price,
} from "@/server/db/schema";
import type {
  InstrumentRef,
  PriceQuote,
} from "@/server/providers/price-provider";
import { iolHistory } from "@/server/providers/iol";
import { PRICE_PROVIDERS } from "@/server/providers/prices";
import { convert } from "./fx";
import { loadRateTable } from "./fx-db";

const sym = (p: unknown) => (p ?? {}) as ProviderSymbols;

// ---------- prices ----------

export async function upsertPrices(quotes: PriceQuote[]) {
  const CHUNK = 1000;
  for (let i = 0; i < quotes.length; i += CHUNK) {
    await getDb()
      .insert(price)
      .values(quotes.slice(i, i + CHUNK))
      .onConflictDoUpdate({
        target: [price.instrumentId, price.date, price.source],
        set: { close: sqlExcluded("close"), updatedAt: new Date() },
      });
  }
}

function sqlExcluded(col: string) {
  return sql.raw(`excluded."${col}"`);
}

async function mappedInstruments(userId?: string): Promise<InstrumentRef[]> {
  const rows = await getDb()
    .select()
    .from(instrument)
    .where(userId ? eq(instrument.userId, userId) : undefined);
  return rows
    .map((r) => ({
      id: r.id,
      symbol: r.symbol,
      currency: r.currency,
      providerSymbols: sym(r.providerSymbols),
      splits: readSplits(r.metadata),
    }))
    .filter((r) => Object.keys(r.providerSymbols).length > 0);
}

/**
 * Pulls recent closes from every provider that knows the instrument. A
 * failing provider is skipped, not fatal: tomorrow's run retries.
 */
export async function refreshPrices(today: string, userId?: string) {
  const instruments = await mappedInstruments(userId);
  let fetched = 0;
  const failed: string[] = [];
  for (const p of PRICE_PROVIDERS) {
    const mine = instruments.filter((i) => p.supports(i));
    if (!mine.length) continue;
    try {
      const quotes = await p.latest(mine, today);
      await upsertPrices(quotes);
      fetched += quotes.length;
    } catch (e) {
      failed.push(`${p.source}: ${(e as Error).message}`);
    }
  }
  return { instruments: instruments.length, fetched, failed };
}

/** Full-history load for one or all instruments (script / on demand). */
export async function backfillPrices(only?: string) {
  const instruments = (await mappedInstruments()).filter(
    (i) => !only || i.symbol === only.toUpperCase(),
  );
  let stored = 0;
  const failed: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const i of instruments) {
    let found = 0;
    for (const p of PRICE_PROVIDERS.filter((x) => x.supports(i))) {
      try {
        const quotes = adjustForSplits(await p.history(i), i.splits ?? []);
        await upsertPrices(quotes);
        stored += quotes.length;
        found += quotes.length;
      } catch (e) {
        failed.push(`${i.symbol}/${p.source}: ${(e as Error).message}`);
      }
    }
    // Last resort for what is listed in Argentina but has no history at the
    // other providers (many CEDEARs, recent bonds and ONs). Never on top of
    // another source: two sources on one day would fight over the price.
    const listed = i.providerSymbols.data912?.symbol;
    if (found === 0 && listed) {
      try {
        const quotes = adjustForSplits(
          await iolHistory(i, listed, today),
          i.splits ?? [],
        );
        await upsertPrices(quotes);
        stored += quotes.length;
      } catch (e) {
        failed.push(`${i.symbol}/iol: ${(e as Error).message}`);
      }
    }
  }
  return { instruments: instruments.length, stored, failed };
}

// ---------- catalog / transactions ----------

/** Latest known price per instrument (most recent date wins). */
async function latestPrices(ids: string[]) {
  if (!ids.length) return new Map<string, { close: string; date: string }>();
  const rows = await getDb()
    .selectDistinctOn([price.instrumentId], {
      instrumentId: price.instrumentId,
      close: price.close,
      date: price.date,
    })
    .from(price)
    .where(inArray(price.instrumentId, ids))
    .orderBy(price.instrumentId, desc(price.date));
  return new Map(rows.map((r) => [r.instrumentId, r]));
}

export async function listInstruments(userId: string) {
  const rows = await getDb()
    .select()
    .from(instrument)
    .where(eq(instrument.userId, userId))
    .orderBy(asc(instrument.symbol));
  const prices = await latestPrices(rows.map((r) => r.id));
  return rows.map((r) => ({
    ...r,
    providerSymbols: sym(r.providerSymbols),
    lastPrice: prices.get(r.id) ?? null,
  }));
}

export async function listInvestmentTxns(
  userId: string,
  f: {
    accountId?: string;
    instrumentId?: string;
    type?: TxnType;
    instrumentTypes?: InstrumentType[];
    /** Inclusive date range (YYYY-MM-DD). */
    from?: string;
    to?: string;
  },
) {
  const conds = [eq(investmentTxn.userId, userId)];
  if (f.from) conds.push(gte(investmentTxn.date, f.from));
  if (f.to) conds.push(lte(investmentTxn.date, f.to));
  if (f.accountId) conds.push(eq(investmentTxn.accountId, f.accountId));
  if (f.instrumentId)
    conds.push(eq(investmentTxn.instrumentId, f.instrumentId));
  if (f.type) conds.push(eq(investmentTxn.type, f.type));
  if (f.instrumentTypes)
    conds.push(inArray(instrument.type, f.instrumentTypes));
  return getDb()
    .select({
      id: investmentTxn.id,
      date: investmentTxn.date,
      type: investmentTxn.type,
      accountId: investmentTxn.accountId,
      accountName: financeAccount.name,
      instrumentId: investmentTxn.instrumentId,
      symbol: instrument.symbol,
      quantity: investmentTxn.quantity,
      price: investmentTxn.price,
      fees: investmentTxn.fees,
      amount: investmentTxn.amount,
      currency: investmentTxn.currency,
    })
    .from(investmentTxn)
    .innerJoin(financeAccount, eq(financeAccount.id, investmentTxn.accountId))
    .leftJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
    .where(and(...conds))
    .orderBy(desc(investmentTxn.date), desc(investmentTxn.createdAt))
    .limit(200);
}

// ---------- holdings ----------

const cedearRatioOf = (m: unknown): number | null => {
  const r = (m as { cedearRatio?: unknown } | null)?.cedearRatio;
  return typeof r === "number" && r > 0 ? r : null;
};

export interface Holding {
  accountId: string;
  accountName: string;
  instrumentId: string;
  symbol: string;
  name: string;
  type: InstrumentType;
  currency: string;
  position: Position;
  /** Quote unit (100 for bonds) and the purchases still held, oldest first. */
  divisor: number;
  /** CEDEARs per underlying share (BYMA ratio), when known. */
  cedearRatio: number | null;
  lots: Lot[];
  /** Scheduled bond/ON payments still to come, scaled to the nominal held. */
  payments: Payment[];
  price: string | null;
  priceDate: string | null;
  marketValue: Decimal | null;
  unrealized: Decimal | null;
  /** Market value and cost in the user's display currency (null if no FX). */
  baseValue: Decimal | null;
  baseCost: Decimal | null;
}

const TYPE_DISPLAY_ORDER: InstrumentType[] = [
  "etf",
  "stock",
  "cedear",
  "bond",
  "lecap",
  "boncap",
  "on",
  "fci",
  "crypto",
  "stablecoin",
];

export interface HoldingGroup {
  accountId: string;
  accountName: string;
  types: { type: InstrumentType; rows: Holding[]; baseValue: Decimal }[];
  baseValue: Decimal;
}

export interface HoldingsOptions {
  /** Restrict to these instrument types (e.g. crypto page). */
  types?: InstrumentType[];
  /** Value USD stablecoins at exactly 1 USD. Defaults to true. */
  stablecoinPeg?: boolean;
  /** Ignore transactions dated after this day (a scheduled buy is not held yet). */
  asOf?: string;
  /** Only this account: skips valuing everything else. */
  accountId?: string;
}

export async function getHoldings(
  userId: string,
  today: string,
  baseCurrencySetting: string,
  opts: HoldingsOptions = {},
) {
  const target = baseTarget(baseCurrencySetting);
  const rows = await getDb()
    .select({
      accountId: investmentTxn.accountId,
      accountName: financeAccount.name,
      instrumentId: instrument.id,
      symbol: instrument.symbol,
      name: instrument.name,
      type: instrument.type,
      currency: instrument.currency,
      divisor: instrument.priceDivisor,
      metadata: instrument.metadata,
      txType: investmentTxn.type,
      date: investmentTxn.date,
      quantity: investmentTxn.quantity,
      price: investmentTxn.price,
      fees: investmentTxn.fees,
      amount: investmentTxn.amount,
    })
    .from(investmentTxn)
    .innerJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
    .innerJoin(financeAccount, eq(financeAccount.id, investmentTxn.accountId))
    .where(
      and(
        eq(investmentTxn.userId, userId),
        opts.types ? inArray(instrument.type, opts.types) : undefined,
        opts.asOf ? lte(investmentTxn.date, opts.asOf) : undefined,
        opts.accountId
          ? eq(investmentTxn.accountId, opts.accountId)
          : undefined,
      ),
    );

  const buckets = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = `${r.accountId}|${r.instrumentId}`;
    buckets.set(k, [...(buckets.get(k) ?? []), r]);
  }

  const prices = await latestPrices([
    ...new Set(rows.map((r) => r.instrumentId)),
  ]);
  const lookup = await loadRateTable(target.rateType, today);
  const flowRows = await getDb()
    .select()
    .from(bondCashflow)
    .where(
      inArray(bondCashflow.instrumentId, [
        ...new Set(rows.map((r) => r.instrumentId)),
      ]),
    );
  const flows = new Map<string, typeof flowRows>();
  for (const r of flowRows)
    flows.set(r.instrumentId, [...(flows.get(r.instrumentId) ?? []), r]);

  const holdings: Holding[] = [];
  for (const list of buckets.values()) {
    const f = list[0];
    const txns = list.map((r) => ({
      date: r.date,
      type: r.txType,
      quantity: r.quantity,
      price: r.price,
      fees: r.fees,
      amount: r.amount,
    }));
    const position = computePosition(txns, f.divisor);
    const lots = openLots(txns, f.divisor);
    if (!position.quantity.gt(0)) continue; // closed positions
    const p = effectivePrice(
      f.type,
      f.currency,
      prices.get(f.instrumentId) ?? null,
      opts.stablecoinPeg ?? true,
      today,
    );
    const mv = p ? marketValue(position.quantity, p.close, f.divisor) : null;

    const toBase = async (v: Decimal | null) => {
      if (!v) return null;
      try {
        return await convert(
          v,
          f.currency,
          target.currency,
          today,
          target.rateType,
          lookup,
        );
      } catch {
        return null; // no rate or unsupported currency (e.g. crypto in Phase 6)
      }
    };
    holdings.push({
      accountId: f.accountId,
      accountName: f.accountName,
      instrumentId: f.instrumentId,
      symbol: f.symbol,
      name: f.name,
      type: f.type,
      currency: f.currency,
      position,
      divisor: f.divisor,
      cedearRatio: cedearRatioOf(f.metadata),
      lots,
      payments: upcomingPayments(
        flows.get(f.instrumentId) ?? [],
        position.quantity,
        today,
      ),
      price: p?.close ?? null,
      priceDate: p?.date ?? null,
      marketValue: mv,
      unrealized: mv ? mv.minus(position.costBasis) : null,
      baseValue: await toBase(mv),
      baseCost: await toBase(position.costBasis),
    });
  }

  const groups = new Map<string, HoldingGroup>();
  for (const h of holdings.sort((a, b) => a.symbol.localeCompare(b.symbol))) {
    let g = groups.get(h.accountId);
    if (!g) {
      g = {
        accountId: h.accountId,
        accountName: h.accountName,
        types: [],
        baseValue: new Decimal(0),
      };
      groups.set(h.accountId, g);
    }
    let t = g.types.find((x) => x.type === h.type);
    if (!t) {
      t = { type: h.type, rows: [], baseValue: new Decimal(0) };
      g.types.push(t);
    }
    t.rows.push(h);
    if (h.baseValue) {
      t.baseValue = t.baseValue.plus(h.baseValue);
      g.baseValue = g.baseValue.plus(h.baseValue);
    }
  }
  // Display order inside an account: ETFs above stocks, then the rest.
  const rank = (t: InstrumentType) => TYPE_DISPLAY_ORDER.indexOf(t);
  for (const g of groups.values())
    g.types.sort((x, y) => rank(x.type) - rank(y.type));
  const list = [...groups.values()].sort((a, b) =>
    a.accountName.localeCompare(b.accountName),
  );
  const total = list.reduce((s, g) => s.plus(g.baseValue), new Decimal(0));
  return { groups: list, total, target };
}

/**
 * Re-derives stored cash amounts after an instrument's quote unit or currency
 * changes. Buy/sell amounts come from quantity x price / divisor, so they must
 * follow; income and fee rows hold the gross amount the user entered and keep it.
 */
export async function applyInstrumentUnitChange(
  userId: string,
  instrumentId: string,
  currencyCode: string,
  divisor: number,
) {
  await getDb()
    .update(investmentTxn)
    .set({
      currency: currencyCode,
      amount: sql`case ${investmentTxn.type}
        when 'buy' then -(${investmentTxn.quantity} * ${investmentTxn.price} / ${divisor}) - ${investmentTxn.fees}
        when 'sell' then (${investmentTxn.quantity} * ${investmentTxn.price} / ${divisor}) - ${investmentTxn.fees}
        else ${investmentTxn.amount} end`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(investmentTxn.userId, userId),
        eq(investmentTxn.instrumentId, instrumentId),
      ),
    );
}
