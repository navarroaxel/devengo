import { describe, expect, it } from "vitest";
import { cashAmount } from "./amount";

const cash = (i: Parameters<typeof cashAmount>[0], divisor = 1) =>
  cashAmount(i, divisor).toFixed();

describe("cashAmount", () => {
  it("buy: costs quantity * price plus fees, as a negative", () => {
    expect(cash({ type: "buy", quantity: "10", price: "5.5", fees: "1" })).toBe(
      "-56",
    );
  });

  it("sell: brings in quantity * price minus fees", () => {
    expect(
      cash({ type: "sell", quantity: "10", price: "5.5", fees: "1" }),
    ).toBe("54");
  });

  it("applies the price divisor (quotes per 100 nominal)", () => {
    expect(cash({ type: "buy", quantity: "1000", price: "95.5" }, 100)).toBe(
      "-955",
    );
  });

  it("does not suffer float error", () => {
    expect(cash({ type: "sell", quantity: "3", price: "0.1" })).toBe("0.3");
  });

  it("accepts comma decimals and missing values", () => {
    expect(cash({ type: "buy", quantity: "2", price: "1,5", fees: "" })).toBe(
      "-3",
    );
    expect(cash({ type: "buy" })).toBe("0");
  });

  it.each(["dividend", "coupon", "amortization", "deposit"] as const)(
    "%s: gross amount minus fees, positive",
    (type) => {
      expect(cash({ type, amount: "100", fees: "2" })).toBe("98");
    },
  );

  it("interest is paid in units, so no cash moves", () => {
    expect(cash({ type: "interest", quantity: "5", amount: "100" })).toBe("0");
  });

  it.each(["withdrawal", "fee"] as const)(
    "%s: amount plus fees leaves the account",
    (type) => {
      expect(cash({ type, amount: "100", fees: "2" })).toBe("-102");
    },
  );
});
