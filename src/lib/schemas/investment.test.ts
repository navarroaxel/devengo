import { describe, expect, it } from "vitest";
import {
  brokerImportSchema,
  cedearTickerSchema,
  instrumentSchema,
  investmentTxnSchema,
} from "./investment";

const acc = "7b0c1f0e-5b1e-4f6e-9d58-0c6f1d3a2b11";
const ins = "0f8fad5b-d9cb-469f-a165-70867728950e";

const base = {
  date: "2025-03-10",
  accountId: acc,
  instrumentId: ins,
  quantity: "",
  price: "",
  fees: "",
  amount: "",
};

const paths = (v: unknown) => {
  const r = investmentTxnSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("investmentTxnSchema", () => {
  it("accepts a buy with quantity and price", () => {
    expect(
      paths({ ...base, type: "buy", quantity: "10", price: "5,5" }),
    ).toEqual([]);
  });

  it("flags missing or zero quantity and price on trades", () => {
    expect(paths({ ...base, type: "sell" }).sort()).toEqual([
      "price",
      "quantity",
    ]);
    expect(paths({ ...base, type: "buy", quantity: "0", price: "1" })).toEqual([
      "quantity",
    ]);
  });

  it("requires an instrument for instrument-bound types only", () => {
    const noIns = { ...base, instrumentId: null };
    expect(paths({ ...noIns, type: "dividend", amount: "5" })).toEqual([
      "instrumentId",
    ]);
    expect(paths({ ...noIns, type: "deposit", amount: "5" })).toEqual([]);
    expect(paths({ ...noIns, type: "fee", amount: "5" })).toEqual([]);
  });

  it("interest needs a quantity (units), not an amount", () => {
    expect(paths({ ...base, type: "interest", quantity: "0.01" })).toEqual([]);
    expect(paths({ ...base, type: "interest", amount: "5" })).toEqual([
      "quantity",
    ]);
  });

  it("cash rows need a positive amount", () => {
    for (const type of ["dividend", "coupon", "amortization"] as const) {
      expect(paths({ ...base, type })).toEqual(["amount"]);
      expect(paths({ ...base, type, amount: "0" })).toEqual(["amount"]);
      expect(paths({ ...base, type, amount: "1" })).toEqual([]);
    }
    expect(paths({ ...base, instrumentId: null, type: "withdrawal" })).toEqual([
      "amount",
    ]);
  });

  it("rejects malformed optional numbers and unknown types", () => {
    expect(
      paths({ ...base, type: "buy", quantity: "1", price: "1", fees: "-1" }),
    ).toContain("fees");
    expect(paths({ ...base, type: "swap", amount: "1" })).toContain("type");
  });
});

describe("instrumentSchema", () => {
  const valid = {
    symbol: " aapl ",
    name: "Apple",
    type: "cedear",
    currency: "ARS",
    market: "BCBA",
    priceDivisor: 1,
    yahooSymbol: "",
    coingeckoId: "",
    data912Kind: "",
    data912Symbol: "",
    fciName: "",
  };

  it("keeps a fund name as typed, trimmed", () => {
    expect(
      instrumentSchema.parse({
        ...valid,
        fciName: "  Cocos Ahorro Dólares - Clase A ",
      }).fciName,
    ).toBe("Cocos Ahorro Dólares - Clase A");
  });

  it("trims and upper-cases the symbol", () => {
    expect(instrumentSchema.parse(valid).symbol).toBe("AAPL");
  });

  it("allows dots and dashes in symbols but not spaces or overlong ones", () => {
    expect(
      instrumentSchema.safeParse({ ...valid, symbol: "BRK.B" }).success,
    ).toBe(true);
    expect(
      instrumentSchema.safeParse({ ...valid, symbol: "A B" }).success,
    ).toBe(false);
    expect(
      instrumentSchema.safeParse({ ...valid, symbol: "A".repeat(21) }).success,
    ).toBe(false);
  });

  it("bounds the price divisor to a positive integer", () => {
    for (const priceDivisor of [0, 1.5, 1001])
      expect(
        instrumentSchema.safeParse({ ...valid, priceDivisor }).success,
      ).toBe(false);
    expect(
      instrumentSchema.safeParse({ ...valid, priceDivisor: 100 }).success,
    ).toBe(true);
  });

  it("accepts known data912 kinds and rejects others", () => {
    expect(
      instrumentSchema.safeParse({ ...valid, data912Kind: "bonds" }).success,
    ).toBe(true);
    expect(
      instrumentSchema.safeParse({ ...valid, data912Kind: "futures" }).success,
    ).toBe(false);
  });
});

describe("brokerImportSchema", () => {
  const row = {
    date: "2025-03-10",
    type: "buy",
    symbol: "GGAL",
    quantity: "10",
    price: "5.25",
    fees: "0",
    amount: null,
  };
  const valid = {
    filename: "a.csv",
    source: "xtb",
    accountId: acc,
    createMissingInstruments: false,
    defaultType: "stock",
    defaultCurrency: "USD",
    defaultMarket: "NASDAQ",
    rowsTotal: 1,
    rows: [row],
  };

  it("accepts a valid payload", () => {
    expect(brokerImportSchema.safeParse(valid).success).toBe(true);
  });

  it("requires dot-decimal, non-negative strings in rows", () => {
    for (const bad of [{ quantity: "1,5" }, { price: "-1" }, { fees: "" }])
      expect(
        brokerImportSchema.safeParse({ ...valid, rows: [{ ...row, ...bad }] })
          .success,
      ).toBe(false);
  });

  it("rejects an unknown broker source", () => {
    expect(
      brokerImportSchema.safeParse({ ...valid, source: "ibkr" }).success,
    ).toBe(false);
  });
});

describe("cedearTickerSchema", () => {
  it("takes the ticker with or without .AR, any case", () => {
    expect(cedearTickerSchema.parse("rsp")).toBe("RSP");
    expect(cedearTickerSchema.parse(" iemg.ar ")).toBe("IEMG");
  });

  it("rejects anything that isn't a plain ticker", () => {
    for (const bad of ["", "RSP AR", "../x", "A".repeat(13), "RSP;--"])
      expect(cedearTickerSchema.safeParse(bad).success).toBe(false);
  });
});
