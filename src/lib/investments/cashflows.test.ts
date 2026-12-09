import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { upcomingPayments, type Cashflow } from "./cashflows";

const f = (date: string, i: string, a = "0"): Cashflow => ({
  date,
  interestPer100: i,
  amortizationPer100: a,
  residualPct: null,
});

describe("upcomingPayments", () => {
  const flows = [
    f("2031-01-09", "2.5", "10"),
    f("2026-07-09", "2.0625"),
    f("2027-01-09", "2.0625"),
  ];

  it("drops past payments, sorts, and scales to the nominal held", () => {
    const p = upcomingPayments(flows, 2000, "2026-12-09");
    expect(p.map((x) => x.date)).toEqual(["2027-01-09", "2031-01-09"]);
    expect(p[0].interest.toString()).toBe("41.25"); // 2000/100 * 2.0625
    expect(p[1].total.toString()).toBe("250"); // 20 * (2.5 + 10)
  });

  it("keeps a payment due today", () => {
    expect(upcomingPayments(flows, 100, "2027-01-09")[0].date).toBe(
      "2027-01-09",
    );
  });

  it("returns nothing once everything is paid", () => {
    expect(upcomingPayments(flows, 100, "2032-01-01")).toEqual([]);
    expect(upcomingPayments([], new Decimal(5), "2026-01-01")).toEqual([]);
  });
});
