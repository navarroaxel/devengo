import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { historyDates, netWorthAt, priceAt, type NwData } from "./networth";

// 1000 ARS per USD; USD is 1:1.
const toArsUsd: NwData["toArsUsd"] = async (amount, currency) => {
  if (currency === "ARS") return { ars: amount, usd: amount.div(1000) };
  if (currency === "USD") return { ars: amount.mul(1000), usd: amount };
  return null;
};

const base = (o: Partial<NwData>): NwData => ({
  accounts: [
    { id: "bank", name: "Bank", type: "bank", currency: "ARS" },
    { id: "card", name: "Visa", type: "credit_card", currency: "ARS" },
    { id: "brk", name: "Broker", type: "broker", currency: "ARS" },
  ],
  cash: [],
  inv: [],
  instruments: new Map(),
  prices: new Map(),
  stablecoinPeg: true,
  toArsUsd,
  ...o,
});

describe("netWorthAt", () => {
  it("sums cash and treats credit cards as debt", async () => {
    const nw = await netWorthAt(
      base({
        cash: [
          {
            accountId: "bank",
            date: "2026-01-01",
            amount: "500000",
            currency: "ARS",
          },
          {
            accountId: "bank",
            date: "2026-01-05",
            amount: "-100000",
            currency: "ARS",
          },
          {
            accountId: "card",
            date: "2026-01-06",
            amount: "-50000",
            currency: "ARS",
          },
        ],
      }),
      "2026-02-01",
    );
    expect(nw.total.ars.toString()).toBe("350000");
    expect(nw.total.usd.toString()).toBe("350");
    expect(nw.byType.cash.ars.toString()).toBe("400000");
    expect(nw.byType.debt.ars.toString()).toBe("-50000");
  });

  it("counts money lent to people as a positive receivable", async () => {
    const nw = await netWorthAt(
      base({
        accounts: [
          { id: "loan:1", name: "Juan", type: "receivable", currency: "USD" },
        ],
        cash: [
          {
            accountId: "loan:1",
            date: "2026-01-01",
            amount: "300",
            currency: "USD",
          },
          {
            accountId: "loan:1",
            date: "2026-01-20",
            amount: "-100",
            currency: "USD",
          },
        ],
      }),
      "2026-02-01",
    );
    expect(nw.byType.receivable.usd.toString()).toBe("200");
    expect(nw.total.usd.toString()).toBe("200");
  });

  it("ignores movements after the date (point in time)", async () => {
    const nw = await netWorthAt(
      base({
        cash: [
          {
            accountId: "bank",
            date: "2026-03-01",
            amount: "999",
            currency: "ARS",
          },
        ],
      }),
      "2026-02-01",
    );
    expect(nw.total.ars.toString()).toBe("0");
  });

  it("values positions at the price known on that date", async () => {
    const data = base({
      inv: [
        {
          accountId: "brk",
          instrumentId: "i1",
          date: "2026-01-01",
          type: "buy",
          quantity: "10",
          price: "100",
          fees: "0",
          amount: "-1000",
        },
      ],
      instruments: new Map([
        ["i1", { symbol: "X", type: "stock", currency: "ARS", divisor: 1 }],
      ]),
      prices: new Map([
        [
          "i1",
          [
            { date: "2026-01-10", close: "120" },
            { date: "2026-02-10", close: "150" },
          ],
        ],
      ]),
    });
    expect((await netWorthAt(data, "2026-01-20")).total.ars.toString()).toBe(
      "1200",
    );
    expect((await netWorthAt(data, "2026-02-20")).total.ars.toString()).toBe(
      "1500",
    );
  });

  it("carries unpriced positions at cost and flags them", async () => {
    const nw = await netWorthAt(
      base({
        inv: [
          {
            accountId: "brk",
            instrumentId: "i1",
            date: "2026-01-01",
            type: "buy",
            quantity: "10",
            price: "100",
            fees: "0",
            amount: "-1000",
          },
        ],
        instruments: new Map([
          ["i1", { symbol: "X", type: "stock", currency: "ARS", divisor: 1 }],
        ]),
      }),
      "2026-01-20",
    );
    expect(nw.total.ars.toString()).toBe("1000");
    expect(nw.unpriced).toBe(1);
  });

  it("handles per-100-nominal bonds and pegged stablecoins", async () => {
    const nw = await netWorthAt(
      base({
        inv: [
          {
            accountId: "brk",
            instrumentId: "b",
            date: "2026-01-01",
            type: "buy",
            quantity: "1000",
            price: "60",
            fees: "0",
            amount: "-600",
          },
          {
            accountId: "brk",
            instrumentId: "s",
            date: "2026-01-01",
            type: "buy",
            quantity: "100",
            price: "1",
            fees: "0",
            amount: "-100",
          },
        ],
        instruments: new Map([
          [
            "b",
            { symbol: "AL30", type: "bond", currency: "ARS", divisor: 100 },
          ],
          [
            "s",
            { symbol: "USDT", type: "stablecoin", currency: "USD", divisor: 1 },
          ],
        ]),
        prices: new Map([
          ["b", [{ date: "2026-01-02", close: "70" }]],
          ["s", [{ date: "2026-01-02", close: "0.998" }]],
        ]),
      }),
      "2026-01-05",
    );
    expect(nw.byType.bond.ars.toString()).toBe("700"); // 1000 * 70 / 100
    expect(nw.byType.stablecoin.usd.toString()).toBe("100"); // pegged, not 99.8
  });

  it("counts what it cannot convert instead of failing", async () => {
    const nw = await netWorthAt(
      base({
        cash: [
          {
            accountId: "bank",
            date: "2026-01-01",
            amount: "5",
            currency: "BTC",
          },
        ],
      }),
      "2026-02-01",
    );
    expect(nw.unconverted).toBe(1);
    expect(nw.total.ars.toString()).toBe("0");
  });

  it("closed positions contribute nothing", async () => {
    const nw = await netWorthAt(
      base({
        inv: [
          {
            accountId: "brk",
            instrumentId: "i1",
            date: "2026-01-01",
            type: "buy",
            quantity: "10",
            price: "100",
            fees: "0",
            amount: "-1000",
          },
          {
            accountId: "brk",
            instrumentId: "i1",
            date: "2026-01-02",
            type: "sell",
            quantity: "10",
            price: "110",
            fees: "0",
            amount: "1100",
          },
        ],
        instruments: new Map([
          ["i1", { symbol: "X", type: "stock", currency: "ARS", divisor: 1 }],
        ]),
      }),
      "2026-01-20",
    );
    expect(nw.total.ars.eq(new Decimal(0))).toBe(true);
  });
});

describe("priceAt", () => {
  const s = [
    { date: "2026-01-10", close: "1" },
    { date: "2026-01-20", close: "2" },
  ];
  it("returns the latest on or before, or null", () => {
    expect(priceAt(s, "2026-01-09")).toBeNull();
    expect(priceAt(s, "2026-01-15")?.close).toBe("1");
    expect(priceAt(s, "2026-01-20")?.close).toBe("2");
    expect(priceAt(undefined, "2026-01-20")).toBeNull();
  });
});

describe("historyDates", () => {
  it("is weekly far back, daily recently, and ends on today", () => {
    const d = historyDates("2025-01-01", "2026-01-01", 30);
    expect(d[0]).toBe("2025-01-01");
    expect(d.at(-1)).toBe("2026-01-01");
    expect(d[1]).toBe("2025-01-08");
    expect(d.slice(-3)).toEqual(["2025-12-30", "2025-12-31", "2026-01-01"]);
    expect(new Set(d).size).toBe(d.length);
  });
});
