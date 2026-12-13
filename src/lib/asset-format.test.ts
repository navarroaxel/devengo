import { describe, expect, it } from "vitest";
import { assetFormatters } from "./asset-format";

describe("assetFormatters", () => {
  const en = assetFormatters("en", "USD");

  it("money uses the default currency unless one is given", () => {
    expect(en.money("1234.5")).toBe("$1,234.50");
    expect(en.money("10", "USDT")).toBe("10 USDT");
  });

  it("money accepts Decimal-compatible numbers without float noise", () => {
    expect(en.money("0.1")).toBe("$0.10");
  });

  it("num caps fraction digits and does not pad", () => {
    expect(en.num("1.23456")).toBe("1.23");
    expect(en.num("1.5")).toBe("1.5");
    expect(en.num("1.23456", 4)).toBe("1.2346");
    expect(en.num("1000")).toBe("1,000");
  });

  it("pct always shows the sign of gains, one decimal", () => {
    expect(en.pct(12.34)).toBe("+12.3 %");
    expect(en.pct(0)).toBe("+0 %");
    expect(en.pct(-2.5)).toBe("-2.5 %");
  });

  it("day formats a pure date in UTC so it never shifts a day", () => {
    expect(en.day("2025-01-01")).toBe("Jan 1, 2025");
    expect(en.day("2025-12-31")).toBe("Dec 31, 2025");
  });

  it("respects the locale", () => {
    const es = assetFormatters("es-AR", "ARS");
    expect(es.num("1234.5")).toBe("1.234,5");
    expect(es.pct(1.5)).toBe("+1,5 %");
    expect(es.day("2025-03-05")).not.toContain(".");
  });
});
