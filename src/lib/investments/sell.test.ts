import { describe, expect, it } from "vitest";
import { canSell } from "./sell";

describe("canSell", () => {
  it("accepts part of the position or all of it", () => {
    expect(canSell("3", "10")).toBe(true);
    expect(canSell("10", "10")).toBe(true);
    expect(canSell("0,5", "0.5")).toBe(true);
  });

  it("rejects more than what is held", () => {
    expect(canSell("10.00000001", "10")).toBe(false);
  });

  it("rejects zero, empty and malformed quantities", () => {
    expect(canSell("0", "10")).toBe(false);
    expect(canSell("", "10")).toBe(false);
    expect(canSell("abc", "10")).toBe(false);
    expect(canSell("-1", "10")).toBe(false);
  });
});
