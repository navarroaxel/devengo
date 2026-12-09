import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { performanceKey, summarizePerformance } from "./performance";

const d = (n: number) => new Decimal(n);

describe("performanceKey", () => {
  it("merges CEDEAR and foreign ticker", () => {
    expect(performanceKey("SPY.AR", "cedear")).toBe("SPY");
  });
  it("merges bond tickers across currencies", () => {
    expect(performanceKey("AN29D", "bond")).toBe("AN29");
    expect(performanceKey("DNCAD", "on")).toBe("DNCA");
    expect(performanceKey("AN29", "bond")).toBe("AN29");
  });
  it("does not strip letters from stocks", () => {
    expect(performanceKey("ACWI", "etf")).toBe("ACWI");
  });
});

describe("summarizePerformance", () => {
  it("adds income to the price gain and merges listings", () => {
    const { rows, total } = summarizePerformance([
      {
        key: "AN29",
        name: "AN29",
        invested: d(900),
        value: d(950),
        income: d(30),
      },
      {
        key: "AN29",
        name: "AN29",
        invested: d(100),
        value: d(95),
        income: d(5),
      },
      {
        key: "SPY",
        name: "SPY",
        invested: d(1000),
        value: d(1200),
        income: d(0),
      },
    ]);
    const an29 = rows.find((r) => r.key === "AN29")!;
    expect(an29.gain.toNumber()).toBe(80);
    expect(an29.pct!.toNumber()).toBe(8);
    expect(rows[0].key).toBe("SPY");
    expect(total.gain.toNumber()).toBe(280);
  });
  it("has no percent when nothing was invested", () => {
    const { rows } = summarizePerformance([
      { key: "X", name: "X", invested: d(0), value: d(5), income: d(0) },
    ]);
    expect(rows[0].pct).toBeNull();
  });
});
