import Decimal from "decimal.js";
import { and, desc, gte, inArray, sql } from "drizzle-orm";
import { benchmarkValue } from "@/lib/investments/benchmark";
import { computePosition, type PositionTxn } from "@/lib/investments/positions";
import { effectivePrice } from "@/lib/investments/pricing";
import { chartDates, lastOnOrBefore } from "@/lib/investments/return-series";
import type { InstrumentType } from "@/lib/investments/types";
import { addDays } from "@/lib/bills/recurrence";
import type { Flow } from "@/lib/investments/xirr";
import { getDb } from "@/server/db";
import { price } from "@/server/db/schema";
import { convert } from "./fx";

export interface SeriesTxn extends PositionTxn {
  accountId: string;
  instrumentId: string;
}

export interface SeriesPoint {
  date: string;
  /** Money put in minus money taken out (payments received count as taken out). */
  invested: number;
  /** Market value of what was held. */
  value: number;
  /** The same flows invested in the benchmark; null when it cannot be valued. */
  benchmark: number | null;
}

/**
 * The portfolio against the same money in the benchmark, month by month in
 * USD (MEP): what had been invested, what it was worth, and what it would
 * have been worth in the index.
 *
 * Each month is valued from the last price of that month. Where an instrument
 * has no price history that far back (prices are only kept from when it was
 * first fetched) it is valued at the last price it was traded at, and the
 * result says so: `approximate`.
 */
export async function buildReturnSeries(input: {
  /** Buys, sells and free units per `account|instrument`. */
  history: Map<string, SeriesTxn[]>;
  meta: Map<
    string,
    { divisor: number; currency: string; type: InstrumentType }
  >;
  /** Same peg policy as today's holdings, or the past would show a depeg that is not there. */
  stablecoinPeg: boolean;
  excluded: ReadonlySet<string>;
  flows: Flow[];
  priceOn: ((date: string) => Decimal | null) | null;
  lookup: Parameters<typeof convert>[5];
  today: string;
  first: string;
  /** Today's point comes from the table, so the two always agree. */
  now: { invested: Decimal; value: Decimal };
}): Promise<{ points: SeriesPoint[]; approximate: boolean }> {
  const { history, meta, excluded, flows, priceOn, lookup, today } = input;
  const dates = chartDates(input.first, today);

  const ids = [
    ...new Set(
      [...history.values()]
        .map((l) => l[0].instrumentId)
        .filter((id) => !excluded.has(id)),
    ),
  ];
  // The last price of each month per instrument: a couple of dozen rows each
  // instead of the daily history.
  const month = sql`date_trunc('month', ${price.date})`;
  const monthEnd = new Map<string, { date: string; close: string }[]>();
  if (ids.length > 0) {
    const rows = await getDb()
      .selectDistinctOn([price.instrumentId, month], {
        instrumentId: price.instrumentId,
        date: price.date,
        close: price.close,
      })
      .from(price)
      // A little before the first flow: a quote a few days earlier is still
      // the last price of the first month's point.
      .where(
        and(
          inArray(price.instrumentId, ids),
          gte(price.date, addDays(input.first, -45)),
        ),
      )
      .orderBy(price.instrumentId, month, desc(price.date));
    for (const r of rows) {
      const list = monthEnd.get(r.instrumentId) ?? [];
      list.push({ date: r.date, close: r.close });
      monthEnd.set(r.instrumentId, list);
    }
    for (const l of monthEnd.values())
      l.sort((a, b) => a.date.localeCompare(b.date));
  }
  // Fallback: the last price the user traded each instrument at.
  const traded = new Map<string, { date: string; close: string }[]>();
  for (const list of history.values())
    for (const t of list) {
      if (!t.price || (t.type !== "buy" && t.type !== "sell")) continue;
      const l = traded.get(t.instrumentId) ?? [];
      l.push({ date: t.date, close: t.price });
      traded.set(t.instrumentId, l);
    }
  for (const l of traded.values())
    l.sort((a, b) => a.date.localeCompare(b.date));

  let approximate = false;
  const points: SeriesPoint[] = [];
  for (const date of dates) {
    const upToDate = flows.filter((f) => f.date <= date);
    const bench =
      priceOn && upToDate.length > 0
        ? benchmarkValue(upToDate, priceOn, date)
        : null;
    if (date === today) {
      points.push({
        date,
        invested: input.now.invested.toNumber(),
        value: input.now.value.toNumber(),
        benchmark: bench?.toNumber() ?? null,
      });
      continue;
    }
    let value = new Decimal(0);
    for (const list of history.values()) {
      const id = list[0].instrumentId;
      const m = meta.get(id);
      if (excluded.has(id) || !m) continue;
      const held = list.filter((t) => t.date <= date);
      if (held.length === 0) continue;
      const qty = computePosition(held, m.divisor).quantity;
      if (!qty.gt(0)) continue;
      const stored = lastOnOrBefore(monthEnd.get(id) ?? [], date);
      let close = effectivePrice(
        m.type,
        m.currency,
        stored ? { close: stored.close, date: stored.date } : null,
        input.stablecoinPeg,
        date,
      )?.close;
      if (!close) {
        close = lastOnOrBefore(traded.get(id) ?? [], date)?.close;
        if (close) approximate = true;
      }
      if (!close) continue;
      const usd = await convert(
        qty.mul(close).div(m.divisor),
        m.currency,
        "USD",
        date,
        "mep",
        lookup,
      ).catch(() => null);
      if (usd) value = value.plus(usd);
    }
    points.push({
      date,
      invested: upToDate
        .reduce((s, f) => s.minus(f.amount), new Decimal(0))
        .toNumber(),
      value: value.toNumber(),
      benchmark: bench?.toNumber() ?? null,
    });
  }
  return { points, approximate };
}
