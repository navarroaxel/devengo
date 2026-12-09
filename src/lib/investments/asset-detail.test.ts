import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { belongsToAsset, buildAgenda } from "./asset-detail";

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
