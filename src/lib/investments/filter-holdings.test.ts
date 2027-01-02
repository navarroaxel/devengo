import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { filterHoldings, holdingRent, matchesHolding } from "./filter-holdings";

const row = (symbol: string, name: string, v: number) => ({
  symbol,
  name,
  baseValue: new Decimal(v),
});
const groups = [
  {
    accountId: "a",
    baseValue: new Decimal(60),
    types: [
      {
        type: "bond",
        baseValue: new Decimal(60),
        rows: [
          row("AL35", "Bonos de la República Argentina", 40),
          row("GD38", "Bonos Globales", 20),
        ],
      },
    ],
  },
  {
    accountId: "b",
    baseValue: new Decimal(30),
    types: [
      {
        type: "etf",
        baseValue: new Decimal(30),
        rows: [row("SPY.AR", "SPDR S&P 500", 30)],
      },
    ],
  },
];

describe("matchesHolding", () => {
  it("matches ticker or description, ignoring case and accents", () => {
    expect(matchesHolding(row("AL35", "República", 1), "al35")).toBe(true);
    expect(matchesHolding(row("AL35", "República", 1), "republica")).toBe(true);
    expect(matchesHolding(row("AL35", "República", 1), "xyz")).toBe(false);
  });
  it("needs every word to match", () => {
    expect(matchesHolding(row("AL35", "Bonos Argentina", 1), "bonos arg")).toBe(
      true,
    );
    expect(matchesHolding(row("AL35", "Bonos Argentina", 1), "bonos spy")).toBe(
      false,
    );
  });
});

describe("filterHoldings", () => {
  it("returns everything for an empty query", () => {
    const r = filterHoldings(groups, new Decimal(90), "  ");
    expect(r.groups).toHaveLength(2);
    expect(r.total.toNumber()).toBe(90);
  });
  it("drops empty groups and recomputes subtotals", () => {
    const r = filterHoldings(groups, new Decimal(90), "bonos");
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].types[0].rows).toHaveLength(2);
    expect(r.total.toNumber()).toBe(60);
    const one = filterHoldings(groups, new Decimal(90), "gd38");
    expect(one.groups[0].baseValue.toNumber()).toBe(20);
    expect(one.total.toNumber()).toBe(20);
  });
  it("returns no groups when nothing matches", () => {
    expect(filterHoldings(groups, new Decimal(90), "zzz").groups).toEqual([]);
  });
});

describe("filtering by type and rent", () => {
  const r = (symbol: string, type: string, currency: string, v: number) => ({
    symbol,
    name: symbol,
    type,
    currency,
    baseValue: new Decimal(v),
  });
  const g = [
    {
      accountId: "g",
      baseValue: new Decimal(100),
      types: [
        {
          baseValue: new Decimal(100),
          rows: [
            r("AL35", "bond", "USD", 40),
            r("SPY.AR", "cedear", "ARS", 30),
            r("USDT", "stablecoin", "USD", 20),
            r("BTC", "crypto", "USD", 10),
          ],
        },
      ],
    },
  ];

  it("derives the rent type like the dashboard does", () => {
    expect(holdingRent(r("AL35", "bond", "USD", 1))).toBe("usd_fixed");
    expect(holdingRent(r("SPY.AR", "cedear", "ARS", 1))).toBe("usd_var");
    expect(holdingRent(r("USDT", "stablecoin", "USD", 1))).toBe("usd_s");
    expect(holdingRent(r("BTC", "crypto", "USD", 1))).toBe("btc");
  });

  it("keeps only the chosen instrument types", () => {
    const out = filterHoldings(g, new Decimal(100), {
      types: ["bond", "crypto"],
    });
    expect(out.groups[0].types[0].rows.map((x) => x.symbol)).toEqual([
      "AL35",
      "BTC",
    ]);
    expect(out.total.toNumber()).toBe(50);
  });

  it("keeps only the chosen rent types", () => {
    const out = filterHoldings(g, new Decimal(100), {
      rents: ["usd_s", "usd_var"],
    });
    expect(out.groups[0].types[0].rows.map((x) => x.symbol)).toEqual([
      "SPY.AR",
      "USDT",
    ]);
  });

  it("combines type, rent and text", () => {
    const out = filterHoldings(g, new Decimal(100), {
      types: ["bond", "cedear"],
      rents: ["usd_var"],
      query: "spy",
    });
    expect(out.total.toNumber()).toBe(30);
    expect(
      filterHoldings(g, new Decimal(100), { types: ["etf"] }).groups,
    ).toEqual([]);
  });
});

describe("filterHoldings by account", () => {
  it("keeps only the chosen accounts and their total", () => {
    const out = filterHoldings(groups, new Decimal(90), { accounts: ["b"] });
    expect(out.groups.map((g) => g.accountId)).toEqual(["b"]);
    expect(out.total.toNumber()).toBe(30);
  });

  it("accepts several accounts and ignores unknown ones", () => {
    const out = filterHoldings(groups, new Decimal(90), {
      accounts: ["a", "b", "zzz"],
    });
    expect(out.groups.map((g) => g.accountId)).toEqual(["a", "b"]);
    expect(out.total.toNumber()).toBe(90);
    expect(
      filterHoldings(groups, new Decimal(90), { accounts: ["zzz"] }).groups,
    ).toEqual([]);
  });

  it("combines with the text filter", () => {
    const out = filterHoldings(groups, new Decimal(90), {
      accounts: ["a"],
      query: "gd38",
    });
    expect(out.groups).toHaveLength(1);
    expect(out.total.toNumber()).toBe(20);
    expect(
      filterHoldings(groups, new Decimal(90), {
        accounts: ["b"],
        query: "gd38",
      }).groups,
    ).toEqual([]);
  });

  it("an empty list means every account", () => {
    expect(
      filterHoldings(groups, new Decimal(90), { accounts: [] }).groups,
    ).toBe(groups);
  });
});
