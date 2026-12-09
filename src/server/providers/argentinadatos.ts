import { z } from "zod";
import { CASA_TO_RATE_TYPE } from "@/lib/schemas/fx";
import type { FxProvider, FxQuote } from "./fx-provider";

const historySchema = z.array(
  z.object({
    casa: z.string(),
    venta: z.number().nullable(),
    fecha: z.string(),
  }),
);

export const argentinaDatos: FxProvider = {
  async getCurrent() {
    return [];
  },
  async getHistory() {
    const res = await fetch(
      "https://api.argentinadatos.com/v1/cotizaciones/dolares",
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error(`argentinadatos responded ${res.status}`);
    const quotes: FxQuote[] = [];
    for (const r of historySchema.parse(await res.json())) {
      const rateType = CASA_TO_RATE_TYPE[r.casa];
      if (!rateType || r.venta == null) continue;
      quotes.push({
        date: r.fecha,
        rateType,
        rate: String(r.venta),
        source: "argentinadatos",
      });
    }
    return quotes;
  },
};
