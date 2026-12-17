import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { benchmarkValue, closeOnOrBefore } from "./benchmark";

const series = [
  { date: "2024-01-02", close: "100" },
  { date: "2024-01-05", close: "110" },
  { date: "2024-06-03", close: "200" },
];
const priceOn = closeOnOrBefore(series);
const f = (date: string, amount: number) => ({
  date,
  amount: new Decimal(amount),
});

describe("closeOnOrBefore", () => {
  it("uses the last session on or before the date", () => {
    expect(priceOn("2024-01-05")?.toNumber()).toBe(110);
    expect(priceOn("2024-01-07")?.toNumber()).toBe(110);
    expect(priceOn("2025-01-01")?.toNumber()).toBe(200);
  });

  it("has no price before the series starts", () => {
    expect(priceOn("2024-01-01")).toBeNull();
  });
});

describe("benchmarkValue", () => {
  it("buys units with money in and sells them with money out", () => {
    // 1000 at 100 = 10 units; 220 out at 110 = 2 units sold; 8 units at 200.
    const v = benchmarkValue(
      [f("2024-01-02", -1000), f("2024-01-06", 220)],
      priceOn,
      "2024-06-03",
    );
    expect(v?.toNumber()).toBe(1600);
  });

  it("is null when a flow predates the price history", () => {
    expect(
      benchmarkValue([f("2023-12-01", -1000)], priceOn, "2024-06-03"),
    ).toBeNull();
  });

  it("is null when more was taken out than the benchmark held", () => {
    expect(
      benchmarkValue(
        [f("2024-01-02", -1000), f("2024-06-03", 5000)],
        priceOn,
        "2024-06-03",
      ),
    ).toBeNull();
  });
});
