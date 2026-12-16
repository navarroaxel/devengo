import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  cryptoShare,
  foldSlices,
  rentType,
  variableIncomeGoal,
} from "./distribution";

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

describe("variableIncomeGoal", () => {
  const rent = (o: Record<string, number>) =>
    new Map(Object.entries(o).map(([k, v]) => [k, new Decimal(v)]));

  it("compares variable with fixed income only", () => {
    const r = variableIncomeGoal(
      rent({ usd_var: 60, usd_fixed: 20, ars_fixed: 20 }),
      70,
    );
    expect(r.current.toString()).toBe("60");
    // 70% of the 100 in variable + fixed is 70; 60 held, so 10 to move.
    expect(r.gap.toString()).toBe("10");
  });

  it("ignores cash, stablecoins and crypto on both sides", () => {
    const base = rent({ usd_var: 60, usd_fixed: 40 });
    const withOthers = rent({
      usd_var: 60,
      usd_fixed: 40,
      cash: 500,
      usd_s: 300,
      btc: 200,
      nexo: 50,
      crypto_other: 10,
    });
    const a = variableIncomeGoal(base, 70);
    const b = variableIncomeGoal(withOthers, 70);
    expect(b.current.toString()).toBe(a.current.toString());
    expect(b.gap.toString()).toBe(a.gap.toString());
  });

  it("goes negative above the goal and handles no holdings or no goal", () => {
    expect(
      variableIncomeGoal(
        rent({ usd_var: 80, ars_fixed: 20 }),
        70,
      ).gap.toString(),
    ).toBe("-10");
    const empty = variableIncomeGoal(rent({ btc: 5 }), 70);
    expect(empty.current.toString()).toBe("0");
    expect(empty.gap.toString()).toBe("0");
    expect(
      variableIncomeGoal(
        rent({ usd_var: 50, usd_fixed: 50 }),
        null,
      ).gap.toString(),
    ).toBe("-50");
  });
});

describe("cryptoShare", () => {
  const rent = (o: Record<string, number>) =>
    new Map(Object.entries(o).map(([k, v]) => [k, new Decimal(v)]));

  it("is crypto over crypto plus variable and fixed income", () => {
    const r = cryptoShare(
      rent({
        btc: 4,
        nexo: 3,
        crypto_other: 3,
        usd_var: 60,
        usd_fixed: 20,
        ars_fixed: 10,
      }),
    );
    // 10 crypto of 100 in total.
    expect(r.toString()).toBe("10");
  });

  it("leaves cash and stablecoins out", () => {
    const r = cryptoShare(
      rent({ btc: 5, usd_var: 95, cash: 1000, usd_s: 400 }),
    );
    expect(r.toString()).toBe("5");
  });

  it("is 0 with nothing to compare", () => {
    expect(cryptoShare(rent({ cash: 10, usd_s: 5 })).toString()).toBe("0");
  });
});
