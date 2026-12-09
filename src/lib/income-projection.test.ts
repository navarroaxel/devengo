import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { nextMonths, projectMonths } from "./income-projection";

const d = (v: number) => new Decimal(v);

describe("nextMonths", () => {
  it("starts at the given month and crosses the year", () => {
    expect(nextMonths("2026-11", 4)).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });
});

describe("projectMonths", () => {
  const months = nextMonths("2026-12", 3);
  const plans = [
    { source: "salary" as const, monthlyArs: d(9000), startMonth: "2026-12" },
    { source: "billing" as const, monthlyArs: d(3000), startMonth: "2027-01" },
  ];

  it("adds each plan from its start month", () => {
    const r = projectMonths({
      months,
      plans,
      investedMonthly: 2000,
      bondInterestByMonth: new Map(),
      startingCapital: 0,
    });
    expect(r.map((x) => x.income.toNumber())).toEqual([9000, 12000, 12000]);
    expect(r[0].left.toNumber()).toBe(7000);
    expect(r[1].left.toNumber()).toBe(10000);
  });

  it("accumulates contributions and bond interest into capital", () => {
    const r = projectMonths({
      months,
      plans,
      investedMonthly: 2000,
      bondInterestByMonth: new Map([["2027-01", d(500)]]),
      startingCapital: 10000,
    });
    expect(r.map((x) => x.capital.toNumber())).toEqual([12000, 14500, 16500]);
  });

  it("projects nothing for a plan that has not started", () => {
    const r = projectMonths({
      months: ["2026-12"],
      plans: [{ source: "billing", monthlyArs: d(1), startMonth: "2027-06" }],
      investedMonthly: 0,
      bondInterestByMonth: new Map(),
      startingCapital: 0,
    });
    expect(r[0].income.toNumber()).toBe(0);
  });
});
