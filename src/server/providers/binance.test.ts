import { describe, expect, it } from "vitest";
import { parseTickers } from "./binance";

describe("parseTickers", () => {
  it("maps USDT pairs to asset, price and 24h change", () => {
    expect(
      parseTickers([
        {
          symbol: "BTCUSDT",
          lastPrice: "47296.26000000",
          priceChangePercent: "-6.691",
          volume: "1",
        },
        {
          symbol: "NEXOUSDT",
          lastPrice: "0.533",
          priceChangePercent: "-3.791",
        },
      ]),
    ).toEqual([
      { asset: "BTC", price: "47296.26000000", changePct: "-6.691" },
      { asset: "NEXO", price: "0.533", changePct: "-3.791" },
    ]);
  });

  it("ignores pairs that are not quoted in USDT", () => {
    expect(
      parseTickers([
        { symbol: "BTCEUR", lastPrice: "1", priceChangePercent: "0" },
      ]),
    ).toEqual([]);
  });
});
