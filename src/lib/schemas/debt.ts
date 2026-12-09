import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const positive = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d{1,8})?$/)
  .refine((v) => Number(v.replace(",", ".")) > 0);

export const debtSchema = z.object({
  creditor: z.string().trim().min(1).max(80),
  currency: z.enum(["ARS", "USD"]),
  amount: positive,
  date: isoDate,
  note: z.string().trim().max(200),
});
export type DebtInput = z.infer<typeof debtSchema>;

export const debtPaymentSchema = z.object({
  debtId: z.string().uuid(),
  date: isoDate,
  amount: positive,
  note: z.string().trim().max(200),
});
export type DebtPaymentInput = z.infer<typeof debtPaymentSchema>;
