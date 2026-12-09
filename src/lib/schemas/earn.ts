import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const positive = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d{1,8})?$/)
  .refine((v) => Number(v.replace(",", ".")) > 0);

export const earnDepositSchema = z.object({
  name: z.string().trim().min(1).max(80),
  accountId: z.string().uuid(),
  instrumentId: z.string().uuid(),
  principal: positive,
  // Percent per year, e.g. "17.5".
  ratePct: z
    .string()
    .trim()
    .regex(/^\d{1,3}([.,]\d{1,4})?$/)
    .refine((v) => Number(v.replace(",", ".")) > 0),
  everyDays: z.number().int().min(1).max(365),
  compound: z.boolean(),
  nextPayoutDate: isoDate,
  // Empty for terms that renew indefinitely.
  endDate: z.union([isoDate, z.literal("")]),
  autoAccrue: z.boolean(),
});
export type EarnDepositInput = z.infer<typeof earnDepositSchema>;
