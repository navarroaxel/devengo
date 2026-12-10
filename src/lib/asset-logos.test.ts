import { describe, expect, it } from "vitest";
import { assetLogo } from "./asset-logos";

describe("assetLogo", () => {
  it("uses the coin's disc for crypto, including USDT", () => {
    expect(assetLogo("BTC")).toEqual({
      src: "/crypto/btc.png",
      shape: "round",
    });
    expect(assetLogo("USDT")?.src).toBe("/crypto/usdt.png");
  });

  it("maps a CEDEAR to its foreign ticker", () => {
    expect(assetLogo("SPY.AR")).toEqual({
      src: "/etf/spy.png",
      shape: "square",
    });
    expect(assetLogo("AAPL.AR")?.src).toBe("/stocks/AAPL.png");
  });

  it("finds tickers filed without their dot", () => {
    expect(assetLogo("BRK.B")?.src).toBe("/stocks/BRKB.png");
  });

  it("has nothing for bonds", () => {
    expect(assetLogo("AL30")).toBeNull();
  });
});
