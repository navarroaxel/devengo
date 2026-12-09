import { describe, expect, it } from "vitest";
import { parseHistory, parseLive } from "./data912";
import { parseYahooChart } from "./yahoo";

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
