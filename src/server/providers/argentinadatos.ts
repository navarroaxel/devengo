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

const riskSchema = z.array(z.object({ fecha: z.string(), valor: z.number() }));

export interface CountryRisk {
  date: string;
  /** Basis points over US Treasuries. */
  points: number;
  /** The reading before it, for the move. */
  previous: number | null;
}

/** Pure: the full series -> the latest reading and the one before it. */
export function parseCountryRisk(json: unknown): CountryRisk | null {
  const rows = [...riskSchema.parse(json)].sort((a, b) =>
    a.fecha.localeCompare(b.fecha),
  );
  const last = rows.at(-1);
  if (!last) return null;
  return {
    date: last.fecha,
    points: last.valor,
    previous: rows.at(-2)?.valor ?? null,
  };
}

/** Latest "riesgo país" (EMBI spread). The whole series is ~40 kB gzipped. */
export async function countryRisk(): Promise<CountryRisk | null> {
  const res = await fetch(
    "https://api.argentinadatos.com/v1/finanzas/indices/riesgo-pais",
    { cache: "no-store", signal: AbortSignal.timeout(4000) },
  );
  if (!res.ok) throw new Error(`argentinadatos risk responded ${res.status}`);
  return parseCountryRisk(await res.json());
}
