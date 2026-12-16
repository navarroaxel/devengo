import { describe, expect, it } from "vitest";
import { canSell, validQuantity } from "./sell";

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

describe("validQuantity", () => {
  it("accepts any positive quantity, with a dot or a comma", () => {
    expect(validQuantity("1000000")).toBe(true);
    expect(validQuantity("0,00000001")).toBe(true);
  });

  it("rejects zero, empty and more than eight decimals", () => {
    expect(validQuantity("0")).toBe(false);
    expect(validQuantity(" ")).toBe(false);
    expect(validQuantity("1.123456789")).toBe(false);
  });

  it("rejects a trailing separator, which the server schema refuses", () => {
    expect(validQuantity("12.")).toBe(false);
    expect(validQuantity("12,")).toBe(false);
    expect(validQuantity(".5")).toBe(false);
  });
});
