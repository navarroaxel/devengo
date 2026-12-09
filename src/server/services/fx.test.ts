import { describe, expect, it } from "vitest";
import { convert, RateNotFoundError, type RateLookup } from "./fx";

const rates: Record<string, Record<string, string>> = {
  mep: { "2026-01-10": "1000", "2026-01-12": "1100" },
  oficial: { "2026-01-10": "900" },
};

// Mimics the DB: latest rate on or before the date.
const lookup: RateLookup = async (date, type) => {
  const days = Object.keys(rates[type] ?? {})
    .filter((d) => d <= date)
    .sort();
  const last = days.at(-1);
  return last ? rates[type][last] : null;
};

describe("convert", () => {
  it("ARS -> USD divides by the rate", async () => {
    const r = await convert("50000", "ARS", "USD", "2026-01-10", "mep", lookup);
    expect(r.toString()).toBe("50");
  });

  it("USD -> ARS multiplies by the rate", async () => {
    const r = await convert("2", "USD", "ARS", "2026-01-12", "mep", lookup);
    expect(r.toString()).toBe("2200");
  });

  it("uses the latest rate on or before the date (weekends)", async () => {
    const r = await convert("1", "USD", "ARS", "2026-01-11", "mep", lookup);
    expect(r.toString()).toBe("1000");
  });

  it("selects by rate type", async () => {
    const r = await convert("1", "USD", "ARS", "2026-01-10", "oficial", lookup);
    expect(r.toString()).toBe("900");
  });

  it("returns the same amount for the same currency", async () => {
    const r = await convert("12.5", "ARS", "ARS", "2026-01-10", "mep", lookup);
    expect(r.toString()).toBe("12.5");
  });

  it("treats USDT as USD", async () => {
    const r = await convert("10", "USDT", "USD", "2026-01-10", "mep", lookup);
    expect(r.toString()).toBe("10");
    const s = await convert("1", "USDT", "ARS", "2026-01-10", "mep", lookup);
    expect(s.toString()).toBe("1000");
  });

  it("keeps decimal precision", async () => {
    const r = await convert("0.3", "USD", "ARS", "2026-01-10", "mep", lookup);
    expect(r.toString()).toBe("300");
  });

  it("throws when no rate exists yet", async () => {
    await expect(
      convert("1", "USD", "ARS", "2026-01-09", "mep", lookup),
    ).rejects.toBeInstanceOf(RateNotFoundError);
  });

  it("rejects unsupported pairs", async () => {
    await expect(
      convert("1", "BTC", "ARS", "2026-01-10", "mep", lookup),
    ).rejects.toThrow("Unsupported");
  });
});
