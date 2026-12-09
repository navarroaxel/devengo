import { z } from "zod";

// Open question 5 in plan.md: which display currency is the default.
export const BASE_CURRENCIES = ["ARS", "USD_MEP", "USD_CCL"] as const;
export type BaseCurrency = (typeof BASE_CURRENCIES)[number];

export const baseCurrencySchema = z.enum(BASE_CURRENCIES);

/** How the user's display currency maps to an FX target + rate type. */
export function baseTarget(base: string): {
  currency: "ARS" | "USD";
  rateType: "mep" | "ccl";
} {
  if (base === "USD_CCL") return { currency: "USD", rateType: "ccl" };
  if (base === "USD_MEP") return { currency: "USD", rateType: "mep" };
  // ARS display still needs a USD->ARS rate for dollar-priced holdings.
  return { currency: "ARS", rateType: "mep" };
}
