import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  monthSettled,
  pastMonths,
  sumPlans,
  yearlySpending,
} from "./income-projection";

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

describe("monthSettled", () => {
  const zero = { salary: 0, billing: 0 };

  it("is settled once the pay arrived and the invoice is in full", () => {
    expect(
      monthSettled(
        { salary: 9000, billing: 3589699.61 },
        { salary: 7375887, billing: 3589699.61 },
      ),
    ).toBe(true);
  });

  it("is not while the pay or the invoice is still missing", () => {
    const planned = { salary: 9000, billing: 3000 };
    expect(monthSettled(planned, { salary: 0, billing: 3000 })).toBe(false);
    expect(monthSettled(planned, { salary: 500, billing: 2999 })).toBe(false);
  });

  it("ignores a source with no plan this month", () => {
    expect(
      monthSettled({ salary: 0, billing: 3000 }, { ...zero, billing: 3000 }),
    ).toBe(true);
    expect(
      monthSettled({ salary: 9000, billing: 0 }, { ...zero, salary: 1 }),
    ).toBe(true);
  });

  it("never settles a month with nothing planned", () => {
    expect(monthSettled(zero, { salary: 100, billing: 100 })).toBe(false);
  });
});
