/**
 * The currencies on the dashboard, quoted the way the market does: euro and
 * pound as USD per unit (EUR/USD), yen and real as units per USD (USD/JPY).
 * Yahoo's symbols for those pairs; the pair's label says which side is which.
 */
export interface FxMajor {
  /** Yahoo symbol of the pair. */
  symbol: string;
  /** Pair as traders write it, e.g. "EUR/USD". */
  pair: string;
  /** The foreign currency, for its name in the messages. */
  currency: "EUR" | "GBP" | "JPY" | "BRL" | "CHF" | "CNY";
  /** Currency sign shown in the row's badge. */
  sign: string;
  /** Decimals worth showing: a yen is worth far less than a euro. */
  decimals: number;
}

export const FX_MAJORS: readonly FxMajor[] = [
  {
    symbol: "EURUSD=X",
    pair: "EUR/USD",
    currency: "EUR",
    sign: "€",
    decimals: 4,
  },
  {
    symbol: "GBPUSD=X",
    pair: "GBP/USD",
    currency: "GBP",
    sign: "£",
    decimals: 4,
  },
  { symbol: "JPY=X", pair: "USD/JPY", currency: "JPY", sign: "¥", decimals: 2 },
  {
    symbol: "BRL=X",
    pair: "USD/BRL",
    currency: "BRL",
    sign: "R$",
    decimals: 4,
  },
  {
    symbol: "CHF=X",
    pair: "USD/CHF",
    currency: "CHF",
    sign: "Fr",
    decimals: 4,
  },
  { symbol: "CNY=X", pair: "USD/CNY", currency: "CNY", sign: "¥", decimals: 4 },
];

/** Shown until the user picks; CHF and CNY are opt-in. */
export const DEFAULT_FX_CURRENCIES: readonly string[] = [
  "EUR",
  "GBP",
  "JPY",
  "BRL",
];
