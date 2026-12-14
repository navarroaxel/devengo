import Decimal from "decimal.js";
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const positive = z
  .string()
  .trim()
  .regex(/^\d+([.,]\d{1,8})?$/)
  .refine((v) => new Decimal(v.replace(",", ".")).gt(0));

export const loanSchema = z.object({
  counterparty: z.string().trim().min(1).max(80),
  direction: z.enum(["borrowed", "lent"]).default("borrowed"),
  currency: z.enum(["ARS", "USD"]),
  principal: positive,
  date: isoDate,
  notes: z.string().trim().max(200),
});
export type LoanInput = z.infer<typeof loanSchema>;

export const loanPaymentSchema = z.object({
  loanId: z.string().uuid(),
  date: isoDate,
  amount: positive,
  notes: z.string().trim().max(200),
});
export type LoanPaymentInput = z.infer<typeof loanPaymentSchema>;
