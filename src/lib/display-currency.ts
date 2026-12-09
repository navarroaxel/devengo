import { baseTarget } from "./schemas/settings";

/** A search param can come as one string or a list; the first one counts. */
export const firstParam = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

/**
 * Currency a page shows amounts in: `?cur=ars|usd` overrides the saved base
 * currency for that view only.
 */
export function displayCurrency(
  asked: string | string[] | undefined,
  baseCurrencySetting: string | undefined,
): "ARS" | "USD" {
  const v = firstParam(asked);
  if (v === "usd") return "USD";
  if (v === "ars") return "ARS";
  return baseTarget(baseCurrencySetting ?? "ARS").currency;
}

/** The ARS or USD side of an amount that carries both. */
export const pickCurrency = <T>(
  p: { ars: T; usd: T },
  cur: "ARS" | "USD",
): T => (cur === "ARS" ? p.ars : p.usd);
