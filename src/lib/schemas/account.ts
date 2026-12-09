import { z } from "zod";

export const ACCOUNT_TYPES = [
  "bank",
  "wallet",
  "broker",
  "exchange",
  "cash",
  "credit_card",
] as const;

export const accountSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(ACCOUNT_TYPES),
  currency: z.string().min(2).max(10),
  institution: z.string().trim().max(100).optional(),
  isActive: z.boolean(),
});
export type AccountInput = z.infer<typeof accountSchema>;
