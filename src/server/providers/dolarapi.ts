import { z } from "zod";
import { CASA_TO_RATE_TYPE } from "@/lib/schemas/fx";
import type { LiveQuote } from "@/lib/fx-display";
import type { RateType } from "@/lib/schemas/fx";
import type { FxProvider, FxQuote } from "./fx-provider";

const currentSchema = z.array(
  z.object({
    casa: z.string(),
    compra: z.number().nullable().optional(),
    venta: z.number().nullable(),
  }),
);

/**
 * Both sides of today's quotes, read live. fx_rate only keeps the "venta" and is
 * written once a day (evening cron), so during the day it lags by a session.
 */
export async function getLiveQuotes(): Promise<
  Partial<Record<RateType, LiveQuote>>
> {
  const res = await fetch("https://dolarapi.com/v1/dolares", {
    cache: "no-store",
    // The dashboard falls back to stored quotes, so it must not wait on this.
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`dolarapi responded ${res.status}`);
  const out: Partial<Record<RateType, LiveQuote>> = {};
  for (const r of currentSchema.parse(await res.json())) {
    const rateType = CASA_TO_RATE_TYPE[r.casa];
    if (!rateType) continue;
    out[rateType] = {
      buy: r.compra != null ? String(r.compra) : null,
      sell: r.venta != null ? String(r.venta) : null,
    };
  }
  return out;
}

export const dolarApi: FxProvider = {
  async getCurrent(today) {
    const res = await fetch("https://dolarapi.com/v1/dolares", {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`dolarapi responded ${res.status}`);
    const rows = currentSchema.parse(await res.json());
    const quotes: FxQuote[] = [];
    for (const r of rows) {
      const rateType = CASA_TO_RATE_TYPE[r.casa];
      if (!rateType || r.venta == null) continue;
      quotes.push({
        date: today,
        rateType,
        rate: String(r.venta),
        source: "dolarapi",
      });
    }
    return quotes;
  },
};
