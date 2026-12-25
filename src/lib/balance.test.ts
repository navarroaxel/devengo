import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { adjustmentFor, isAdjustable } from "./balance";

describe("adjustmentFor", () => {
  it("is what is missing when the account holds more than recorded", () => {
    expect(adjustmentFor("100.50", "130")?.toFixed()).toBe("29.5");
  });

  it("is negative when less is there than recorded", () => {
    expect(adjustmentFor("100", "40.25")?.toFixed()).toBe("-59.75");
  });

  it("is null when they match, however they are written", () => {
    expect(adjustmentFor("10.10", "10.1")).toBeNull();
    expect(adjustmentFor(new Decimal("0"), "0.00")).toBeNull();
  });

  it("has no floating point error", () => {
    expect(adjustmentFor("0.1", "0.3")?.toFixed()).toBe("0.2");
  });

  it("handles a recorded balance below zero", () => {
    expect(adjustmentFor("-20", "5")?.toFixed()).toBe("25");
  });
});

describe("isAdjustable", () => {
  it("covers accounts whose balance is only their movements", () => {
    for (const t of ["bank", "wallet", "cash"])
      expect(isAdjustable(t)).toBe(true);
  });

  it("leaves out brokers, exchanges and cards", () => {
    for (const t of ["broker", "exchange", "credit_card"])
      expect(isAdjustable(t)).toBe(false);
  });
});
