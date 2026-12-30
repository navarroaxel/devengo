import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assetLogo } from "./asset-logos";
import { STOCK_LOGOS } from "./stock-logos";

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

  it("has the mark of Despegar's CEDEAR", () => {
    expect(assetLogo("DESP.AR")).toEqual({
      src: "/stocks/DESP.png",
      shape: "square",
    });
  });

  it("finds tickers filed without their dot", () => {
    expect(assetLogo("BRK.B")?.src).toBe("/stocks/BRKB.png");
  });

  it("has the marks of Argentine stocks", () => {
    for (const t of ["GGAL", "BMA", "TXAR", "GCLA", "YPFD", "PAMP"])
      expect(assetLogo(t)).toEqual({
        src: `/stocks/${t}.png`,
        shape: "square",
      });
  });

  it("leaves out Argentine tickers that are another company in the US", () => {
    // AGRO is Agrometal in BYMA but Adecoagro in NYSE: the lookup is by ticker.
    for (const t of ["AGRO", "BOLT", "CELU", "HAVA", "INTR", "SEMI"])
      expect(assetLogo(t)).toBeNull();
  });

  it("gives a mutual fund its manager's mark", () => {
    expect(assetLogo("COCOAUSD")).toEqual({
      src: "/exchanges/cocos.png",
      shape: "square",
    });
  });

  it("has nothing for bonds", () => {
    expect(assetLogo("AL30")).toBeNull();
  });
});

describe("public/stocks", () => {
  const dir = path.join(process.cwd(), "public", "stocks");

  it("has a file for every listed ticker, so no mark is a broken image", () => {
    const missing = [...STOCK_LOGOS].filter(
      (t) => !existsSync(path.join(dir, `${t}.png`)),
    );
    expect(missing).toEqual([]);
  });

  it("lists every file, so none is shipped for nothing", () => {
    const unlisted = readdirSync(dir)
      .filter((f) => f.endsWith(".png"))
      .map((f) => f.replace(/\.png$/, ""))
      .filter((t) => !STOCK_LOGOS.has(t));
    expect(unlisted).toEqual([]);
  });

  it("points the fund mark at a file that exists", () => {
    const src = assetLogo("COCOAUSD")!.src;
    expect(existsSync(path.join(process.cwd(), "public", src))).toBe(true);
  });
});
