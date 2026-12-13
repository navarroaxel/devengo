import { describe, expect, it } from "vitest";
import { parseYahooChart, parseYahooMeta } from "./yahoo";

const chart = (
  timestamp: number[] | undefined,
  close: (number | null)[],
  gmtoffset?: number,
) => ({
  chart: {
    result: [
      {
        meta: { gmtoffset },
        timestamp,
        indicators: { quote: [{ close }] },
      },
    ],
  },
});

describe("parseYahooChart", () => {
  it("returns [] for a null result or a missing timestamp list", () => {
    expect(parseYahooChart({ chart: { result: null } })).toEqual([]);
    expect(parseYahooChart(chart(undefined, []))).toEqual([]);
  });

  it("converts closes to strings dated by day", () => {
    // 2025-03-10T14:30:00Z
    expect(parseYahooChart(chart([1741617000], [101.25]))).toEqual([
      { date: "2025-03-10", close: "101.25" },
    ]);
  });

  it("applies the exchange gmt offset before taking the date", () => {
    // 2025-03-10T23:00:00Z is already the 11th in UTC+2.
    const ts = Date.UTC(2025, 2, 10, 23) / 1000;
    expect(parseYahooChart(chart([ts], [5], 7200))[0].date).toBe("2025-03-11");
    expect(parseYahooChart(chart([ts], [5], -10800))[0].date).toBe(
      "2025-03-10",
    );
  });

  it("drops null, zero and negative closes", () => {
    const day = 86400;
    const t0 = Date.UTC(2025, 0, 1) / 1000;
    const out = parseYahooChart(
      chart([t0, t0 + day, t0 + 2 * day, t0 + 3 * day], [null, 0, -1, 2]),
    );
    expect(out).toEqual([{ date: "2025-01-04", close: "2" }]);
  });

  it("keeps the latest candle when two share a date", () => {
    const t0 = Date.UTC(2025, 0, 1, 10) / 1000;
    expect(parseYahooChart(chart([t0, t0 + 3600], [1, 2]))).toEqual([
      { date: "2025-01-01", close: "2" },
    ]);
  });

  it("throws on a malformed payload", () => {
    expect(() => parseYahooChart({})).toThrow();
  });
});

describe("parseYahooMeta", () => {
  const meta = (m: object) => ({ chart: { result: [{ meta: m }] } });

  it("reads price, previous close, currency and name", () => {
    expect(
      parseYahooMeta(
        "GGAL.BA",
        meta({
          regularMarketPrice: 6500.5,
          chartPreviousClose: 6400,
          currency: "ARS",
          shortName: "Galicia",
          longName: "Grupo Galicia",
        }),
      ),
    ).toEqual({
      symbol: "GGAL.BA",
      price: "6500.5",
      previousClose: "6400",
      currency: "ARS",
      name: "Galicia",
    });
  });

  it("falls back to longName and nulls for missing optionals", () => {
    expect(
      parseYahooMeta("X", meta({ regularMarketPrice: 1, longName: "Long" })),
    ).toEqual({
      symbol: "X",
      price: "1",
      previousClose: null,
      currency: null,
      name: "Long",
    });
  });

  it("returns null for no result or a non-positive price", () => {
    expect(parseYahooMeta("X", { chart: { result: null } })).toBeNull();
    expect(parseYahooMeta("X", { chart: { result: [] } })).toBeNull();
    expect(parseYahooMeta("X", meta({ regularMarketPrice: 0 }))).toBeNull();
  });
});
