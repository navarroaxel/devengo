import { z } from "zod";
import { DEFAULT_FX_CURRENCIES, FX_MAJORS } from "@/lib/fx-majors";

/** Where a crypto token is priced against USDT. */
export type CryptoSource = "binance" | "coingecko";

export interface CryptoAsset {
  code: string;
  name: string;
  logo: string;
  source: CryptoSource;
  /** Binance base asset (BTC for BTCUSDT) or the CoinGecko coin id. */
  id: string;
}

// The tokens the dashboard card can show. Deliberately a closed list: each one
// needs a price source and a logo, so adding one is a code change.
export const CRYPTO_ASSETS: readonly CryptoAsset[] = [
  {
    code: "BTC",
    name: "Bitcoin",
    logo: "/crypto/btc.png",
    source: "binance",
    id: "BTC",
  },
  {
    code: "ETH",
    name: "Ethereum",
    logo: "/crypto/eth.png",
    source: "binance",
    id: "ETH",
  },
  {
    code: "NEXO",
    name: "Nexo",
    logo: "/crypto/nexo.png",
    source: "binance",
    id: "NEXO",
  },
  {
    code: "COINDEPO",
    name: "Coindepo",
    logo: "/crypto/coindepo.png",
    source: "coingecko",
    id: "coindepo",
  },
  {
    code: "XAUT",
    name: "Tether Gold",
    logo: "/crypto/xaut.png",
    source: "binance",
    id: "XAUT",
  },
  {
    code: "PAXG",
    name: "PAX Gold",
    logo: "/crypto/paxg.png",
    source: "binance",
    id: "PAXG",
  },
  {
    code: "DOGE",
    name: "Dogecoin",
    logo: "/crypto/doge.png",
    source: "binance",
    id: "DOGE",
  },
  {
    code: "XRP",
    name: "XRP",
    logo: "/crypto/xrp.png",
    source: "binance",
    id: "XRP",
  },
  {
    code: "SOL",
    name: "Solana",
    logo: "/crypto/sol.png",
    source: "binance",
    id: "SOL",
  },
  {
    code: "TRX",
    name: "TRON",
    logo: "/crypto/trx.png",
    source: "binance",
    id: "TRX",
  },
];

/** Entries of the markets card that are not tickers. Argentine bonds (AO29, GD35) are plain symbols resolved against live bond quotes. */
export const SPECIAL_MARKETS = ["RIESGO"] as const;

export const isSpecialMarket = (s: string) =>
  (SPECIAL_MARKETS as readonly string[]).includes(s);

const MAX_ITEMS = 8;
// Yahoo-style symbols: SPY, BRK-B, BRK.B, ^GSPC, EURUSD=X.
const TICKER = /^[A-Z0-9^][A-Z0-9.\-=^]{0,11}$/;

const unique = (a: string[]) => new Set(a).size === a.length;

export const widgetPrefsSchema = z.object({
  markets: z
    .array(z.string().trim().toUpperCase())
    .max(MAX_ITEMS)
    .refine(unique)
    .refine((a) => a.every((s) => isSpecialMarket(s) || TICKER.test(s))),
  crypto: z
    .array(z.string())
    .max(MAX_ITEMS)
    .refine(unique)
    .refine((a) => a.every((c) => CRYPTO_ASSETS.some((x) => x.code === c))),
  currencies: z
    .array(z.string())
    .max(FX_MAJORS.length)
    .refine(unique)
    .refine((a) => a.every((c) => FX_MAJORS.some((x) => x.currency === c))),
});

/** What is stored: rows saved before the currencies card existed have no such key. */
export const storedWidgetPrefsSchema = widgetPrefsSchema.partial({
  currencies: true,
});
export type WidgetPrefs = z.infer<typeof widgetPrefsSchema>;

export const DEFAULT_WIDGETS: WidgetPrefs = {
  markets: ["SPY", "VEA", "EEM", "AO29", "RIESGO"],
  crypto: ["BTC", "NEXO"],
  currencies: [...DEFAULT_FX_CURRENCIES],
};
