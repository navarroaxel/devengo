import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { pastMonths, sumPlans, yearlySpending } from "./income-projection";

describe("pastMonths", () => {
  it("ends at the given month, oldest first, across a year boundary", () => {
    expect(pastMonths("2026-02", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
});

describe("sumPlans", () => {
  const plans = [
    {
      monthlyArs: new Decimal(100),
      netMonthlyArs: new Decimal(80),
      startMonth: "2027-02",
    },
    { monthlyArs: new Decimal(50), startMonth: "2027-01" },
  ] as never;
  it("uses net when asked, falling back to gross, and honours start month", () => {
    const months = ["2027-01", "2027-02"];
    expect(sumPlans(plans, months, true).toNumber()).toBe(50 + 50 + 80);
    expect(sumPlans(plans, months, false).toNumber()).toBe(50 + 50 + 100);
  });
});

describe("yearlySpending", () => {
  it("scales the closed-month average to 12 and splits out investments", () => {
    const r = yearlySpending(
      new Decimal(1200),
      new Decimal(200),
      10,
      new Decimal(2),
    );
    expect(r.spending.toNumber()).toBe(2400);
    expect(r.excluded.toNumber()).toBe(480);
  });
});
