import { describe, expect, it } from "vitest";
import { parseCountryRisk } from "./argentinadatos";
import { parseHistory, parseLive, parseLiveBonds } from "./data912";
import { parseYahooChart, parseYahooMeta } from "./yahoo";

describe("parseYahooChart", () => {
  const chart = (
    timestamp: number[],
    close: (number | null)[],
    gmtoffset = -10800,
  ) => ({
    chart: {
      result: [
        { meta: { gmtoffset }, timestamp, indicators: { quote: [{ close }] } },
      ],
    },
  });

  it("dates candles in the exchange timezone and skips null closes", () => {
    // 2026-06-01 21:00 UTC is 18:00 ART (same day); 2026-06-02 02:00 UTC is 23:00 ART on 06-01.
    const out = parseYahooChart(
      chart(
        [
          Date.UTC(2026, 5, 1, 21) / 1000,
          Date.UTC(2026, 5, 3, 21) / 1000,
          Date.UTC(2026, 5, 4, 21) / 1000,
        ],
        [100.5, null, 102],
      ),
    );
    expect(out).toEqual([
      { date: "2026-06-01", close: "100.5" },
      { date: "2026-06-04", close: "102" },
    ]);
  });

  it("keeps the latest value when two candles share a date", () => {
    const t = Date.UTC(2026, 5, 1, 15) / 1000;
    const out = parseYahooChart(chart([t, t + 3600], [10, 11]));
    expect(out).toEqual([{ date: "2026-06-01", close: "11" }]);
  });

  it("returns [] when Yahoo has no result", () => {
    expect(parseYahooChart({ chart: { result: null } })).toEqual([]);
  });
});

describe("data912 parsing", () => {
  it("drops zero and null live prices", () => {
    const m = parseLive([
      { symbol: "AL30", c: 84310 },
      { symbol: "DEAD", c: 0 },
      { symbol: "NOPX", c: null },
    ]);
    expect([...m.entries()]).toEqual([["AL30", "84310"]]);
  });

  it("maps history rows", () => {
    expect(
      parseHistory([
        { date: "2026-01-02", c: 5.5 },
        { date: "2026-01-03", c: null },
      ]),
    ).toEqual([{ date: "2026-01-02", close: "5.5" }]);
  });
});

describe("parseYahooMeta", () => {
  const json = (price: number, prev?: number) => ({
    chart: {
      result: [
        { meta: { regularMarketPrice: price, chartPreviousClose: prev } },
      ],
    },
  });

  it("reads the live price and previous close", () => {
    expect(parseYahooMeta("SPY", json(712.54, 724.75))).toEqual({
      symbol: "SPY",
      price: "712.54",
      previousClose: "724.75",
      currency: null,
      name: null,
    });
  });

  it("keeps the quote currency, since not every ticker is in USD", () => {
    const j = {
      chart: {
        result: [{ meta: { regularMarketPrice: 5200, currency: "ARS" } }],
      },
    };
    expect(parseYahooMeta("GGAL.BA", j)?.currency).toBe("ARS");
  });

  it("returns null without a usable price and keeps a missing previous close", () => {
    expect(parseYahooMeta("SPY", json(0))).toBeNull();
    expect(parseYahooMeta("SPY", json(10))?.previousClose).toBeNull();
    expect(parseYahooMeta("SPY", { chart: { result: null } })).toBeNull();
  });
});

describe("parseLiveBonds", () => {
  const list = [
    { symbol: "AO29D", c: 75.66, pct_change: 0.39 },
    { symbol: "GD35D", c: 68.86, pct_change: null },
    { symbol: "GD35", c: 114200, pct_change: 0.35 },
    { symbol: "AN29D", c: 0, pct_change: null },
    { symbol: "BA37D", c: 106190, pct_change: 0.1 },
  ];

  it("keeps USD bonds by base symbol and ignores the peso lines", () => {
    const m = parseLiveBonds(list);
    expect(m.get("AO29")).toEqual({ price: "75.66", changePct: "0.39" });
    expect(m.get("GD35")).toEqual({ price: "68.86", changePct: null });
    expect(m.size).toBe(2);
  });

  it("drops D lines quoted in pesos", () => {
    expect(parseLiveBonds(list).has("BA37")).toBe(false);
  });

  it("drops zero prices", () => {
    expect(parseLiveBonds(list).has("AN29")).toBe(false);
  });
});

describe("parseCountryRisk", () => {
  it("returns the latest reading and the one before it, whatever the order", () => {
    expect(
      parseCountryRisk([
        { fecha: "2026-12-09", valor: 911 },
        { fecha: "2026-12-07", valor: 880 },
        { fecha: "2026-12-08", valor: 898 },
      ]),
    ).toEqual({ date: "2026-12-09", points: 911, previous: 898 });
  });

  it("handles a single reading and an empty series", () => {
    expect(parseCountryRisk([{ fecha: "2026-12-09", valor: 911 }])).toEqual({
      date: "2026-12-09",
      points: 911,
      previous: null,
    });
    expect(parseCountryRisk([])).toBeNull();
  });
});
