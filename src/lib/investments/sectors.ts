import Decimal from "decimal.js";
import type { Exposure } from "./exposure";

export const SECTORS = [
  "technology",
  "communication",
  "consumerDiscretionary",
  "consumerStaples",
  "financials",
  "healthCare",
  "industrials",
  "energy",
  "materials",
  "preciousMetals",
  "broadMarket",
  "other",
] as const;
export type Sector = (typeof SECTORS)[number];

// Underlying ticker -> sector (GICS-style). Sector ETFs take their sector;
// diversified ETFs (S&P 500, ACWI, regions) are "broadMarket" because the
// sector mix inside them is not looked through. Unknown tickers fall in
// "other" so a new holding never disappears from the view.
const BY_TICKER: Record<string, Sector> = {
  AAPL: "technology",
  DELL: "technology",
  INTC: "technology",
  MSFT: "technology",
  NVDA: "technology",
  PLTR: "technology",
  TSM: "technology",
  XLK: "technology",
  GOOGL: "communication",
  META: "communication",
  GCLA: "communication",
  AMZN: "consumerDiscretionary",
  MCD: "consumerDiscretionary",
  MELI: "consumerDiscretionary",
  NKE: "consumerDiscretionary",
  XLY: "consumerDiscretionary",
  KO: "consumerStaples",
  "BRK.B": "financials",
  JPM: "financials",
  PYPL: "financials",
  V: "financials",
  JNJ: "healthCare",
  UNH: "healthCare",
  MMM: "industrials",
  CVX: "energy",
  URA: "energy",
  COPX: "materials",
  GDX: "materials",
  TXAR: "materials",
  XLB: "materials",
  GLD: "preciousMetals",
  SLV: "preciousMetals",
  SPY: "broadMarket",
  ACWI: "broadMarket",
  EEM: "broadMarket",
  EWJ: "broadMarket",
  IEUR: "broadMarket",
  ILF: "broadMarket",
  VEA: "broadMarket",
};

export const sectorOf = (underlyingTicker: string): Sector =>
  BY_TICKER[underlyingTicker.toUpperCase()] ?? "other";

export interface SectorExposure {
  sector: Sector;
  value: Decimal;
  /** Share of the variable-income total, 0..100. */
  share: Decimal;
  members: Exposure[];
}

/** Groups per-asset exposures by sector, largest first. */
export function groupBySector(items: Exposure[]): SectorExposure[] {
  const by = new Map<Sector, Omit<SectorExposure, "share">>();
  for (const e of items) {
    const sector = sectorOf(e.key);
    const cur = by.get(sector) ?? {
      sector,
      value: new Decimal(0),
      members: [],
    };
    cur.value = cur.value.plus(e.value);
    cur.members.push(e);
    by.set(sector, cur);
  }
  const total = [...by.values()].reduce(
    (s, g) => s.plus(g.value),
    new Decimal(0),
  );
  return [...by.values()]
    .map((g) => ({
      ...g,
      share: total.isZero() ? new Decimal(0) : g.value.div(total).times(100),
      members: g.members.sort((a, b) => b.value.comparedTo(a.value)),
    }))
    .sort((a, b) => b.value.comparedTo(a.value));
}
