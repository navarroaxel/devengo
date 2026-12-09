import Decimal from "decimal.js";
import { formatMoney } from "./money";

/** Locale-aware formatters the asset page and its tables share. */
export function assetFormatters(locale: string, defaultCurrency: string) {
  return {
    money: (v: Decimal.Value, c = defaultCurrency) =>
      formatMoney(new Decimal(v).toFixed(), c, locale),
    num: (v: Decimal.Value, d = 2) =>
      new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(
        new Decimal(v).toNumber(),
      ),
    pct: (v: number) =>
      `${v >= 0 ? "+" : ""}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v)} %`,
    day: (d: string) =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
        .format(new Date(`${d}T00:00:00Z`))
        .replace(".", ""),
  };
}

export type AssetFormatters = ReturnType<typeof assetFormatters>;
