export const INSTRUMENT_TYPES = [
  "stock",
  "cedear",
  "bond",
  "lecap",
  "boncap",
  "on",
  "fci",
  "etf",
  "crypto",
  "stablecoin",
] as const;
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];

export const TXN_TYPES = [
  "buy",
  "sell",
  "dividend",
  "coupon",
  "amortization",
  // In-kind income (staking / earn payouts): adds units at zero cost, no cash.
  "interest",
  "fee",
  "deposit",
  "withdrawal",
] as const;
export type TxnType = (typeof TXN_TYPES)[number];

export const DATA912_KINDS = [
  "stocks",
  "cedears",
  "bonds",
  "notes",
  "corp",
] as const;
export type Data912Kind = (typeof DATA912_KINDS)[number];

export interface ProviderSymbols {
  yahoo?: string;
  /** CoinGecko coin id, e.g. "bitcoin" (not the ticker). */
  coingecko?: string;
  data912?: { kind: Data912Kind; symbol: string };
  /** Fund name as ArgentinaDatos lists it, e.g. "Cocos Ahorro Dólares - Clase A". */
  fci?: string;
}

/** Types whose quote is per 100 nominal by market convention. */
export const DEFAULT_DIVISOR: Partial<Record<InstrumentType, number>> = {
  bond: 100,
  lecap: 100,
  boncap: 100,
  on: 100,
};

/** One-click starting points for the instrument form. Prices are quoted in USD. */
export const CRYPTO_PRESETS: {
  symbol: string;
  name: string;
  coingecko: string;
  type: "crypto" | "stablecoin";
}[] = [
  { symbol: "BTC", name: "Bitcoin", coingecko: "bitcoin", type: "crypto" },
  { symbol: "ETH", name: "Ethereum", coingecko: "ethereum", type: "crypto" },
  { symbol: "SOL", name: "Solana", coingecko: "solana", type: "crypto" },
  { symbol: "BNB", name: "BNB", coingecko: "binancecoin", type: "crypto" },
  { symbol: "XRP", name: "XRP", coingecko: "ripple", type: "crypto" },
  { symbol: "ADA", name: "Cardano", coingecko: "cardano", type: "crypto" },
  { symbol: "USDT", name: "Tether", coingecko: "tether", type: "stablecoin" },
  {
    symbol: "USDC",
    name: "USD Coin",
    coingecko: "usd-coin",
    type: "stablecoin",
  },
  { symbol: "DAI", name: "Dai", coingecko: "dai", type: "stablecoin" },
];
