import { z } from "zod";

export type BreakdownDimension = "byType" | "byCurrency";

/** Key of the series that gathers everything past the largest ones. */
export const OTHER_KEY = "__other";

// Liabilities and money owed to the user are not asset classes; a stacked
// chart of what is held leaves them out.
const NOT_ASSETS = new Set(["debt", "receivable"]);

const pairs = z.record(
  z.string(),
  z.object({ ars: z.string(), usd: z.string() }),
);
const shape = z.object({
  byType: pairs.optional(),
  byCurrency: pairs.optional(),
});

export interface BreakdownSeries {
  /** Largest first by the latest date; OTHER_KEY last when present. */
  keys: string[];
  /** One row per date: `date` plus a value per key. Numbers, for charting only. */
  points: ({ date: string } & Record<string, number | string>)[];
}

/**
 * Stacked series of what the net worth was made of on each snapshot date,
 * by asset class or by currency. Keeps the `maxKeys` largest parts as of the
 * latest date and folds the rest into "other", so the chart stays readable
 * and every part keeps one colour for the whole history.
 */
export function breakdownSeries(
  snaps: { date: string; breakdown: unknown }[],
  dimension: BreakdownDimension,
  cur: "ARS" | "USD",
  maxKeys = 4,
): BreakdownSeries {
  const rows = snaps
    .map((s) => {
      const parsed = shape.safeParse(s.breakdown);
      const part = parsed.success ? parsed.data[dimension] : undefined;
      if (!part) return null;
      const values = new Map<string, number>();
      for (const [k, v] of Object.entries(part)) {
        if (dimension === "byType" && NOT_ASSETS.has(k)) continue;
        const n = Number(cur === "ARS" ? v.ars : v.usd);
        // An overdrawn account would dig a hole in the stack; it shows as debt elsewhere.
        if (Number.isFinite(n) && n > 0) values.set(k, n);
      }
      return { date: s.date, values };
    })
    .filter((r) => r !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length === 0) return { keys: [], points: [] };

  const latest = rows[rows.length - 1].values;
  const every = new Set(rows.flatMap((r) => [...r.values.keys()]));
  const ranked = [...every].sort(
    (a, b) => (latest.get(b) ?? 0) - (latest.get(a) ?? 0) || a.localeCompare(b),
  );
  // Folding a single leftover into "other" would only hide its name.
  const top = ranked.length <= maxKeys + 1 ? ranked : ranked.slice(0, maxKeys);
  const folded = ranked.length > top.length;

  const points = rows.map((r) => {
    const p: { date: string } & Record<string, number | string> = {
      date: r.date,
    };
    for (const k of top) p[k] = r.values.get(k) ?? 0;
    if (folded) {
      let rest = 0;
      for (const [k, v] of r.values) if (!top.includes(k)) rest += v;
      p[OTHER_KEY] = rest;
    }
    return p;
  });
  return { keys: folded ? [...top, OTHER_KEY] : top, points };
}
