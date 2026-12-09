import { describe, expect, it } from "vitest";
import { displayCurrency, firstParam } from "./display-currency";

describe("displayCurrency", () => {
  it("lets ?cur override the saved currency", () => {
    expect(displayCurrency("usd", "ARS")).toBe("USD");
    expect(displayCurrency("ars", "USD_MEP")).toBe("ARS");
  });
  it("falls back to the saved base currency", () => {
    expect(displayCurrency(undefined, "USD_MEP")).toBe("USD");
    expect(displayCurrency("eur", "ARS")).toBe("ARS");
    expect(displayCurrency(undefined, undefined)).toBe("ARS");
  });
  it("uses the first value of a repeated param", () => {
    expect(displayCurrency(["usd", "ars"], "ARS")).toBe("USD");
    expect(firstParam(["a", "b"])).toBe("a");
  });
});
