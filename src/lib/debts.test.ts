import { describe, expect, it } from "vitest";
import { outstanding } from "./debts";

describe("outstanding", () => {
  it("subtracts payments from the amount", () => {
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
