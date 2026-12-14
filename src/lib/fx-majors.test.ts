import { describe, expect, it } from "vitest";
import { DEFAULT_FX_CURRENCIES, FX_MAJORS } from "./fx-majors";

describe("FX_MAJORS", () => {
  it("lists each currency once, the opt-in ones last", () => {
    expect(FX_MAJORS.map((m) => m.currency)).toEqual([
      "EUR",
      "GBP",
      "JPY",
      "BRL",
      "CHF",
      "CNY",
    ]);
    expect(new Set(FX_MAJORS.map((m) => m.symbol)).size).toBe(FX_MAJORS.length);
  });

  it("names every pair against the dollar", () => {
    for (const m of FX_MAJORS) expect(m.pair).toContain("USD");
  });

  it("only defaults to currencies in the catalog, without CHF and CNY", () => {
    const codes = FX_MAJORS.map((m) => m.currency as string);
    for (const c of DEFAULT_FX_CURRENCIES) expect(codes).toContain(c);
    expect(DEFAULT_FX_CURRENCIES).not.toContain("CHF");
    expect(DEFAULT_FX_CURRENCIES).not.toContain("CNY");
  });
});
