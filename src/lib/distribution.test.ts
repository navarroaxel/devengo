import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { foldSlices, rentType } from "./distribution";

const s = (key: string, v: number) => ({ key, value: new Decimal(v) });

describe("rentType", () => {
  it("classifies the assets the user holds", () => {
    expect(rentType("stablecoin", "USDT", "USD")).toBe("usd_s");
    expect(rentType("crypto", "BTC", "USD")).toBe("btc");
    expect(rentType("crypto", "NEXO", "USD")).toBe("nexo");
    expect(rentType("crypto", "ETH", "USD")).toBe("crypto_other");
    expect(rentType("etf", "VOO", "USD")).toBe("usd_var");
    expect(rentType("cedear", "SPY.AR", "ARS")).toBe("usd_var");
    expect(rentType("bond", "AL35", "USD")).toBe("usd_fixed");
    expect(rentType("lecap", "S31E6", "ARS")).toBe("ars_fixed");
  });
});

describe("foldSlices", () => {
  it("sorts by size and computes shares", () => {
    const r = foldSlices([s("a", 25), s("b", 75)], "other");
    expect(r.map((x) => x.key)).toEqual(["b", "a"]);
    expect(r[0].share).toBe(0.75);
  });

  it("folds slivers under the minimum share into other", () => {
    const r = foldSlices(
      [s("a", 90), s("b", 8), s("c", 1), s("d", 1)],
      "other",
    );
    expect(r.map((x) => x.key)).toEqual(["a", "b", "other"]);
    expect(r[2].value.toString()).toBe("2");
  });

  it("caps the slice count, keeping the biggest ones", () => {
    const items = Array.from({ length: 10 }, (_, i) => s(`k${i}`, 100 - i));
    const r = foldSlices(items, "other", { max: 4 });
    expect(r).toHaveLength(4);
    expect(r.at(-1)!.key).toBe("other");
  });

  it("drops zero and negative values and handles empty input", () => {
    expect(foldSlices([s("a", 0), s("b", -5)], "other")).toEqual([]);
    expect(foldSlices([], "other")).toEqual([]);
  });
});
