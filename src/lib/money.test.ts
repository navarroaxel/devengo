import { describe, expect, it } from "vitest";
import { addAmounts, formatMoney, formatPrice, parseAmount } from "./money";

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

  it("keeps the decimals of three-letter crypto codes", () => {
    // Intl would take BTC for a currency and show "BTC 0.00".
    expect(formatMoney("0.001", "BTC", "en")).toBe("0.001 BTC");
    expect(formatMoney("0.00012345", "ETH", "en")).toBe("0.00012345 ETH");
  });

  it("still formats ISO currencies as currency", () => {
    // Intl puts a no-break space after the code.
    expect(formatMoney("1234.5", "ARS", "en").replace(/\s/g, " ")).toBe(
      "ARS 1,234.50",
    );
    expect(formatMoney("1234.5", "USD", "en")).toBe("$1,234.50");
  });
});

describe("formatPrice", () => {
  const sp = (s: string) => s.replace(/\s/g, " ");

  it("groups thousands and keeps at least two decimals", () => {
    expect(formatPrice("20170", "ARS", "en").replace(/\s/g, " ")).toBe(
      "ARS 20,170.00",
    );
    expect(formatPrice("1.5", "USD", "en")).toBe("$1.50");
  });

  it("keeps the stored precision instead of rounding to cents", () => {
    expect(sp(formatPrice("12241.66666667", "ARS", "en"))).toBe(
      "ARS 12,241.66666667",
    );
    expect(formatPrice("0.00001234", "USD", "en")).toBe("$0.00001234");
    expect(formatPrice("84911.42010504", "USD", "en")).toBe("$84,911.42010504");
  });

  it("uses the locale's separators", () => {
    expect(sp(formatPrice("22506.9", "ARS", "es"))).toBe("22.506,90 ARS");
  });

  it("does not take a crypto code for a currency", () => {
    expect(formatPrice("1.5", "USDT", "en")).toBe("1.50 USDT");
  });
});
