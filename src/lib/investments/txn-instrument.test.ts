import { describe, expect, it } from "vitest";
import { instrumentFor } from "./txn-instrument";

const ID = "7d6b1f64-0000-4000-8000-000000000001";

describe("instrumentFor", () => {
  it("keeps the instrument for types that are about one", () => {
    for (const type of [
      "buy",
      "sell",
      "dividend",
      "coupon",
      "interest",
    ] as const) {
      expect(instrumentFor(type, ID)).toBe(ID);
    }
  });
  it("keeps it for a fee, whose picker is optional", () => {
    expect(instrumentFor("fee", ID)).toBe(ID);
    expect(instrumentFor("fee", null)).toBeNull();
  });
  it("drops the hidden instrument of deposits and withdrawals", () => {
    expect(instrumentFor("deposit", ID)).toBeNull();
    expect(instrumentFor("withdrawal", ID)).toBeNull();
  });
});
