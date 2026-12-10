import { describe, expect, it } from "vitest";
import {
  parseLiveChange,
  parseMarketChart,
  parseSimplePrice,
} from "./coingecko";

describe("coingecko parsing", () => {
  it("reads simple prices and drops missing ones", () => {
    const m = parseSimplePrice({
      bitcoin: { usd: 49690 },
      ghost: {},
      zero: { usd: 0 },
    });
    expect([...m]).toEqual([["bitcoin", "49690"]]);
  });

  it("collapses market_chart to one close per UTC day", () => {
    const day = Date.UTC(2026, 11, 8);
    const out = parseMarketChart({
      prices: [
        [day, 100],
        [day + 3_600_000, 101], // same day, later point wins
        [day + 86_400_000, 102],
      ],
    });
    expect(out).toEqual([
      { date: "2026-12-08", close: "101" },
      { date: "2026-12-09", close: "102" },
    ]);
  });
});

describe("parseLiveChange", () => {
  it("keeps price and 24h change, dropping coins without a price", () => {
    expect(
      parseLiveChange({
        coindepo: { usd: 0.1107, usd_24h_change: -1.455 },
        flat: { usd: 2 },
        ghost: {},
      }),
    ).toEqual([
      { id: "coindepo", price: "0.1107", changePct: "-1.455" },
      { id: "flat", price: "2", changePct: null },
    ]);
  });
});
