import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { aggregateExposure, underlying } from "./exposure";

const h = (
  symbol: string,
  type: string,
  account: string,
  v: number | null,
  qty = 0,
) => ({
  symbol,
  name: symbol === "SPY.AR" ? "SPDR S&P 500 ETF (CEDEAR)" : symbol,
  type,
  accountName: account,
  baseValue: v === null ? null : new Decimal(v),
  position: { quantity: new Decimal(qty) },
  cedearRatio: symbol.endsWith(".AR") ? 60 : null,
});

describe("aggregateExposure", () => {
  it("strips the CEDEAR suffix", () => {
    expect(underlying("SPY.AR")).toBe("SPY");
    expect(underlying("TXAR")).toBe("TXAR");
  });

  it("merges CEDEAR and foreign listing and ignores non variable income", () => {
    const { total, items } = aggregateExposure([
      h("SPY.AR", "cedear", "Ualá", 600),
      h("SPY.AR", "cedear", "BullMarket", 30),
      h("SPY", "etf", "XTB", 70),
      h("AAPL", "stock", "XTB", 300),
      h("AL35", "bond", "BullMarket", 5000),
      h("BTC", "crypto", "Coindepo", 900),
      h("XYZ", "stock", "XTB", null),
    ]);
    expect(total.toNumber()).toBe(1000);
    expect(items.map((i) => i.key)).toEqual(["SPY", "AAPL"]);
    expect(items[0].value.toNumber()).toBe(700);
    expect(items[0].share.toNumber()).toBe(70);
    expect(items[0].name).toBe("SPDR S&P 500 ETF");
    expect(items[0].sources.map((s) => s.accountName)).toEqual([
      "Ualá",
      "XTB",
      "BullMarket",
    ]);
  });

  it("adds up underlying shares using the CEDEAR ratio", () => {
    const { items } = aggregateExposure([
      h("SPY.AR", "cedear", "Ualá", 600, 120),
      h("SPY", "etf", "XTB", 70, 6.8),
    ]);
    expect(items[0].shares?.toNumber()).toBeCloseTo(8.8);
    expect(items[0].sources.map((x) => x.shares?.toNumber())).toEqual(
      [2, 6.8].sort().reverse().length ? [2, 6.8] : [],
    );
  });

  it("handles an empty portfolio", () => {
    expect(aggregateExposure([]).items).toEqual([]);
  });
});
