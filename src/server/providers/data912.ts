import { z } from "zod";
import type { Data912Kind } from "@/lib/investments/types";
import type { PriceProvider, PriceQuote } from "./price-provider";

const liveSchema = z.array(
  z.object({ symbol: z.string(), c: z.number().nullable() }),
);
const histSchema = z.array(
  z.object({ date: z.string(), c: z.number().nullable() }),
);

/** Kinds with a /historical endpoint; notes (LECAPs) and corp (ONs) are live-only. */
const HISTORICAL: Data912Kind[] = ["stocks", "cedears", "bonds"];

/** Pure: live list -> symbol => last price (zeros and nulls dropped). */
export function parseLive(json: unknown): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of liveSchema.parse(json)) {
    if (r.c != null && r.c > 0) m.set(r.symbol, String(r.c));
  }
  return m;
}

export function parseHistory(json: unknown): { date: string; close: string }[] {
  return histSchema
    .parse(json)
    .filter((r) => r.c != null && r.c > 0)
    .map((r) => ({ date: r.date, close: String(r.c) }));
}

/** Every symbol data912 lists for a kind, priced today or not. */
export async function liveSymbols(kind: Data912Kind): Promise<Set<string>> {
  const list = liveSchema.parse(await get(`/live/arg_${kind}`));
  return new Set(list.map((r) => r.symbol));
}

async function get(path: string) {
  const res = await fetch(`https://data912.com${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`data912 ${path} responded ${res.status}`);
  return res.json();
}

export const data912: PriceProvider = {
  source: "data912",
  supports: (i) => !!i.providerSymbols.data912,
  async latest(instruments, today) {
    const out: PriceQuote[] = [];
    // One request per kind covers every instrument of that kind.
    const kinds = [
      ...new Set(instruments.map((i) => i.providerSymbols.data912!.kind)),
    ];
    for (const kind of kinds) {
      try {
        const live = parseLive(await get(`/live/arg_${kind}`));
        for (const i of instruments) {
          const ref = i.providerSymbols.data912!;
          const close = ref.kind === kind ? live.get(ref.symbol) : undefined;
          if (close)
            out.push({
              instrumentId: i.id,
              date: today,
              close,
              currency: i.currency,
              source: "data912",
            });
        }
      } catch (e) {
        console.error("data912 latest failed:", (e as Error).message);
      }
    }
    return out;
  },
  async history(i) {
    const ref = i.providerSymbols.data912!;
    if (!HISTORICAL.includes(ref.kind)) return [];
    const json = await get(`/historical/${ref.kind}/${ref.symbol}`);
    // An unknown ticker answers with an error object, not a list.
    if (!Array.isArray(json)) return [];
    return parseHistory(json).map((r) => ({
      instrumentId: i.id,
      date: r.date,
      close: r.close,
      currency: i.currency,
      source: "data912",
    }));
  },
};

const liveBondSchema = z.array(
  z.object({
    symbol: z.string(),
    c: z.number().nullable(),
    pct_change: z.number().nullable().optional(),
  }),
);

export interface BondQuote {
  /** USD per 100 nominal. */
  price: string;
  /** The day's change in percent. */
  changePct: string | null;
}

/**
 * Pure: live bond list -> USD-quoted bonds by their base symbol (GD35D -> GD35).
 * Zeros, nulls and peso-quoted lines are dropped.
 */
export function parseLiveBonds(json: unknown): Map<string, BondQuote> {
  const m = new Map<string, BondQuote>();
  for (const r of liveBondSchema.parse(json)) {
    // Some D lines (provincial bonds like BA37D) are quoted in pesos, in the
    // tens of thousands; a USD price per 100 nominal never gets near 1,000.
    if (!r.symbol.endsWith("D") || r.c == null || r.c <= 0 || r.c > 1000)
      continue;
    m.set(r.symbol.slice(0, -1), {
      price: String(r.c),
      changePct: r.pct_change != null ? String(r.pct_change) : null,
    });
  }
  return m;
}

/** Live USD prices of every sovereign bond, keyed by base symbol (e.g. AO29, GD35). */
export async function liveBonds(): Promise<Map<string, BondQuote>> {
  const res = await fetch("https://data912.com/live/arg_bonds", {
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`data912 bonds responded ${res.status}`);
  return parseLiveBonds(await res.json());
}
