import { describe, expect, it } from "vitest";
import { baseCurrencySchema, baseTarget } from "./settings";
import { CASA_TO_RATE_TYPE, rateTypeSchema } from "./fx";

describe("baseTarget", () => {
  it("maps each USD base to its rate type", () => {
    expect(baseTarget("USD_MEP")).toEqual({ currency: "USD", rateType: "mep" });
    expect(baseTarget("USD_CCL")).toEqual({ currency: "USD", rateType: "ccl" });
  });

  it("falls back to ARS with the MEP rate for ARS and unknown values", () => {
    expect(baseTarget("ARS")).toEqual({ currency: "ARS", rateType: "mep" });
    expect(baseTarget("garbage")).toEqual({ currency: "ARS", rateType: "mep" });
  });
});

describe("baseCurrencySchema", () => {
  it("accepts only the known display currencies", () => {
    for (const v of ["ARS", "USD_MEP", "USD_CCL"])
      expect(baseCurrencySchema.safeParse(v).success).toBe(true);
    expect(baseCurrencySchema.safeParse("USD").success).toBe(false);
  });
});

describe("fx schema", () => {
  it("maps provider casa names onto valid rate types", () => {
    for (const rt of Object.values(CASA_TO_RATE_TYPE))
      expect(rateTypeSchema.safeParse(rt).success).toBe(true);
    expect(CASA_TO_RATE_TYPE.bolsa).toBe("mep");
    expect(CASA_TO_RATE_TYPE.contadoconliqui).toBe("ccl");
    expect(CASA_TO_RATE_TYPE.mayorista).toBeUndefined();
  });
});
