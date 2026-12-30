import Decimal from "decimal.js";

/** Add two amounts without floating point error. */
export function addAmounts(a: Decimal.Value, b: Decimal.Value): Decimal {
  return new Decimal(a).plus(b);
}

/**
 * Intl accepts any three letters as a currency and gives it two decimals, so
 * 0.001 BTC would read "BTC 0.00". Only real ISO 4217 codes get the currency
 * style; everything else keeps up to eight decimals, as stored.
 */
let isoCodes: Set<string> | undefined;
const isIso = (code: string) =>
  (isoCodes ??= new Set(Intl.supportedValuesOf("currency"))).has(code);

/**
 * Format an amount for display using the active locale. Falls back to
 * "1,234.50 CODE" for codes that are not ISO currencies (e.g. USDT, BTC).
 */
export function formatMoney(
  amount: Decimal.Value,
  currency: string,
  locale: string,
): string {
  const n = new Decimal(amount).toNumber(); // display only, never for math
  if (isIso(currency)) {
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
      }).format(n);
    } catch {
      // fall through to the plain format
    }
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(n)} ${currency}`;
}

/**
 * A unit price for display: grouped, at least two decimals and up to the eight
 * stored, so 12241.66666667 and 0.00001234 keep their precision where
 * formatMoney would round both to cents.
 */
export function formatPrice(
  price: Decimal.Value,
  currency: string,
  locale: string,
): string {
  const n = new Decimal(price).toNumber(); // display only, never for math
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 8 };
  if (isIso(currency)) {
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        ...digits,
      }).format(n);
    } catch {
      // fall through to the plain format
    }
  }
  return `${new Intl.NumberFormat(locale, digits).format(n)} ${currency}`;
}

export type NumberFormat = "es" | "en";

/**
 * Parses a human-typed amount into a plain decimal string, or null.
 * "es": 1.234,56   "en": 1,234.56. Handles currency symbols and (negatives).
 */
export function parseAmount(raw: string, format: NumberFormat): string | null {
  let s = raw.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[^\d.,+-]/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  const [thousands, decimal] = format === "es" ? [".", ","] : [",", "."];
  s = s.split(thousands).join("").replace(decimal, ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const d = new Decimal(s);
  return (negative ? d.neg() : d).toFixed();
}

/** Signed percentage ("+1.2%") for a ratio, in the given locale. */
export const formatPercent = (v: Decimal, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(v.toNumber());
