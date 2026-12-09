import { z } from "zod";

export const RATE_TYPES = ["oficial", "mep", "ccl", "blue", "crypto"] as const;
export type RateType = (typeof RATE_TYPES)[number];
export const rateTypeSchema = z.enum(RATE_TYPES);

/** Provider "casa" names mapped to our rate types. Others are ignored. */
export const CASA_TO_RATE_TYPE: Record<string, RateType> = {
  oficial: "oficial",
  bolsa: "mep",
  contadoconliqui: "ccl",
  blue: "blue",
  cripto: "crypto",
};
