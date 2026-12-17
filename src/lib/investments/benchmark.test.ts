import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  benchmarkValue,
  closeOnOrBefore,
  isCompleteSeries,
  isSeriesFresh,
} from "./benchmark";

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
  });

  it("does not stretch an old close over a hole in the series", () => {
    // The last quote is months before: that is missing data, not a price.
    expect(priceOn("2025-01-01")).toBeNull();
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

describe("benchmarkValue order", () => {
  const price = () => new Decimal(100);
  const f = (date: string, n: string) => ({ date, amount: new Decimal(n) });
  it("rejects a withdrawal the position could not cover, even if a later deposit hides it", () => {
    expect(
      benchmarkValue(
        [
          f("2024-01-01", "-1000"),
          f("2024-02-01", "2000"),
          f("2024-03-01", "-2000"),
        ],
        price,
        "2024-04-01",
      ),
    ).toBeNull();
  });

  it("does not depend on the order flows arrive in", () => {
    const v = benchmarkValue(
      [f("2024-02-01", "500"), f("2024-01-01", "-1000")],
      price,
      "2024-04-01",
    );
    expect(v?.toFixed(0)).toBe("500");
  });

  it("allows a same-day deposit and withdrawal", () => {
    const v = benchmarkValue(
      [f("2024-01-01", "500"), f("2024-01-01", "-500")],
      price,
      "2024-04-01",
    );
    expect(v?.toFixed(0)).toBe("0");
  });
});

describe("benchmarkValue zero-net days", () => {
  it("ignores a same-day round trip before the prices start", () => {
    const v = benchmarkValue(
      [f("2023-12-01", -1000), f("2023-12-01", 1000), f("2024-01-02", -1000)],
      priceOn,
      "2024-01-05",
    );
    expect(v?.toFixed(0)).toBe("1100");
  });
});

describe("isSeriesFresh", () => {
  const stored = { fromDate: "2015-01-01", fetchedOn: "2026-12-17" };

  it("serves a series fetched today that reaches back far enough", () => {
    expect(isSeriesFresh(stored, "2015-01-01", "2026-12-17")).toBe(true);
    expect(isSeriesFresh(stored, "2020-01-01", "2026-12-17")).toBe(true);
  });

  it("asks again the next day, for an earlier start, or with nothing stored", () => {
    expect(isSeriesFresh(stored, "2015-01-01", "2026-12-18")).toBe(false);
    expect(isSeriesFresh(stored, "2010-01-01", "2026-12-17")).toBe(false);
    expect(isSeriesFresh(undefined, "2015-01-01", "2026-12-17")).toBe(false);
  });
});

describe("isCompleteSeries", () => {
  const daily = (from: string, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.parse(from) + i * 86_400_000);
      return { date: d.toISOString().slice(0, 10), close: "100" };
    });
  const stored = daily("2020-01-01", 300); // through 2020-10-26
  it("accepts a longer series that reaches back and to the present", () => {
    expect(
      isCompleteSeries(
        daily("2019-12-28", 310),
        stored,
        "2020-10-31",
        "2020-01-01",
      ),
    ).toBe(true);
  });

  it("rejects an empty answer, one cut short, or one that stops early", () => {
    expect(isCompleteSeries([], stored, "2020-10-31", "2020-01-01")).toBe(
      false,
    );
    // One row from years of timestamps: far fewer than what is stored.
    expect(
      isCompleteSeries(
        daily("2020-10-30", 1),
        stored,
        "2020-10-31",
        "2020-01-01",
      ),
    ).toBe(false);
    // Reaches back but stops a month before today.
    expect(
      isCompleteSeries(
        daily("2019-12-28", 270),
        stored,
        "2020-10-31",
        "2020-01-01",
      ),
    ).toBe(false);
  });

  it("does not take a series that starts after the requested start", () => {
    // Today's close only, or the same old range when earlier history was asked.
    expect(
      isCompleteSeries(
        daily("2020-10-31", 1),
        null,
        "2020-10-31",
        "2015-01-01",
      ),
    ).toBe(false);
    expect(
      isCompleteSeries(
        daily("2020-01-01", 300),
        null,
        "2020-10-26",
        "2015-01-01",
      ),
    ).toBe(false);
  });

  it("accepts the first download when it covers the start and the present", () => {
    expect(
      isCompleteSeries(
        daily("2020-09-24", 37),
        null,
        "2020-10-31",
        "2020-10-01",
      ),
    ).toBe(true);
  });
});
