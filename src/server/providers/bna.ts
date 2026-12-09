import { z } from "zod";

const quotesSchema = z.array(
  z.object({ fecha: z.string(), compra: z.number().nullable() }),
);
const holidaysSchema = z.array(z.object({ fecha: z.string() }));

const BASE = "https://api.argentinadatos.com/v1";

async function getJson(path: string) {
  const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (!res.ok)
    throw new Error(`argentinadatos ${path} responded ${res.status}`);
  return res.json();
}

/** BNA official "billete" buy quote per day (weekends repeat Friday's value). */
export async function bnaBuyQuotes(): Promise<Map<string, number>> {
  const rows = quotesSchema.parse(
    await getJson("/cotizaciones/dolares/oficial"),
  );
  const out = new Map<string, number>();
  for (const r of rows) if (r.compra != null) out.set(r.fecha, r.compra);
  return out;
}

/** Argentine holidays for the given years, including non-working bridge days. */
export async function argentineHolidays(years: number[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const y of years) {
    // Years not published yet answer 404; treat them as having no holidays.
    const res = await fetch(`${BASE}/feriados/${y}`, { cache: "no-store" });
    if (res.status === 404) continue;
    if (!res.ok)
      throw new Error(`argentinadatos /feriados/${y} responded ${res.status}`);
    for (const r of holidaysSchema.parse(await res.json())) out.add(r.fecha);
  }
  return out;
}
