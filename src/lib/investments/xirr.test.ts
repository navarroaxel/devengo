import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { activeSpan, shownReturn, shownReturnLog, xirr, xirrLog } from "./xirr";

const f = (date: string, amount: number) => ({
  date,
  amount: new Decimal(amount),
});

describe("xirr", () => {
  it("gives the plain annual return for one flow in and one out", () => {
    const r = xirr([f("2024-01-01", -1000), f("2025-01-01", 1100)]);
    // 2024 is a leap year: 366 days, so slightly under 10%.
    expect(r).toBeCloseTo(1.1 ** (365 / 366) - 1, 6);
  });

  it("weights flows by how long the money was invested", () => {
    // Excel's XIRR documentation example.
    const r = xirr([
      f("2008-01-01", -10000),
      f("2008-03-01", 2750),
      f("2008-10-30", 4250),
      f("2009-02-15", 3250),
      f("2009-04-01", 2750),
    ]);
    expect(r).toBeCloseTo(0.373362535, 6);
  });

  it("handles losses", () => {
    const r = xirr([f("2023-01-01", -1000), f("2024-01-01", 500)]);
    expect(r).toBeCloseTo(-0.5, 6);
  });

  it("does not depend on the order of the flows", () => {
    const a = xirr([
      f("2024-06-01", -500),
      f("2023-01-01", -1000),
      f("2025-01-01", 1800),
    ]);
    const b = xirr([
      f("2023-01-01", -1000),
      f("2024-06-01", -500),
      f("2025-01-01", 1800),
    ]);
    expect(a).toBeCloseTo(b!, 9);
  });

  it("returns null when there is no rate to find", () => {
    expect(xirr([])).toBeNull();
    expect(xirr([f("2024-01-01", -1000)])).toBeNull();
    expect(xirr([f("2024-01-01", -1000), f("2025-01-01", -5)])).toBeNull();
    expect(xirr([f("2024-01-01", -1000), f("2024-01-01", 1100)])).toBeNull();
    expect(xirr([f("2024-01-01", -1000), f("2025-01-01", 0)])).toBeNull();
  });
});

describe("shownReturn", () => {
  it("keeps the annual rate from one year on", () => {
    expect(shownReturn(0.2, 365)).toEqual({ value: 0.2, annualized: true });
  });

  it("shows the return of the period itself under a year", () => {
    const r = shownReturn(0.21, 182.5);
    expect(r.annualized).toBe(false);
    expect(r.value).toBeCloseTo(0.1, 6);
  });
});

describe("xirr over a few days", () => {
  const d = (n: string) => new Decimal(n);
  it("solves a 5% gain in a day, far above 1000x a year", () => {
    const r = xirrLog([
      { date: "2024-01-01", amount: d("-1000") },
      { date: "2024-01-02", amount: d("1050") },
    ])!;
    expect(r).not.toBeNull();
    expect(shownReturnLog(r, 1).value).toBeCloseTo(0.05, 4);
  });

  it("solves a 5% loss in a day", () => {
    const r = xirrLog([
      { date: "2024-01-01", amount: d("-1000") },
      { date: "2024-01-02", amount: d("950") },
    ])!;
    expect(r).not.toBeNull();
    expect(shownReturnLog(r, 1).value).toBeCloseTo(-0.05, 4);
  });

  it("keeps a 10% loss in a day, which the annual rate rounds to -100%", () => {
    const flows = [
      { date: "2024-01-01", amount: d("-1000") },
      { date: "2024-01-02", amount: d("900") },
    ];
    expect(xirr(flows)).toBe(-1);
    expect(shownReturnLog(xirrLog(flows)!, 1).value).toBeCloseTo(-0.1, 6);
  });

  it("has no return for break-even round trips on several days", () => {
    expect(
      xirr([
        { date: "2024-01-01", amount: d("-1000") },
        { date: "2024-01-01", amount: d("1000") },
        { date: "2024-02-01", amount: d("-1000") },
        { date: "2024-02-01", amount: d("1000") },
      ]),
    ).toBeNull();
  });
});

describe("xirr netting", () => {
  it("nets flows exactly, so float residue is not a return", () => {
    const d = (n: string) => new Decimal(n);
    expect(
      xirr([
        { date: "2023-01-01", amount: d("-0.1") },
        { date: "2023-01-01", amount: d("-0.2") },
        { date: "2023-01-01", amount: d("0.3") },
        { date: "2024-01-01", amount: d("-0.7") },
        { date: "2024-01-01", amount: d("-0.1") },
        { date: "2024-01-01", amount: d("0.8") },
      ]),
    ).toBeNull();
  });
});

describe("xirr at zero and the active span", () => {
  const d = (n: string) => new Decimal(n);
  it("finds the zero rate of in, double, out (a sale, then a fee)", () => {
    expect(
      xirr([
        { date: "2021-01-01", amount: d("-1000") },
        { date: "2022-01-01", amount: d("2000") },
        { date: "2023-01-01", amount: d("-1000") },
      ]),
    ).toBe(0);
  });

  it("dates the period by days that net to something", () => {
    expect(
      activeSpan([
        { date: "2024-01-01", amount: d("-100") },
        { date: "2024-02-01", amount: d("110") },
        // A dividend and a fee of the same amount on a later day.
        { date: "2024-06-01", amount: d("1") },
        { date: "2024-06-01", amount: d("-1") },
      ]),
    ).toEqual({ from: "2024-01-01", to: "2024-02-01" });
    expect(activeSpan([])).toBeNull();
  });
});
