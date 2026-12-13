import { describe, expect, it } from "vitest";
import { parseHistory, parseLive, parseLiveBonds } from "./data912";

describe("parseLive", () => {
  it("maps symbols to price strings and drops zero/null prices", () => {
    const m = parseLive([
      { symbol: "GGAL", c: 6500.5 },
      { symbol: "ZERO", c: 0 },
      { symbol: "NULL", c: null },
    ]);
    expect([...m]).toEqual([["GGAL", "6500.5"]]);
  });

  it("throws on a malformed payload", () => {
    expect(() => parseLive({ symbol: "x" })).toThrow();
  });
});

describe("parseHistory", () => {
  it("keeps positive closes in order, as strings", () => {
    expect(
      parseHistory([
        { date: "2025-01-02", c: 10 },
        { date: "2025-01-03", c: null },
        { date: "2025-01-04", c: 0 },
        { date: "2025-01-05", c: 12.5 },
      ]),
    ).toEqual([
      { date: "2025-01-02", close: "10" },
      { date: "2025-01-05", close: "12.5" },
    ]);
  });
});

describe("parseLiveBonds", () => {
  it("keeps USD (D) lines keyed by base symbol with the daily change", () => {
    const m = parseLiveBonds([
      { symbol: "GD35D", c: 71.5, pct_change: -1.2 },
      { symbol: "AL30D", c: 68, pct_change: null },
      { symbol: "AO27D", c: 90 },
    ]);
    expect(m.get("GD35")).toEqual({ price: "71.5", changePct: "-1.2" });
    expect(m.get("AL30")).toEqual({ price: "68", changePct: null });
    expect(m.get("AO27")).toEqual({ price: "90", changePct: null });
  });

  it("drops peso lines, peso-priced D lines, zeros and nulls", () => {
    const m = parseLiveBonds([
      { symbol: "GD35", c: 71500 }, // ARS line, no D suffix
      { symbol: "BA37D", c: 45000 }, // ARS price on a D line
      { symbol: "X1D", c: 0 },
      { symbol: "X2D", c: null },
    ]);
    expect(m.size).toBe(0);
  });

  it("keeps a price of exactly 1000 and drops anything above", () => {
    const m = parseLiveBonds([
      { symbol: "AAD", c: 1000 },
      { symbol: "BBD", c: 1000.01 },
    ]);
    expect([...m.keys()]).toEqual(["AA"]);
  });
});
