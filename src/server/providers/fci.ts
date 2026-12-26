import { z } from "zod";
import type {
  InstrumentRef,
  PriceProvider,
  PriceQuote,
} from "./price-provider";

// Mutual funds have no ticker in Argentina: ArgentinaDatos publishes the unit
// value (vcp) of every fund by name, per CAFCI category. "otros" is left out:
// it lists rates, not unit values.
const BASE = "https://api.argentinadatos.com/v1/finanzas/fci";
const CATEGORIES = [
  "rentaFija",
  "mercadoDinero",
  "rentaMixta",
  "rentaVariable",
] as const;

const rowsSchema = z.array(
  z.object({ fondo: z.string(), fecha: z.string(), vcp: z.number() }),
);

/** Names compare without case, accents or stray spaces ("Dólares" = "dolares"). */
export const normalizeFundName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export interface FundRow {
  name: string;
  date: string;
  vcp: string;
}

/**
 * Pure: a category listing -> the requested funds that appear in it, keyed by
 * normalized name. A zero or negative unit value is a hole in the feed, not a
 * price, so it is dropped.
 */
export function parseFunds(
  json: unknown,
  wanted: ReadonlySet<string>,
): Map<string, FundRow> {
  const out = new Map<string, FundRow>();
  for (const r of rowsSchema.parse(json)) {
    const key = normalizeFundName(r.fondo);
    if (wanted.has(key) && r.vcp > 0)
      out.set(key, { name: r.fondo, date: r.fecha, vcp: String(r.vcp) });
  }
  return out;
}

async function listing(category: string, which: "ultimo" | "penultimo") {
  const res = await fetch(`${BASE}/${category}/${which}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`argentinadatos fci responded ${res.status}`);
  return res.json();
}

/**
 * Last two published unit values of each wanted fund. The feed has no history
 * per fund, so the series builds up with the daily run; the second-to-last
 * listing covers a day that was missed. Categories are tried in turn and the
 * search stops once every fund was found.
 */
async function recent(instruments: InstrumentRef[]) {
  const wanted = new Set(
    instruments.map((i) => normalizeFundName(i.providerSymbols.fci!)),
  );
  const found = new Map<string, FundRow[]>();
  for (const category of CATEGORIES) {
    if (found.size === wanted.size) break;
    const missing = new Set([...wanted].filter((k) => !found.has(k)));
    const last = parseFunds(await listing(category, "ultimo"), missing);
    if (!last.size) continue;
    const before = parseFunds(await listing(category, "penultimo"), missing);
    for (const [k, row] of last) {
      const prev = before.get(k);
      found.set(k, prev && prev.date !== row.date ? [prev, row] : [row]);
    }
  }
  return found;
}

const quotes = (i: InstrumentRef, rows: FundRow[]): PriceQuote[] =>
  rows.map((r) => ({
    instrumentId: i.id,
    date: r.date,
    // Kept as published: per `priceDivisor` units, like bonds quoted per 100.
    close: r.vcp,
    currency: i.currency,
    source: "fci",
  }));

export const fci: PriceProvider = {
  source: "fci",
  supports: (i) => !!i.providerSymbols.fci,
  async latest(instruments) {
    const found = await recent(instruments);
    return instruments.flatMap((i) =>
      quotes(i, found.get(normalizeFundName(i.providerSymbols.fci!)) ?? []),
    );
  },
  // Saving an instrument only asks for history: the two latest values are all
  // the feed holds, and they give the fund a price right away.
  async history(i) {
    const found = await recent([i]);
    return quotes(
      i,
      found.get(normalizeFundName(i.providerSymbols.fci!)) ?? [],
    );
  },
};
