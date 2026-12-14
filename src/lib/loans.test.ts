import { describe, expect, it } from "vitest";
import { outstanding, outstandingByCurrency } from "./loans";

describe("outstanding", () => {
  it("subtracts payments from the principal", () => {
    expect(outstanding("6600", ["1300"]).toString()).toBe("5300");
    expect(outstanding("100", []).toString()).toBe("100");
  });
  it("never goes below zero", () => {
    expect(outstanding("100", ["60", "60"]).toString()).toBe("0");
  });
  it("keeps decimals exact", () => {
    expect(outstanding("0.3", ["0.1"]).toString()).toBe("0.2");
  });
});

describe("outstandingByCurrency", () => {
  it("sums per currency and drops zero balances", () => {
    expect(
      outstandingByCurrency([
        { currency: "USD", outstanding: "100.5" },
        { currency: "USD", outstanding: "49.5" },
        { currency: "ARS", outstanding: "20000" },
        { currency: "ARS", outstanding: "0" },
      ]),
    ).toEqual({ USD: "150", ARS: "20000" });
    expect(
      outstandingByCurrency([{ currency: "USD", outstanding: "0" }]),
    ).toEqual({});
  });
});
