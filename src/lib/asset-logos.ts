import { underlying } from "@/lib/investments/exposure";
import { CRYPTO_ASSETS } from "@/lib/schemas/widgets";
import { STOCK_LOGOS } from "@/lib/stock-logos";

export interface AssetLogoSrc {
  src: string;
  /** Coins are drawn as discs; funds and stocks as rounded squares. */
  shape: "round" | "square";
}

// Funds whose marks were picked by hand, kept ahead of the generic stock set.
const FUNDS = new Set(["SPY", "VEA", "EEM"]);

// Mutual funds have no mark of their own: they wear their manager's.
const FUND_MARKS = new Map<string, string>([
  ["COCOAUSD", "/exchanges/cocos.png"], // Cocos Ahorro Dólares
]);

const COINS = new Map<string, string>([
  ...CRYPTO_ASSETS.map((a) => [a.code, a.logo] as const),
  ["USDT", "/crypto/usdt.png"],
]);

/**
 * The mark for an instrument symbol, or null (bonds, funds we have no art for).
 * A CEDEAR ("SPY.AR") shows its foreign ticker's mark, and "BRK.B" is filed as BRKB.
 */
export function assetLogo(symbol: string): AssetLogoSrc | null {
  const base = underlying(symbol).toUpperCase();
  const coin = COINS.get(base);
  if (coin) return { src: coin, shape: "round" };
  if (FUNDS.has(base))
    return { src: `/etf/${base.toLowerCase()}.png`, shape: "square" };
  const fund = FUND_MARKS.get(base);
  if (fund) return { src: fund, shape: "square" };
  const key = base.replace(/\./g, "");
  if (STOCK_LOGOS.has(key))
    return { src: `/stocks/${key}.png`, shape: "square" };
  return null;
}
