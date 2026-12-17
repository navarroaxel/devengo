import { describe, expect, it } from "vitest";
import { breakdownSeries, OTHER_KEY } from "./networth-breakdown";

const pair = (usd: number) => ({ ars: String(usd * 1000), usd: String(usd) });
const snap = (date: string, byType: Record<string, number>) => ({
  date,
  breakdown: {
    byType: Object.fromEntries(
      Object.entries(byType).map(([k, v]) => [k, pair(v)]),
    ),
    byCurrency: { ARS: pair(1), USD: pair(2) },
  },
});

describe("breakdownSeries", () => {
  it("orders the keys by the latest date and the points by date", () => {
    const s = breakdownSeries(
      [
        snap("2024-02-01", { cash: 10, cedear: 30 }),
        snap("2024-01-01", { cash: 50, cedear: 5 }),
      ],
      "byType",
      "USD",
    );
    expect(s.keys).toEqual(["cedear", "cash"]);
    expect(s.points).toEqual([
      { date: "2024-01-01", cedear: 5, cash: 50 },
      { date: "2024-02-01", cedear: 30, cash: 10 },
    ]);
  });

  it("reads the requested currency and dimension", () => {
    const s = breakdownSeries(
      [snap("2024-01-01", { cash: 1 })],
      "byCurrency",
      "ARS",
    );
    expect(s.points).toEqual([{ date: "2024-01-01", USD: 2000, ARS: 1000 }]);
  });

  it("leaves out debt, receivables and negative parts", () => {
    const s = breakdownSeries(
      [snap("2024-01-01", { cash: -5, debt: -100, receivable: 40, bond: 7 })],
      "byType",
      "USD",
    );
    expect(s.keys).toEqual(["bond"]);
  });

  it("folds what is past the largest parts into other", () => {
    const s = breakdownSeries(
      [
        snap("2024-01-01", { a: 1, b: 2, c: 3, d: 4, e: 5, f: 60 }),
        snap("2024-02-01", { a: 6, b: 5, c: 4, d: 3, e: 2, f: 1 }),
      ],
      "byType",
      "USD",
      4,
    );
    expect(s.keys).toEqual(["a", "b", "c", "d", OTHER_KEY]);
    expect(s.points[0][OTHER_KEY]).toBe(65);
    expect(s.points[1][OTHER_KEY]).toBe(3);
  });

  it("keeps a single leftover under its own name", () => {
    const s = breakdownSeries(
      [snap("2024-01-01", { a: 5, b: 4, c: 3 })],
      "byType",
      "USD",
      2,
    );
    expect(s.keys).toEqual(["a", "b", "c"]);
  });

  it("skips snapshots without a usable breakdown", () => {
    const s = breakdownSeries(
      [{ date: "2024-01-01", breakdown: {} }, snap("2024-02-01", { a: 1 })],
      "byType",
      "USD",
    );
    expect(s.points).toHaveLength(1);
    expect(breakdownSeries([], "byType", "USD")).toEqual({
      keys: [],
      points: [],
    });
  });
});
