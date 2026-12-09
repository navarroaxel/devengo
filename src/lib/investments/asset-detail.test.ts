import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { belongsToAsset, buildAgenda, summarizeAsset } from "./asset-detail";

const p = (date: string, i: number, a: number) => ({
  date,
  interest: new Decimal(i),
  amortization: new Decimal(a),
  total: new Decimal(i + a),
  residualPct: null,
});

describe("asset detail", () => {
  it("matches a CEDEAR and its foreign listing to the same page", () => {
    expect(belongsToAsset("SPY.AR", "SPY")).toBe(true);
    expect(belongsToAsset("SPY", "spy")).toBe(true);
    expect(belongsToAsset("SPYD", "SPY")).toBe(false);
  });

  it("merges the same date across accounts and keeps a running total", () => {
    const rows = buildAgenda([
      p("2027-01-09", 10, 0),
      p("2026-12-30", 5, 0),
      p("2027-01-09", 2, 3),
    ]);
    expect(rows.map((r) => r.date)).toEqual(["2026-12-30", "2027-01-09"]);
    expect(rows[1].total.toNumber()).toBe(15);
    expect(rows[1].amortization.toNumber()).toBe(3);
    expect(rows[1].cumulative.toNumber()).toBe(20);
  });
});

describe("summarizeAsset", () => {
  const h = (value: string, cost: string, qty: string, ratio?: number) =>
    ({
      symbol: "SPY",
      type: ratio ? "cedear" : "stock",
      currency: "USD",
      cedearRatio: ratio ?? null,
      baseValue: new Decimal(value),
      baseCost: new Decimal(cost),
      position: { quantity: new Decimal(qty) },
      payments: [],
    }) as never;

  it("adds value and cost across positions and derives the gain", () => {
    const r = summarizeAsset([h("150", "100", "3"), h("50", "100", "1")]);
    expect(r.totalBase.toNumber()).toBe(200);
    expect(r.gain.toNumber()).toBe(0);
    expect(r.gainPct?.toNumber()).toBe(0);
    expect(r.equity).toBe(true);
    expect(r.totalShares.toNumber()).toBe(4);
  });

  it("converts CEDEAR units to underlying shares by ratio", () => {
    const r = summarizeAsset([h("10", "5", "20", 10)]);
    expect(r.totalShares.toNumber()).toBe(2);
  });

  it("has no gain percentage without cost", () => {
    expect(summarizeAsset([h("10", "0", "1")]).gainPct).toBeNull();
  });
});
