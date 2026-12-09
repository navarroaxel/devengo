import { z } from "zod";
import { CASA_TO_RATE_TYPE } from "@/lib/schemas/fx";
import type { FxProvider, FxQuote } from "./fx-provider";

const currentSchema = z.array(
  z.object({ casa: z.string(), venta: z.number().nullable() }),
);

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
