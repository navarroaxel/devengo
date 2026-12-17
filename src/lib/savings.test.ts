import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { addMonths } from "./dates";
import {
  monthsEndingAt,
  runwayMonths,
  savingsRate,
  savingsSummary,
} from "./savings";

const m = (month: string, income: number, expense: number) => ({
  month,
  income: new Decimal(income),
  expense: new Decimal(expense),
});

describe("addMonths", () => {
  it("crosses year boundaries both ways", () => {
    expect(addMonths("2024-11", 3)).toBe("2025-02");
    expect(addMonths("2024-02", -3)).toBe("2023-11");
    expect(addMonths("2024-12", 0)).toBe("2024-12");
  });
});

describe("monthsEndingAt", () => {
  it("lists the months oldest first, ending at the current one", () => {
    expect(monthsEndingAt("2024-02", 4)).toEqual([
      "2023-11",
      "2023-12",
      "2024-01",
      "2024-02",
    ]);
  });
});

describe("savingsRate", () => {
  it("is the share of income left after expenses", () => {
    expect(savingsRate(new Decimal(1000), new Decimal(750))?.toNumber()).toBe(
      0.25,
    );
    expect(savingsRate(new Decimal(1000), new Decimal(1200))?.toNumber()).toBe(
      -0.2,
    );
  });

  it("is null without income", () => {
    expect(savingsRate(new Decimal(0), new Decimal(10))).toBeNull();
  });
});

describe("savingsSummary", () => {
  it("counts the idle months after the first movement in the rate", () => {
    const m = (month: string, income: string, expense: string) => ({
      month,
      income: new Decimal(income),
      expense: new Decimal(expense),
    });
    const r = savingsSummary(
      [
        m("2024-01", "1000", "600"),
        m("2024-02", "0", "0"),
        m("2024-03", "0", "0"),
      ],
      "2024-04",
    );
    expect(r.rateMonths).toBe(3);
  });

  it("leaves the current month out and weights the rate by income", () => {
    const s = savingsSummary(
      [m("2024-01", 1000, 500), m("2024-02", 3000, 2500), m("2024-03", 0, 900)],
      "2024-03",
    );
    // (4000 - 3000) / 4000
    expect(s.rate?.toNumber()).toBe(0.25);
    expect(s.avgExpense?.toNumber()).toBe(1500);
    expect(s.avgMonths).toBe(2);
  });

  it("averages only the latest complete months", () => {
    const s = savingsSummary(
      [
        m("2024-01", 100, 9000),
        m("2024-02", 100, 100),
        m("2024-03", 100, 200),
        m("2024-04", 100, 300),
        m("2024-05", 100, 5000),
      ],
      "2024-05",
    );
    expect(s.avgExpense?.toNumber()).toBe(200);
    expect(s.avgMonths).toBe(3);
  });

  it("does not count the empty months before the first movement", () => {
    const s = savingsSummary(
      [m("2024-01", 0, 0), m("2024-02", 0, 0), m("2024-03", 1000, 600)],
      "2024-04",
    );
    expect(s.avgExpense?.toNumber()).toBe(600);
    expect(s.avgMonths).toBe(1);
  });

  it("has nothing to say with no complete month", () => {
    expect(savingsSummary([m("2024-03", 10, 5)], "2024-03")).toEqual({
      rate: null,
      avgExpense: null,
      avgMonths: 0,
      rateMonths: 0,
    });
  });
});

describe("runwayMonths", () => {
  it("divides what is available by the monthly expense", () => {
    expect(runwayMonths(new Decimal(9000), new Decimal(1500))?.toNumber()).toBe(
      6,
    );
  });

  it("is null with nothing available or no expense", () => {
    expect(runwayMonths(new Decimal(-1), new Decimal(10))).toBeNull();
    expect(runwayMonths(new Decimal(10), new Decimal(0))).toBeNull();
    expect(runwayMonths(new Decimal(10), null)).toBeNull();
  });
});
