import { z } from "zod";

const decimal = z
  .string()
  .trim()
  .regex(/^-?\d+([.,]\d{1,8})?$/);

export const balanceAdjustSchema = z.object({
  accountId: z.string().uuid(),
  /** The currency the user was shown: the account's may have changed since. */
  currency: z.string().min(2).max(10),
  /** The balance the user was shown: the server rejects it if it moved since. */
  calculated: decimal,
  /** What the account really holds. Not below zero: it is cash on hand. */
  actual: decimal.refine((v) => !v.startsWith("-")),
});

export type BalanceAdjustInput = z.infer<typeof balanceAdjustSchema>;
