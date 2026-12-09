import { z } from "zod";
import { RATE_TYPES, type RateType } from "@/lib/schemas/fx";
import type { FxProvider, FxQuote } from "./fx-provider";

const schema = z.array(
  z.object({ key: z.string(), price: z.number().nullable() }),
);

// Their "cripto" is our "crypto"; keys like mayorista/tarjeta are ignored.
const KEY_TO_TYPE: Record<string, RateType> = {
  ...Object.fromEntries(RATE_TYPES.map((r) => [r, r])),
  cripto: "crypto",
};

export const decentralike: FxProvider = {
  async getCurrent(today) {
    const res = await fetch("https://www.decentralike.com/api/dolar", {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`decentralike responded ${res.status}`);
    const quotes: FxQuote[] = [];
    for (const r of schema.parse(await res.json())) {
      const rateType = KEY_TO_TYPE[r.key];
      if (!rateType || r.price == null) continue; // price = sell side
      quotes.push({
        date: today,
        rateType,
        rate: String(r.price),
        source: "decentralike",
      });
    }
    return quotes;
  },
};
