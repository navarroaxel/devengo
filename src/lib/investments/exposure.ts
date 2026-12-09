import Decimal from "decimal.js";

export interface ExposureHolding {
  symbol: string;
  name: string;
  type: string;
  accountName: string;
  baseValue: Decimal | null;
  position?: { quantity: Decimal };
  cedearRatio?: number | null;
}

export interface ExposureSource {
  symbol: string;
  accountName: string;
  type: string;
  value: Decimal;
  /** Underlying shares held: qty for stocks/ETFs, qty / ratio for CEDEARs. */
  shares: Decimal | null;
}

export interface Exposure {
  /** The underlying ticker, e.g. SPY for both SPY.AR (CEDEAR) and SPY (XTB). */
  key: string;
  name: string;
  value: Decimal;
  /** Underlying shares across every listing; null if any CEDEAR lacks its ratio. */
  shares: Decimal | null;
  /** Share of the variable-income total, 0..100. */
  share: Decimal;
  sources: ExposureSource[];
}

const VARIABLE = new Set(["stock", "etf", "cedear"]);

/** A CEDEAR tracks its foreign ticker; "SPY.AR" and "SPY" are the same exposure. */
export const underlying = (symbol: string): string =>
  symbol.replace(/\.AR$/i, "");

function sharesOf(h: ExposureHolding): Decimal | null {
  if (!h.position) return null;
  if (h.type !== "cedear") return h.position.quantity;
  return h.cedearRatio ? h.position.quantity.div(h.cedearRatio) : null;
}

const cleanName = (n: string) => n.replace(/\s*\(CEDEAR\)\s*$/i, "");

/**
 * Variable-income exposure per underlying asset, largest first. Values are the
 * holdings' base-currency value, so CEDEARs are already converted at the
 * user's MEP/CCL rate and compare directly with USD-listed stocks.
 */
export function aggregateExposure(holdings: ExposureHolding[]): {
  total: Decimal;
  items: Exposure[];
} {
  const by = new Map<string, Omit<Exposure, "share">>();
  for (const h of holdings) {
    if (!VARIABLE.has(h.type) || !h.baseValue) continue;
    const key = underlying(h.symbol);
    const cur = by.get(key) ?? {
      key,
      name: cleanName(h.name),
      value: new Decimal(0),
      shares: new Decimal(0) as Decimal | null,
      sources: [],
    };
    const sh = sharesOf(h);
    cur.value = cur.value.plus(h.baseValue);
    cur.shares = cur.shares && sh ? cur.shares.plus(sh) : null;
    const src = cur.sources.find(
      (s) => s.symbol === h.symbol && s.accountName === h.accountName,
    );
    if (src) {
      src.value = src.value.plus(h.baseValue);
      src.shares = src.shares && sh ? src.shares.plus(sh) : null;
    } else
      cur.sources.push({
        symbol: h.symbol,
        accountName: h.accountName,
        type: h.type,
        value: h.baseValue,
        shares: sh,
      });
    by.set(key, cur);
  }
  const total = [...by.values()].reduce(
    (s, e) => s.plus(e.value),
    new Decimal(0),
  );
  const items = [...by.values()]
    .map((e) => ({
      ...e,
      share: total.isZero() ? new Decimal(0) : e.value.div(total).times(100),
      sources: e.sources.sort((a, b) => b.value.comparedTo(a.value)),
    }))
    .sort((a, b) => b.value.comparedTo(a.value));
  return { total, items };
}
