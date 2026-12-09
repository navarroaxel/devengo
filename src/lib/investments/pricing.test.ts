import { describe, expect, it } from "vitest";
import { effectivePrice } from "./pricing";

const latest = { close: "0.9998", date: "2026-12-01" };

describe("effectivePrice", () => {
  it("pegs USD stablecoins to 1 when enabled, even without a feed", () => {
    expect(
      effectivePrice("stablecoin", "USD", latest, true, "2026-12-09"),
    ).toEqual({ close: "1", date: "2026-12-09" });
    expect(
      effectivePrice("stablecoin", "USD", null, true, "2026-12-09")?.close,
    ).toBe("1");
  });
  it("uses the market price when the peg is off", () => {
    expect(
      effectivePrice("stablecoin", "USD", latest, false, "2026-12-09"),
    ).toBe(latest);
  });
  it("never pegs other types or non-USD quotes", () => {
    expect(effectivePrice("crypto", "USD", latest, true, "2026-12-09")).toBe(
      latest,
    );
    expect(
      effectivePrice("stablecoin", "ARS", latest, true, "2026-12-09"),
    ).toBe(latest);
  });
});
