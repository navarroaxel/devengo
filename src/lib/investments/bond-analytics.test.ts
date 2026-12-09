import { describe, expect, it } from "vitest";
import { analyzeBond, remaining } from "./bond-analytics";

const f = (date: string, i: number, a = 0, r: number | null = 100) => ({
  date,
  interestPer100: i,
  amortizationPer100: a,
  residualPct: r,
});

describe("remaining", () => {
  it("splits into whole months and days", () => {
    expect(remaining("2026-12-09", "2029-10-31")).toEqual({
      months: 34,
      days: 22,
    });
    expect(remaining("2026-12-09", "2026-12-20")).toEqual({
      months: 0,
      days: 11,
    });
  });
});

describe("analyzeBond", () => {
  it("prices a zero-coupon bond: yield and modified duration", () => {
    const a = analyzeBond([f("2027-12-09", 0, 100)], 90, "2026-12-09")!;
    expect(a.yieldToMaturity).toBeCloseTo(100 / 90 - 1, 4);
    expect(a.modifiedDuration).toBeCloseTo(1 / (100 / 90), 3);
    expect(a.accrued).toBe(0);
    expect(a.parity).toBeCloseTo(90, 5);
    expect(a.maturity).toBe("2027-12-09");
  });

  it("accrues the next coupon between the previous and the next date", () => {
    const a = analyzeBond(
      [f("2026-11-30", 0.5), f("2026-12-30", 0.5), f("2027-01-29", 0.5, 100)],
      75,
      "2026-12-09",
    )!;
    expect(a.nextPayment).toBe("2026-12-30");
    expect(a.accrued).toBeCloseTo((0.5 * 9) / 30, 6);
    expect(a.technicalValue).toBeCloseTo(100 + a.accrued, 6);
    expect(a.parity).toBeCloseTo((75 / a.technicalValue) * 100, 6);
  });

  it("uses the residual of the next payment", () => {
    const a = analyzeBond(
      [f("2027-01-01", 1, 50, 80), f("2027-07-01", 1, 30, 30)],
      70,
      "2026-12-09",
    )!;
    expect(a.residual).toBe(80);
  });

  it("returns null when nothing is left to pay and no yield without a price", () => {
    expect(analyzeBond([f("2026-01-01", 1)], 90, "2026-12-09")).toBeNull();
    expect(
      analyzeBond([f("2027-01-01", 1, 100)], null, "2026-12-09")!
        .yieldToMaturity,
    ).toBeNull();
  });

  it("treats the quote as the full price when solving the yield", () => {
    const a = analyzeBond(
      [f("2026-12-30", 0.5), f("2027-12-30", 0, 100)],
      100,
      "2026-12-09",
    )!;
    // Pays 100.5 in 21 days and 100 a year after: yield > 0 only if the
    // quote is not topped up with accrued interest.
    expect(a.yieldToMaturity).toBeGreaterThan(0);
  });

  it("deflates the quote of a CCL-paying bond by the CCL/MEP gap", () => {
    const flows = [f("2027-12-09", 0, 100)];
    const plain = analyzeBond(flows, 90, "2026-12-09")!;
    const adj = analyzeBond(flows, 90, "2026-12-09", 1.05)!;
    expect(adj.yieldToMaturity).toBeCloseTo(100 / (90 / 1.05) - 1, 4);
    expect(adj.yieldToMaturity!).toBeGreaterThan(plain.yieldToMaturity!);
    expect(adj.technicalValue).toBeCloseTo(105, 6);
    expect(adj.parity).toBeCloseTo((90 / 105) * 100, 6);
  });

  it("accrues from the issue date before the first coupon", () => {
    const flows = [f("2027-01-01", 5), f("2027-07-01", 5, 100)];
    expect(analyzeBond(flows, 90, "2026-10-01")!.accrued).toBe(0);
    const a = analyzeBond(flows, 90, "2026-10-01", 1, "2026-07-01")!;
    expect(a.accrued).toBeCloseTo((5 * 92) / 184, 6);
  });
});
