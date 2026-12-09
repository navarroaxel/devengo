import { describe, expect, it } from "vitest";
import { addAmounts, formatMoney, parseAmount } from "./money";

describe("addAmounts", () => {
  it("avoids float error", () => {
    expect(addAmounts("0.1", "0.2").toString()).toBe("0.3");
  });
});

describe("parseAmount", () => {
  it("parses Argentine format", () => {
    expect(parseAmount("1.234,56", "es")).toBe("1234.56");
    expect(parseAmount("$ 12.000", "es")).toBe("12000");
    expect(parseAmount("-5,5", "es")).toBe("-5.5");
  });
  it("parses English format", () => {
    expect(parseAmount("1,234.56", "en")).toBe("1234.56");
    expect(parseAmount("(10.00)", "en")).toBe("-10");
  });
  it("rejects garbage and empties", () => {
    expect(parseAmount("abc", "es")).toBeNull();
    expect(parseAmount("", "es")).toBeNull();
    expect(parseAmount("1,2,3", "en")).toBe("123");
    expect(parseAmount("1.2.3,4", "en")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("falls back for non-ISO codes", () => {
    expect(formatMoney("1.5", "USDT", "en")).toBe("1.5 USDT");
  });
});
