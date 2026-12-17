import Decimal from "decimal.js";
import { and, eq, inArray, lte } from "drizzle-orm";
import {
  performanceKey,
  summarizePerformance,
  type PerformanceInput,
} from "@/lib/investments/performance";
import { benchmarkValue, closeOnOrBefore } from "@/lib/investments/benchmark";
import {
  activeSpan,
  daysBetweenDates,
  xirrLog,
  type Flow,
} from "@/lib/investments/xirr";
import { getDb } from "@/server/db";
import { financeAccount, instrument, investmentTxn } from "@/server/db/schema";
import { BENCHMARK_FROM, benchmarkCloses } from "./benchmark";
import { convert } from "./fx";
import { loadRateTable } from "./fx-db";
import { incomeSide, rentType } from "@/lib/distribution";
import type { InstrumentType } from "@/lib/investments/types";
import { cclOverMep, fxAdjFor } from "./asset-detail";
import { getHoldings } from "./investments";
import { computePosition } from "@/lib/investments/positions";
import { buildReturnSeries, type SeriesTxn } from "./performance-series";

/**
 * Real return per asset in USD (MEP): what was paid at each purchase date's
 * rate against today's value, plus every payment received. Holding the same
 * ARS CEDEAR through a peso devaluation therefore shows its dollar result.
 */
export async function getPerformance(
  userId: string,
  today: string,
  stablecoinPeg?: boolean,
) {
  const { groups } = await getHoldings(userId, today, "USD_MEP", {
    stablecoinPeg,
  });
  const holdings = groups.flatMap((g) => g.types.flatMap((t) => t.rows));
  const lookup = await loadRateTable("mep", today);
  const toUsd = (amount: Decimal.Value, cur: string, date: string) =>
    convert(amount, cur, "USD", date, "mep", lookup).catch(() => null);

  const ids = [...new Set(holdings.map((h) => h.instrumentId))];
  const paid = ids.length
    ? await getDb()
        .select({
          instrumentId: investmentTxn.instrumentId,
          date: investmentTxn.date,
          currency: investmentTxn.currency,
          amount: investmentTxn.amount,
        })
        .from(investmentTxn)
        .where(
          and(
            eq(investmentTxn.userId, userId),
            inArray(investmentTxn.instrumentId, ids),
            inArray(investmentTxn.type, [
              "dividend",
              "coupon",
              "amortization",
              "interest",
            ]),
          ),
        )
    : [];
  const incomeById = new Map<string, Decimal>();
  for (const p of paid) {
    if (!p.instrumentId || p.amount == null) continue;
    const usd = await toUsd(p.amount, p.currency, p.date);
    if (usd)
      incomeById.set(
        p.instrumentId,
        (incomeById.get(p.instrumentId) ?? new Decimal(0)).plus(usd),
      );
  }

  const inputs: PerformanceInput[] = [];
  const seenIncome = new Set<string>();
  for (const h of holdings) {
    if (!h.baseValue) continue;
    // Cost at each purchase date's rate; if any lot has no rate, the whole
    // position falls back to its cost at today's rate.
    let invested: Decimal | null = new Decimal(0);
    for (const lot of h.lots) {
      if (lot.kind !== "buy") continue;
      const usd = await toUsd(lot.cost, h.currency, lot.date);
      invested = usd && invested ? invested.plus(usd) : null;
    }
    invested ??= h.baseCost ?? new Decimal(0);
    // Income belongs to the instrument, which can sit in several accounts.
    const income = seenIncome.has(h.instrumentId)
      ? new Decimal(0)
      : (incomeById.get(h.instrumentId) ?? new Decimal(0));
    seenIncome.add(h.instrumentId);
    inputs.push({
      key: performanceKey(h.symbol, h.type),
      name: h.name,
      invested,
      value: h.baseValue,
      income,
    });
  }
  return summarizePerformance(inputs);
}

export interface ReturnLine {
  /** Account id, asset key, "variable", "fixed", "maturity" or "total". */
  key: string;
  name: string;
  /** Money put in minus money taken out, in USD. */
  netInvested: Decimal;
  /** Market value today in USD. */
  value: Decimal;
  /** Value minus net invested. */
  gain: Decimal;
  /** Date of the first flow, and days from it to the last (today while still invested). */
  since: string;
  days: number;
  /** A flow could not be converted, so the return would leave it out. */
  incomplete: boolean;
  /** ln(1 + money-weighted annual return); null when it cannot be solved. */
  rate: number | null;
  /** Same, for the same flows invested in the benchmark up to the same day; null without price history. */
  benchmarkRate: number | null;
}

/**
 * Money-weighted return (XIRR) in USD (MEP) of everything ever invested, sold
 * positions included, for the whole portfolio and per account, next to what
 * the same flows would have earned in the S&P 500.
 *
 * A flow is a trade or a payment received, converted at its own date's rate.
 * Deposits and withdrawals are left out: this measures the investments, not
 * the cash that sat idle in the broker.
 */
export async function getPortfolioReturn(
  userId: string,
  today: string,
  stablecoinPeg?: boolean,
) {
  const [{ groups }, txns, lookup, units] = await Promise.all([
    getHoldings(userId, today, "USD_MEP", { stablecoinPeg, asOf: today }),
    getDb()
      .select({
        accountId: investmentTxn.accountId,
        accountName: financeAccount.name,
        instrumentId: investmentTxn.instrumentId,
        date: investmentTxn.date,
        amount: investmentTxn.amount,
        currency: investmentTxn.currency,
        type: investmentTxn.type,
        instType: instrument.type,
        instSymbol: instrument.symbol,
        instCurrency: instrument.currency,
        instMeta: instrument.metadata,
      })
      .from(investmentTxn)
      .innerJoin(financeAccount, eq(financeAccount.id, investmentTxn.accountId))
      .leftJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
      .where(
        and(
          eq(investmentTxn.userId, userId),
          lte(investmentTxn.date, today),
          inArray(investmentTxn.type, [
            "buy",
            "sell",
            "dividend",
            "coupon",
            "amortization",
            "fee",
          ]),
        ),
      ),
    loadRateTable("mep", today),
    // Quantities in and out, to spot sales no earlier purchase covers.
    getDb()
      .select({
        accountId: investmentTxn.accountId,
        instrumentId: investmentTxn.instrumentId,
        type: investmentTxn.type,
        date: investmentTxn.date,
        quantity: investmentTxn.quantity,
        price: investmentTxn.price,
        fees: investmentTxn.fees,
        amount: investmentTxn.amount,
        divisor: instrument.priceDivisor,
        instCurrency: instrument.currency,
        instType: instrument.type,
      })
      .from(investmentTxn)
      .innerJoin(instrument, eq(instrument.id, investmentTxn.instrumentId))
      .where(
        and(
          eq(investmentTxn.userId, userId),
          lte(investmentTxn.date, today),
          inArray(investmentTxn.type, ["buy", "sell", "interest"]),
        ),
      ),
  ]);
  const holdings = groups.flatMap((g) => g.types.flatMap((t) => t.rows));

  // An instrument with a flow that has no rate, or a holding with no price,
  // is left out whole: half of its history would give a made-up return.
  const excluded = new Set<string>();
  // Accounts with a flow that belongs to no instrument (a fee) and has no rate.
  const incompleteAccounts = new Set<string>();
  for (const h of holdings) if (!h.baseValue) excluded.add(h.instrumentId);
  // A sale that no purchase covers (a partial import) has proceeds with no
  // cost behind them; the position is dropped once it reaches zero, so the
  // gain would be overstated with nothing to say so. Left out whole.
  const history = new Map<string, SeriesTxn[]>();
  const meta = new Map<
    string,
    { divisor: number; currency: string; type: InstrumentType }
  >();
  for (const u of units) {
    if (!u.instrumentId) continue;
    meta.set(u.instrumentId, {
      divisor: u.divisor,
      currency: u.instCurrency,
      type: u.instType,
    });
    const k = `${u.accountId}|${u.instrumentId}`;
    const row = { ...u, instrumentId: u.instrumentId };
    const list = history.get(k);
    if (list) list.push(row);
    else history.set(k, [row]);
  }
  for (const [k, list] of history)
    if (computePosition(list, 1).oversold) excluded.add(k.split("|")[1]);
  // Which side of variable vs fixed income each instrument sits on, closed
  // ones included (they have no holding row to ask).
  const sideOf = new Map<string, "variable" | "fixed">();
  for (const t of txns) {
    if (!t.instrumentId || !t.instType || sideOf.has(t.instrumentId)) continue;
    const side = incomeSide(
      rentType(t.instType, t.instSymbol ?? "", t.instCurrency ?? t.currency),
    );
    if (side) sideOf.set(t.instrumentId, side);
  }
  // Every listing of one asset (SPY and SPY.AR, a bond's ARS and USD
  // tickers) shares a key, as in the positions table.
  const keyOf = new Map<string, string>();
  for (const t of txns)
    if (t.instrumentId && t.instSymbol && t.instType)
      keyOf.set(t.instrumentId, performanceKey(t.instSymbol, t.instType));
  // Holdings too: units that came as interest have no cash-flow row, and a
  // listing left out must still suppress the asset's figure.
  for (const h of holdings)
    keyOf.set(h.instrumentId, performanceKey(h.symbol, h.type));
  const converted: {
    accountId: string;
    accountName: string;
    instrumentId: string | null;
    flow: Flow;
  }[] = [];
  for (const t of txns) {
    const usd = await convert(
      t.amount,
      t.currency,
      "USD",
      t.date,
      "mep",
      lookup,
    ).catch(() => null);
    if (!usd) {
      if (t.instrumentId) excluded.add(t.instrumentId);
      else incompleteAccounts.add(t.accountId);
      continue;
    }
    converted.push({
      accountId: t.accountId,
      accountName: t.accountName,
      instrumentId: t.instrumentId,
      flow: { date: t.date, amount: usd },
    });
  }

  const byAccount = new Map<
    string,
    { name: string; flows: Flow[]; value: Decimal }
  >();
  const bucket = (id: string, name: string) => {
    let b = byAccount.get(id);
    if (!b) byAccount.set(id, (b = { name, flows: [], value: new Decimal(0) }));
    return b;
  };
  const bySide = {
    variable: { flows: [] as Flow[], value: new Decimal(0) },
    fixed: { flows: [] as Flow[], value: new Decimal(0) },
  };
  for (const c of converted) {
    if (c.instrumentId && excluded.has(c.instrumentId)) continue;
    bucket(c.accountId, c.accountName).flows.push(c.flow);
    const side = c.instrumentId ? sideOf.get(c.instrumentId) : undefined;
    if (side) bySide[side].flows.push(c.flow);
  }
  for (const h of holdings) {
    if (!h.baseValue || excluded.has(h.instrumentId)) continue;
    const b = bucket(h.accountId, h.accountName);
    b.value = b.value.plus(h.baseValue);
    const side = sideOf.get(h.instrumentId);
    if (side) bySide[side].value = bySide[side].value.plus(h.baseValue);
  }

  const allFlows = [...byAccount.values()].flatMap((b) => b.flows);
  const first = allFlows.reduce<string | null>(
    (m, f) => (m === null || f.date < m ? f.date : m),
    null,
  );
  // Best-effort: without the benchmark the page still shows the returns.
  let priceOn: ReturnType<typeof closeOnOrBefore> | null = null;
  if (first) {
    // A fixed start, not the first flow's date: that date comes from the
    // user's own history and has no business leaving for a third party.
    // Stored and refreshed once a day, so a view rarely waits on Yahoo.
    const closes = await benchmarkCloses(BENCHMARK_FROM, today).catch(
      () => null,
    );
    if (closes) priceOn = closeOnOrBefore(closes);
  }

  const line = (
    key: string,
    name: string,
    flows: Flow[],
    value: Decimal,
    incomplete: boolean,
  ): ReturnLine | null => {
    // Days that net to nothing (a dividend and a fee of the same amount)
    // neither earn a return nor extend the period.
    const span = activeSpan(flows);
    if (!span) return null;
    const since = span.from;
    // A closed portfolio earned its return up to the last flow, not up to today.
    const lastFlow = span.to;
    // The benchmark is valued on the same day, so the two returns share a basis.
    const endDate = value.isZero() ? lastFlow : today;
    const days = daysBetweenDates(since, endDate);
    const net = flows.reduce((s, f) => s.minus(f.amount), new Decimal(0));
    const end = (v: Decimal): Flow[] => [
      ...flows,
      { date: endDate, amount: v },
    ];
    const bench = priceOn ? benchmarkValue(flows, priceOn, endDate) : null;
    return {
      key,
      name,
      netInvested: net,
      value,
      gain: value.minus(net),
      since,
      days,
      incomplete,
      rate: incomplete ? null : xirrLog(end(value)),
      benchmarkRate: bench && !incomplete ? xirrLog(end(bench)) : null,
    };
  };

  const accounts = [...byAccount.entries()]
    .map(([id, b]) =>
      line(id, b.name, b.flows, b.value, incompleteAccounts.has(id)),
    )
    .filter((l): l is ReturnLine => l !== null)
    .sort((a, b) => b.value.comparedTo(a.value));
  const total = line(
    "total",
    "",
    allFlows,
    [...byAccount.values()].reduce((s, b) => s.plus(b.value), new Decimal(0)),
    incompleteAccounts.size > 0,
  );
  // One line per asset still held, from everything ever traded in it: units
  // already sold count, unlike the positions table's invested amount. An
  // asset with any listing left out has no honest figure, so it gets none.
  const byAsset = new Map<string, { flows: Flow[]; value: Decimal }>();
  const badAssets = new Set(
    [...excluded].map((id) => keyOf.get(id)).filter((k) => k !== undefined),
  );
  const asset = (key: string) => {
    let a = byAsset.get(key);
    if (!a) byAsset.set(key, (a = { flows: [], value: new Decimal(0) }));
    return a;
  };
  for (const c of converted) {
    const key = c.instrumentId ? keyOf.get(c.instrumentId) : undefined;
    if (key && !badAssets.has(key)) asset(key).flows.push(c.flow);
  }
  for (const h of holdings) {
    const key = keyOf.get(h.instrumentId);
    if (!h.baseValue || !key || badAssets.has(key)) continue;
    const a = asset(key);
    a.value = a.value.plus(h.baseValue);
  }
  const assets = [...byAsset.entries()]
    .filter(([, a]) => a.value.gt(0))
    .map(([key, a]) => line(key, key, a.flows, a.value, false))
    .filter((l): l is ReturnLine => l !== null);

  // Variable and fixed income against the same index: the question the
  // distribution page asks, answered with returns. Crypto and stablecoins
  // belong to neither side, and account-level fees to no instrument.
  const sides = (["variable", "fixed"] as const)
    .map((k) => line(k, k, bySide[k].flows, bySide[k].value, false))
    .filter((l): l is ReturnLine => l !== null);

  // Fixed income held to maturity: the past flows of that side plus every
  // scheduled payment still to come, with no value today in between. Only
  // when every fixed-income holding has a schedule; a partial projection
  // would pass for a full one. Future amounts are converted at today's rate.
  let maturity: ReturnLine | null = null;
  const fixedHeld = holdings.filter(
    (h) =>
      h.baseValue &&
      !excluded.has(h.instrumentId) &&
      sideOf.get(h.instrumentId) === "fixed",
  );
  if (
    fixedHeld.length > 0 &&
    fixedHeld.every((h) => h.payments.length > 0) &&
    bySide.fixed.flows.length > 0
  ) {
    const future: Flow[] = [];
    let ok = true;
    // Bonds that pay in CCL dollars: a payment is worth CCL/MEP more MEP
    // dollars, the same adjustment the asset page makes.
    const gap = await cclOverMep(today).catch(() => 1);
    const metaOf = new Map<string, Record<string, unknown>>();
    // A coupon or amortization already recorded today is in the past flows;
    // the schedule still lists it until tomorrow, so it must not count twice.
    const recordedToday = new Set<string>();
    for (const t of txns) {
      if (!t.instrumentId) continue;
      metaOf.set(t.instrumentId, (t.instMeta ?? {}) as Record<string, unknown>);
      if (
        t.date === today &&
        (t.type === "coupon" || t.type === "amortization")
      )
        recordedToday.add(`${t.accountId}|${t.instrumentId}`);
    }
    for (const h of fixedHeld)
      for (const p of h.payments) {
        if (
          p.date === today &&
          recordedToday.has(`${h.accountId}|${h.instrumentId}`)
        )
          continue;
        const usd = await convert(
          p.total.mul(fxAdjFor(metaOf.get(h.instrumentId), h.currency, gap)),
          h.currency,
          "USD",
          today,
          "mep",
          lookup,
        ).catch(() => null);
        if (usd) future.push({ date: p.date, amount: usd });
        else ok = false;
      }
    if (ok) {
      const past = bySide.fixed.flows;
      const since = activeSpan(past)?.from ?? today;
      const last = future.reduce((m, f) => (f.date > m ? f.date : m), today);
      const collect = future.reduce((s, f) => s.plus(f.amount), new Decimal(0));
      const net = past.reduce((s, f) => s.minus(f.amount), new Decimal(0));
      maturity = {
        key: "maturity",
        name: "",
        netInvested: net,
        value: collect,
        gain: collect.minus(net),
        since,
        days: daysBetweenDates(since, last),
        incomplete: false,
        rate: xirrLog([...past, ...future]),
        // The index has no end date to project to.
        benchmarkRate: null,
      };
    }
  }
  // The chart for everything, and for each side of variable vs fixed income:
  // the benchmark gets that side's own flows, so the comparison is like for
  // like. Nothing to draw with fewer than two points.
  const seriesFor = async (
    scopeHistory: typeof history,
    flows: Flow[],
    now: { invested: Decimal; value: Decimal },
  ) => {
    if (flows.length === 0) return null;
    const from = flows.reduce((m, f) => (f.date < m ? f.date : m), today);
    const r = await buildReturnSeries({
      history: scopeHistory,
      meta,
      excluded,
      flows,
      priceOn,
      lookup,
      today,
      first: from,
      now,
      stablecoinPeg: stablecoinPeg ?? true,
    });
    return r.points.length < 2 ? null : r;
  };
  const sideHistory = (side: "variable" | "fixed") =>
    new Map(
      [...history].filter(([, l]) => sideOf.get(l[0].instrumentId) === side),
    );
  const sideNow = (side: "variable" | "fixed") => ({
    invested: bySide[side].flows.reduce(
      (s, f) => s.minus(f.amount),
      new Decimal(0),
    ),
    value: bySide[side].value,
  });
  const scopes = total
    ? {
        all: await seriesFor(history, allFlows, {
          invested: total.netInvested,
          value: total.value,
        }),
        variable: await seriesFor(
          sideHistory("variable"),
          bySide.variable.flows,
          sideNow("variable"),
        ),
        fixed: await seriesFor(
          sideHistory("fixed"),
          bySide.fixed.flows,
          sideNow("fixed"),
        ),
      }
    : null;
  const series = scopes?.all ? scopes : null;
  return {
    total,
    accounts,
    sides,
    assets,
    maturity,
    series,
    excluded: excluded.size,
  };
}

/** What the page shows when the portfolio return cannot be worked out. */
export const EMPTY_PORTFOLIO_RETURN: Awaited<
  ReturnType<typeof getPortfolioReturn>
> = {
  total: null,
  accounts: [],
  sides: [],
  assets: [],
  maturity: null,
  series: null,
  excluded: 0,
};
