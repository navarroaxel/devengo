import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { Exposure } from "./exposure";
import { groupBySector, sectorOf } from "./sectors";

const e = (key: string, value: number): Exposure => ({
  key,
  name: key,
  value: new Decimal(value),
  shares: null,
  share: new Decimal(0),
  sources: [],
});

describe("sectorOf", () => {
  it("classifies stocks, sector ETFs and broad ETFs", () => {
    expect(sectorOf("NVDA")).toBe("technology");
    expect(sectorOf("xlk")).toBe("technology");
    expect(sectorOf("SPY")).toBe("broadMarket");
    expect(sectorOf("GLD")).toBe("preciousMetals");
  });

  it("falls back to other for unknown tickers", () => {
    expect(sectorOf("ZZZZ")).toBe("other");
  });
});

describe("groupBySector", () => {
  it("sums values, computes shares and sorts largest first", () => {
    const g = groupBySector([e("MSFT", 300), e("KO", 100), e("NVDA", 100)]);
    expect(g.map((x) => x.sector)).toEqual(["technology", "consumerStaples"]);
    expect(g[0].value.toString()).toBe("400");
    expect(g[0].share.toString()).toBe("80");
    expect(g[0].members.map((m) => m.key)).toEqual(["MSFT", "NVDA"]);
  });

  it("returns an empty list when nothing is held", () => {
    expect(groupBySector([])).toEqual([]);
  });
});
