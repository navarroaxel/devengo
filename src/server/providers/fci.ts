import Decimal from "decimal.js";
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

// `vcp` arrives as a string: see parseListing.
const rowsSchema = z.array(
  z.object({
    fondo: z.string(),
    fecha: z.string(),
    // null: the fund has no value that day; the row is skipped, not the listing.
    vcp: z
      .string()
      .regex(/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/)
      .nullable(),
  }),
);

/**
 * Pure: the response body -> JSON, with every `vcp` kept as the digits that
 * were published. JSON.parse would round it to a double (about 15 significant
 * digits) before it is ever turned back into a string, and unit values are
 * money: they are never a `number` here.
 */
export function parseListing(body: string): unknown {
  return JSON.parse(
    body.replace(/("vcp"\s*:\s*)(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, '$1"$2"'),
  );
}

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
    if (r.vcp === null) continue;
    const vcp = new Decimal(r.vcp);
    // toFixed: a plain decimal, which the numeric column takes (no exponent).
    if (wanted.has(key) && vcp.gt(0))
      out.set(key, { name: r.fondo, date: r.fecha, vcp: vcp.toFixed() });
  }
  return out;
}

async function listing(category: string, which: "ultimo" | "penultimo") {
  const res = await fetch(`${BASE}/${category}/${which}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`argentinadatos fci responded ${res.status}`);
  return parseListing(await res.text());
}

/**
 * Last two published unit values of each wanted fund. The feed has no history
 * per fund, so the series builds up with the daily run; the second-to-last
 * listing covers a day that was missed. Categories are tried in turn and the
 * search stops once every fund was found.
 *
 * Both listings of a category are read independently: a fund can be absent
 * from the latest one (not published yet, or a zero) and still have a value in
 * the previous. One listing failing is skipped, as one ticker is at Yahoo; only
 * every listing failing is an outage, which must not look like "nothing to do".
 */
async function recent(instruments: InstrumentRef[]) {
  const wanted = new Set(
    instruments.map((i) => normalizeFundName(i.providerSymbols.fci!)),
  );
  const found = new Map<string, FundRow[]>();
  let attempts = 0;
  let failures = 0;
  let lastError = "";
  const read = async (
    category: string,
    which: "ultimo" | "penultimo",
    missing: ReadonlySet<string>,
  ) => {
    attempts++;
    try {
      return parseFunds(await listing(category, which), missing);
    } catch (e) {
      failures++;
      lastError = (e as Error).message;
      console.error(`fci ${category}/${which} failed:`, lastError);
      return new Map<string, FundRow>();
    }
  };
  for (const category of CATEGORIES) {
    if (found.size === wanted.size) break;
    const missing = new Set([...wanted].filter((k) => !found.has(k)));
    const [last, before] = await Promise.all([
      read(category, "ultimo", missing),
      read(category, "penultimo", missing),
    ]);
    for (const k of new Set([...last.keys(), ...before.keys()])) {
      const prev = before.get(k);
      const row = last.get(k);
      found.set(
        k,
        // Oldest first; the same day listed twice counts once.
        [prev, row].filter(
          (r, n, all): r is FundRow =>
            !!r && !(n === 0 && all[1] && all[1].date === r.date),
        ),
      );
    }
  }
  if (attempts > 0 && failures === attempts)
    throw new Error(
      `argentinadatos fci failed for every listing: ${lastError}`,
    );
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
