import { describe, expect, it } from "vitest";
import {
  CRYPTO_ASSETS,
  DEFAULT_WIDGETS,
  storedWidgetPrefsSchema,
  widgetPrefsSchema,
} from "./widgets";

describe("widgetPrefsSchema", () => {
  it("accepts the defaults", () => {
    expect(widgetPrefsSchema.safeParse(DEFAULT_WIDGETS).success).toBe(true);
  });

  it("uppercases and trims tickers", () => {
    const r = widgetPrefsSchema.parse({
      markets: [" brk-b ", "aapl"],
      crypto: [],
      currencies: [],
    });
    expect(r.markets).toEqual(["BRK-B", "AAPL"]);
  });

  it("rejects malformed tickers, duplicates and too many entries", () => {
    const ok = { crypto: [] as string[], currencies: [] as string[] };
    expect(
      widgetPrefsSchema.safeParse({ ...ok, markets: ["SP Y"] }).success,
    ).toBe(false);
    expect(
      widgetPrefsSchema.safeParse({ ...ok, markets: ["SPY", "spy"] }).success,
    ).toBe(false);
    expect(
      widgetPrefsSchema.safeParse({
        ...ok,
        markets: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
      }).success,
    ).toBe(false);
  });

  it("only allows tokens from the catalog", () => {
    expect(
      widgetPrefsSchema.safeParse({
        markets: [],
        crypto: ["ETH", "SOL"],
        currencies: [],
      }).success,
    ).toBe(true);
    expect(
      widgetPrefsSchema.safeParse({
        markets: [],
        crypto: ["SHIB"],
        currencies: [],
      }).success,
    ).toBe(false);
  });

  it("has unique catalog codes", () => {
    const codes = CRYPTO_ASSETS.map((a) => a.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("only allows currencies from the catalog, CHF and CNY included", () => {
    const base = { markets: [], crypto: [] as string[] };
    expect(
      widgetPrefsSchema.safeParse({
        ...base,
        currencies: ["EUR", "CHF", "CNY"],
      }).success,
    ).toBe(true);
    expect(
      widgetPrefsSchema.safeParse({ ...base, currencies: ["XXX"] }).success,
    ).toBe(false);
  });

  it("reads rows saved before the currencies card existed", () => {
    expect(
      storedWidgetPrefsSchema.safeParse({ markets: ["SPY"], crypto: [] })
        .success,
    ).toBe(true);
  });
});
